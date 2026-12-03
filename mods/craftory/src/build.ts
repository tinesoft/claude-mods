import type {
  AgentId,
  AgentRecord,
  AgentRun,
  BudgetState,
  BuildLedger,
  CraftoryConfig,
  IssueRef,
  IsoTime,
  Millis,
  Overrun,
  SeatPlan,
  StopCause,
  TestRun,
  Worktree,
} from '../types'
import { slugify, ticketBranchFor } from './config'
import type { Flow, TicketRow } from './evidence'
import { overBudgetDenial, overBudgetVerdict } from './deny'
import { normalise, withSlash } from './files'
import { retryModel } from './routing'
import { byNumber, refSlug } from './tracker/refs'
import { THROTTLED, type Throttle, throttleInForce, type WindowReading } from './rate-limits'

export const EMPTY_LEDGER: BuildLedger = { pending: {}, runs: {}, queued: [], isPaused: false }

export type AgentCall = {
  toolUseId: string
  description: string
  prompt: string
  name?: string
  isolation?: string
}

export type SpawnDecision =
  | { kind: 'pass' }
  | { kind: 'deny'; reason: string; ticket: IssueRef; isQueued: boolean }
  | { kind: 'steer'; name: string; plan: SeatPlan }

/**
 * Fresh tokens of one request: input + cache creation + output. Cache reads are excluded:
 * each step re-reads the whole context, so counting them would charge the context once per
 * step and an 80k budget would end within a few steps.
 */
export const freshTokens = (usage: {
  input_tokens: number
  output_tokens: number
  cache_creation_input_tokens: number
}): number => usage.input_tokens + usage.cache_creation_input_tokens + usage.output_tokens

export const budgetState = (tokens: number, budget: number): BudgetState =>
  tokens >= budget ? 'over' : tokens * 5 >= budget * 4 ? 'near' : 'ok'

export const budgetFor = (config: CraftoryConfig, record: AgentRecord | undefined): number =>
  Math.max(config.worktrees.tokenBudget, record?.budget ?? 0)

export const budgetK = (budget: number) => `${Math.round(budget / 1000)}k`

/** Whether `name` is one `agentName` gives the ticket: `craftory-<ref>-<slug>`, perhaps `-<n>`. */
export function isCraftoryName(name: string, ref: IssueRef, title: string): boolean {
  const base = agentName(ref, title, new Set())
  return name === base || new RegExp(`^${escape(base)}-\\d+$`).test(name)
}

export function agentName(ref: IssueRef, title: string, taken: ReadonlySet<string>): string {
  const base = `craftory-${refSlug(ref)}-${slugify(title, 4, 32)}`.replace(/-$/, '')
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

function sortCopy(entries: readonly string[]): { copy: string[]; rejectedCopy: string[] } {
  const copy: string[] = []
  const rejectedCopy: string[] = []
  for (const entry of entries) {
    const clean = normalise(entry)
    if (clean === undefined || clean.split('/').includes('.git')) rejectedCopy.push(entry)
    else copy.push(clean)
  }
  return { copy, rejectedCopy }
}

export function seatPlan(args: {
  config: CraftoryConfig
  ref: IssueRef
  title: string
  name: string
  integrationBranch: string
}): SeatPlan {
  const { config, ref, title, name, integrationBranch } = args
  const { worktrees } = config
  return {
    ticket: ref,
    name,
    branch: ticketBranchFor(config, ref, title),
    path: `${withSlash(worktrees.folder)}${refSlug(ref)}-${slugify(title, 4, 32)}`,
    base: integrationBranch,
    setup: splitArgv(worktrees.setup),
    ...sortCopy(worktrees.copy),
  }
}

export function splitArgv(command: string): string[] | null {
  const argv: string[] = []
  const word = /"([^"]*)"|'([^']*)'|(\S+)/g
  for (const m of command.matchAll(word)) argv.push(m[1] ?? m[2] ?? m[3] ?? '')
  return argv.length === 0 ? null : argv
}

const liveRuns = (ledger: BuildLedger) =>
  Object.values(ledger.runs).filter(run => run.status === 'running')

export const runningTickets = (ledger: BuildLedger): IssueRef[] => [
  ...liveRuns(ledger).map(run => run.ticket),
  ...Object.values(ledger.pending).map(seat => seat.plan.ticket),
]

export const slotsUsed = (ledger: BuildLedger) => runningTickets(ledger).length

export const runOf = (ledger: BuildLedger, ticket: IssueRef): AgentRun | undefined =>
  Object.values(ledger.runs)
    .filter(run => run.ticket === ticket)
    .sort((a, b) => b.startedAt - a.startedAt)[0]

export const isBuilding = (flow: Flow | null): boolean => {
  const kind = flow?.phases.find(s => s.phase === 'build')?.state.kind
  return kind === 'running' || kind === 'needs-you' || kind === 'over-budget' || kind === 'failed'
}

/**
 * The Agent input without `isolation`: the engine refuses a spawn that has both `cwd` and
 * `isolation: 'worktree'`, and Craftory seats the agent through `cwd`.
 */
export const withoutIsolation = <T extends object>(call: T): Omit<T, 'isolation'> =>
  Object.fromEntries(Object.entries(call).filter(([key]) => key !== 'isolation')) as Omit<
    T,
    'isolation'
  >

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Where `text` first names the ticket: by its ref, or by the path of its file. */
function mentionAt(text: string, issue: TicketRow['issue']): number {
  const byRef = new RegExp(`(?<![\\w/#.-])${escape(issue.ref)}(?![\\w/-]*\\d)`).exec(text)?.index
  const byPath = issue.location === '' ? -1 : text.indexOf(issue.location)
  const found = [byRef ?? -1, byPath].filter(at => at >= 0)
  return found.length === 0 ? -1 : Math.min(...found)
}

export function ticketOf(call: AgentCall, tickets: readonly TicketRow[]): TicketRow | undefined {
  for (const text of [call.description, call.name ?? '', call.prompt]) {
    const open = tickets
      .filter(t => t.status !== 'merged')
      .map(t => ({ t, at: mentionAt(text, t.issue) }))
      .filter(m => m.at >= 0)
      .sort((a, b) => a.at - b.at)
    if (open[0] !== undefined) return open[0].t
  }
  return undefined
}

export function queueReason(
  ticket: IssueRef,
  running: readonly IssueRef[],
  maxParallel: number,
): string {
  const list = running.join(', ')
  return (
    `Craftory runs at most ${maxParallel} implementers at once, and ${list} ${running.length === 1 ? 'is' : 'are'} running. ` +
    `Do not start ${ticket} yet: launch it after one of them returns (${list}), and do not call Agent for ${ticket} again before then.`
  )
}

/** `the 5-hour window`, `the spend limit window`: a label read mid-sentence. */
const windowName = (label: string) => `the ${label.charAt(0).toLowerCase()}${label.slice(1)} window`

export function throttleReason(
  ticket: IssueRef,
  running: readonly IssueRef[],
  throttle: Throttle,
): string {
  const reset = throttle.resets === null ? '' : ` (resets ${throttle.resets})`
  const limit =
    throttle.parallel === 1 ? '1 implementer runs' : `${throttle.parallel} implementers run`
  const after = running.length === 1 ? running[0]! : `one of ${running.join(', ')}`
  return (
    `Craftory holds ${ticket}: ${windowName(throttle.label)} is at ${throttle.percent}%${reset}, so at most ${limit} at once. ` +
    `Start it after ${after} returns, and do not call Agent for ${ticket} again before then.`
  )
}

export const integrationContext = (args: { branch: string; from: string | null; folder: string }) =>
  `Craftory: use \`${args.branch}\` as the integration branch (create it from \`${args.from ?? 'the current branch'}\` if it does not exist); ` +
  `start each implementer with \`isolation: "worktree"\`, and Craftory seats it in a worktree under \`${withSlash(args.folder)}\`. ` +
  'If a call is refused and asked to be issued again with a changed input, issue exactly that input: it keeps the seat. ' +
  'An implementer started any other way runs in this checkout.'

export const pausedReason = (ticket: IssueRef) =>
  `Build is paused in Craftory. Do not start ${ticket}; wait until the user resumes it, and do not call Agent for ${ticket} before then.`

const blockedReason = (ticket: IssueRef, by: readonly IssueRef[]) =>
  `${ticket} is blocked by ${by.join(', ')}, which ${by.length === 1 ? 'is' : 'are'} not merged yet. ` +
  `Launch ${ticket} after ${by.join(', ')} is merged into the integration branch, and do not call Agent for ${ticket} before then.`

const humanReason = (ticket: IssueRef) =>
  `${ticket} is ready-for-human, so Craftory does not give it to an agent. Leave it for the user, tell them it needs them, and carry on with the other tickets.`

const duplicateReason = (ticket: IssueRef) =>
  `${ticket} already has an agent running. Wait for it to report instead of starting a second one for ${ticket}.`

/**
 * Whether this Agent call is a Build implementer, and what to do with it. An implementer asks
 * for a worktree (`isolation: 'worktree'`, as implement-spec step 4 instructs) while Build runs
 * and names a ticket of the active feature. Mergers and explorers name tickets too but ask for
 * no worktree, so they pass untouched.
 *
 * A call that already carries the name Craftory gives that ticket's implementer is the steered
 * input re-issued: auto mode refuses an input a hook changed and has the model issue it again,
 * without `isolation` and under a new tool_use_id. It is an implementer too, and keeps its name.
 */
export function decideSpawn(args: {
  call: AgentCall
  ledger: BuildLedger
  config: CraftoryConfig
  isBuildRunning: boolean
  tickets: readonly TicketRow[]
  integrationBranch: string
  /** The rate-limit windows as last read; none off a subscription. */
  windows?: WindowReading
  /** Build or the Feature, when over its budget: deny.overBudget then refuses the spawn. */
  overrun?: Overrun | null
  /** Tickets retried on a stronger model: seated in the worktree and branch their last agent kept. */
  kept?: Readonly<Record<IssueRef, Pick<AgentRecord, 'worktree' | 'branch'>>>
}): SpawnDecision {
  const { call, ledger, config, isBuildRunning, tickets, integrationBranch } = args
  if (!isBuildRunning) return { kind: 'pass' }
  const row = ticketOf(call, tickets)
  if (row === undefined) return { kind: 'pass' }
  const ticket = row.issue.ref
  const isReissue = call.name !== undefined && isCraftoryName(call.name, ticket, row.issue.title)
  if (call.isolation !== 'worktree' && !isReissue) return { kind: 'pass' }
  const deny = (reason: string, isQueued = false): SpawnDecision => ({
    kind: 'deny',
    reason,
    ticket,
    isQueued,
  })
  if (row.status === 'human') return deny(humanReason(ticket))
  if (row.status === 'blocked') return deny(blockedReason(ticket, row.blockedBy))
  if (runningTickets(ledger).includes(ticket)) return deny(duplicateReason(ticket))
  const overBudget = overBudgetVerdict(config.deny, args.overrun)
  if (overBudget !== null)
    return deny(overBudgetDenial(`the agent for ${ticket}`, overBudget.overrun, overBudget.via))
  if (ledger.isPaused) return deny(pausedReason(ticket), true)
  const running = runningTickets(ledger)
  const { maxParallel } = config.worktrees
  const throttle = args.windows === undefined ? null : throttleInForce(args.windows, config)
  if (throttle !== null && running.length >= throttle.parallel)
    return deny(throttleReason(ticket, running, throttle), true)
  if (running.length >= maxParallel) return deny(queueReason(ticket, running, maxParallel), true)
  const taken = new Set([
    ...Object.values(ledger.runs).map(run => run.name),
    ...Object.values(ledger.pending).map(seat => seat.plan.name),
  ])
  const name = isReissue ? call.name! : agentName(ticket, row.issue.title, taken)
  const plan = seatPlan({ config, ref: ticket, title: row.issue.title, name, integrationBranch })
  const kept = args.kept?.[ticket]
  return {
    kind: 'steer',
    name,
    plan: kept === undefined ? plan : { ...plan, path: kept.worktree, branch: kept.branch },
  }
}

export const addPending = (
  ledger: BuildLedger,
  toolUseId: string,
  plan: SeatPlan,
  at: Millis,
): BuildLedger => ({
  ...ledger,
  pending: { ...ledger.pending, [toolUseId]: { toolUseId, plan, at } },
})

export const addQueued = (ledger: BuildLedger, ticket: IssueRef): BuildLedger =>
  ledger.queued.includes(ticket) ? ledger : { ...ledger, queued: [...ledger.queued, ticket] }

export const dropPending = (ledger: BuildLedger, toolUseId: string): BuildLedger => {
  if (!(toolUseId in ledger.pending)) return ledger
  return {
    ...ledger,
    pending: Object.fromEntries(Object.entries(ledger.pending).filter(([id]) => id !== toolUseId)),
  }
}

export function seated(
  ledger: BuildLedger,
  toolUseId: string,
  agentId: AgentId,
  budget: number,
  at: Millis,
  /** What the agent runs on, as its spawn answered. */
  model?: string,
): BuildLedger {
  const seat = ledger.pending[toolUseId]
  if (seat === undefined) return ledger
  const { plan } = seat
  const run: AgentRun = {
    agentId,
    ticket: plan.ticket,
    name: plan.name,
    worktree: plan.path,
    branch: plan.branch,
    tokens: 0,
    budget,
    budgetState: 'ok',
    stop: null,
    status: 'running',
    tddStep: null,
    startedAt: at,
    lastAt: at,
    ...(model !== undefined && { model }),
  }
  const dropped = dropPending(ledger, toolUseId)
  return {
    ...dropped,
    runs: { ...dropped.runs, [agentId]: run },
    queued: dropped.queued.filter(ref => ref !== plan.ticket),
  }
}

export function recordUsage(
  ledger: BuildLedger,
  agentId: AgentId,
  tokens: number,
  at: Millis,
): { ledger: BuildLedger; crossed: 'near' | 'over' | null; run: AgentRun | null } {
  const run = ledger.runs[agentId]
  if (run === undefined) return { ledger, crossed: null, run: null }
  const total = run.tokens + tokens
  const state = budgetState(total, run.budget)
  const crossed = state === run.budgetState || state === 'ok' ? null : state
  const next: AgentRun = {
    ...run,
    tokens: total,
    budgetState: state,
    stop: run.stop ?? (state === 'over' ? { cause: 'budget', isDelivered: false } : null),
    lastAt: at,
  }
  return { ledger: { ...ledger, runs: { ...ledger.runs, [agentId]: next } }, crossed, run: next }
}

export function patchRun(
  ledger: BuildLedger,
  agentId: AgentId,
  patch: Partial<AgentRun>,
): BuildLedger {
  const run = ledger.runs[agentId]
  return run === undefined
    ? ledger
    : { ...ledger, runs: { ...ledger.runs, [agentId]: { ...run, ...patch } } }
}

const TDD_FULL = /\b(red|green|refactor)\b[^\n\d]{0,20}?\btest\s+(\d+)\s+of\s+(\d+)/i
const TDD_LEAD = /^\s*(?:TDD\s*[:·-]\s*)?(red|green|refactor)\s*(?:[:·-]|$)/im

export function tddStepOf(answer: string): string | null {
  const full = TDD_FULL.exec(answer)
  if (full) return `${full[1]!.toLowerCase()} · test ${full[2]} of ${full[3]}`
  const lead = TDD_LEAD.exec(answer)
  return lead ? lead[1]!.toLowerCase() : null
}

export type FinishReason = 'answer' | 'aborted' | 'refusal' | 'error'

export function finishRun(
  ledger: BuildLedger,
  agentId: AgentId,
  reason: FinishReason,
  at: Millis,
): { ledger: BuildLedger; run: AgentRun | null } {
  const run = ledger.runs[agentId]
  if (run === undefined || run.status !== 'running') return { ledger, run: null }
  const status: AgentRun['status'] =
    reason === 'refusal' || reason === 'error'
      ? 'failed'
      : reason === 'aborted' || run.stop?.isDelivered === true
        ? 'stopped'
        : 'done'
  const finished: AgentRun = { ...run, status, lastAt: at }
  return { ledger: { ...ledger, runs: { ...ledger.runs, [agentId]: finished } }, run: finished }
}

/** The ticket's running agents get the new budget, and their budget state is judged against it. */
export function raiseRunBudget(ledger: BuildLedger, ticket: IssueRef, budget: number): BuildLedger {
  return {
    ...ledger,
    runs: Object.fromEntries(
      Object.entries(ledger.runs).map(([id, run]) => [
        id,
        run.ticket === ticket && run.status === 'running'
          ? { ...run, budget, budgetState: budgetState(run.tokens, budget) }
          : run,
      ]),
    ),
  }
}

export const isoOf = (ms: Millis): IsoTime => new Date(ms).toISOString()

export function recordOf(run: AgentRun): AgentRecord {
  const isOver =
    run.budgetState === 'over' && (run.status === 'running' || run.status === 'stopped')
  return {
    ticket: run.ticket,
    name: run.name,
    branch: run.branch,
    worktree: run.worktree,
    tokens: run.tokens,
    budget: run.budget,
    outcome: isOver ? 'over-budget' : run.status,
    startedAt: isoOf(run.startedAt),
    ...(run.status !== 'running' && { endedAt: isoOf(run.lastAt) }),
    ...(run.model !== undefined && { model: run.model }),
  }
}

export const pauseText =
  'Craftory: the user paused Build. Finish the step you are on, commit, report where you stopped, then end.'

export const markStopping = (
  ledger: BuildLedger,
  agentId: AgentId,
  cause: StopCause,
): BuildLedger => patchRun(ledger, agentId, { stop: { cause, isDelivered: false } })

export const deliverStop = (ledger: BuildLedger, agentId: AgentId): BuildLedger => {
  const stop = ledger.runs[agentId]?.stop
  return stop ? patchRun(ledger, agentId, { stop: { ...stop, isDelivered: true } }) : ledger
}

const keptNote = (run: AgentRun) => `Its worktree ${run.worktree} is kept`

/**
 * What the parent model reads as the Agent result once Craftory has ended an agent at its next
 * step. The agent itself never takes another turn, so nothing sent to it would be read.
 */
export const stoppedAnswer = (run: AgentRun): string => {
  const { ticket } = run
  const cause = run.stop?.cause ?? 'budget'
  switch (cause) {
    case 'conflict':
      return (
        `Stopped by Craftory: ${ticket} stopped on a merge conflict after the integration branch moved, and was ended. ` +
        `${keptNote(run)}. Do not restart ${ticket}, merge, or remove the worktree. ` +
        'Tell the user which files conflict and that they resolve it, then carry on with the other tickets.'
      )
    case 'budget':
      return (
        `Stopped by Craftory: ${ticket} reached its ${budgetK(run.budget)} token budget and was ended before it finished. ` +
        `${keptNote(run)} with what it committed. Do not restart ${ticket} or remove the worktree. ` +
        'Tell the user it ran out of budget, which the Craftory band lets them raise, and carry on with the other tickets.'
      )
    default: {
      const _exhaustive: never = cause
      return _exhaustive
    }
  }
}

export const stoppedStep = (turnId: string, index: number, run: AgentRun) => ({
  turnId,
  index,
  answer: stoppedAnswer(run),
  toolUses: [],
  stopReason: 'end_turn' as const,
  usage: null,
})

export function moveNotices(
  ledger: BuildLedger,
  worktrees: readonly Pick<Worktree, 'path' | 'behind'>[],
  integrationBranch: string,
): { agentId: AgentId; text: string }[] {
  return liveRuns(ledger).flatMap(run => {
    const behind = worktrees.find(w => samePath(w.path, run.worktree))?.behind ?? 0
    if (behind === 0 || run.stop !== null) return []
    return [
      {
        agentId: run.agentId,
        text:
          `Craftory: ${integrationBranch} moved and your branch is ${behind} commit${behind === 1 ? '' : 's'} behind it. ` +
          `At your next safe point, merge ${integrationBranch} into your branch, run the tests, then carry on.`,
      },
    ]
  })
}

export const samePath = (absolute: string, relative: string) => {
  const a = absolute.replace(/\/+$/, '')
  const r = relative.replace(/^\.\//, '').replace(/\/+$/, '')
  return a === r || a.endsWith(`/${r}`)
}

export type KeepWhy = 'running' | 'unmerged' | 'failed' | 'over-budget' | 'stopped'

const USER_DECIDES = ', and the user decides what happens to its work'

export const KEEP_REASONS: Record<KeepWhy, string> = {
  running: 'an agent is still working in it',
  unmerged: `its work is not merged yet${USER_DECIDES}`,
  failed: `its agent failed${USER_DECIDES}`,
  'over-budget': `its agent ran out of token budget${USER_DECIDES}`,
  stopped: `its agent was stopped${USER_DECIDES}`,
}

const TAIL_LINES = 3
const TAIL_CHARS = 240

/** The last few non-empty lines of a run's output, on one line, for a ticket card. */
export function outputTail(stdout: string, stderr: string): string {
  const lines = `${stdout}\n${stderr}`
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
  const tail = lines.slice(-TAIL_LINES).join(' · ')
  return tail.length > TAIL_CHARS ? `…${tail.slice(-(TAIL_CHARS - 1))}` : tail
}

/**
 * Whether `$.process.run` rejected because the child outran its `timeoutMs`: the engine kills it
 * and says it was still running (`… aborted: still running after 30000ms`). Any other rejection,
 * a command that could not start among them, is not a timeout however long it took.
 */
export const isRunTimeout = (message: string) => /\bstill running after \d+ ?ms\b/.test(message)

/** What one run of `worktrees.test` says about the ticket. */
export function testRunOf(
  outcome:
    | { kind: 'exited'; exitCode: number; stdout: string; stderr: string }
    | { kind: 'timed-out' }
    | { kind: 'not-run'; message: string },
  at: Millis,
): TestRun {
  const base = { at: isoOf(at) }
  switch (outcome.kind) {
    case 'exited': {
      if (outcome.exitCode === 0) return { ...base, passed: true }
      const tail = outputTail(outcome.stdout, outcome.stderr)
      return { ...base, passed: false, reason: `exit ${outcome.exitCode}`, ...(tail && { tail }) }
    }
    case 'timed-out':
      return { ...base, passed: false, reason: 'timed out' }
    case 'not-run':
      return { ...base, passed: false, reason: `could not run: ${outcome.message}` }
    default: {
      const _exhaustive: never = outcome
      return _exhaustive
    }
  }
}

/** The attempt's outcome with its latest test run applied: a done attempt whose tests fail is Failed. */
export const outcomeOf = (r: AgentRecord): AgentRecord['outcome'] =>
  r.outcome === 'done' && r.test?.passed === false ? 'failed' : r.outcome

const testNote = (r: AgentRecord): string | null =>
  r.test === undefined || r.test.passed
    ? null
    : `tests ${r.test.reason ?? 'failed'}${r.test.tail ? `: ${r.test.tail}` : ''}`

export function cleanupPlan(args: {
  records: readonly AgentRecord[]
  merged: ReadonlySet<string>
  config: CraftoryConfig
  running: ReadonlySet<string>
}): { remove: string[]; keep: { path: string; why: KeepWhy }[] } {
  const { records, merged, config, running } = args
  const remove: string[] = []
  const keep: { path: string; why: KeepWhy }[] = []
  for (const r of records) {
    const outcome = outcomeOf(r)
    if (running.has(r.worktree) || outcome === 'running') {
      keep.push({ path: r.worktree, why: 'running' })
    } else if (outcome === 'done') {
      if (merged.has(r.ticket) && config.worktrees.removeAfterMerge) remove.push(r.worktree)
      else keep.push({ path: r.worktree, why: 'unmerged' })
    } else if (config.worktrees.keepFailed) {
      keep.push({ path: r.worktree, why: outcome })
    } else {
      remove.push(r.worktree)
    }
  }
  return { remove, keep }
}

export type RowStatus =
  | 'merged'
  | 'awaiting-merge'
  | 'running'
  | 'queued'
  | 'needs-you'
  | 'near'
  | 'over'
  | 'failed'
  | 'stopped'

export type AgentRow = {
  ref: IssueRef
  title: string
  status: RowStatus
  step: string | null
  tokens: number
  budget: number
  elapsedMs: number | null
  worktree: string | null
  branch: string | null
  added: number | null
  deleted: number | null
  commits: string | null
  note: string | null
  /** The ticket's dollars beside its token bar, `≈` when shared with other agents. */
  spend?: string | null
  /** The model **Retry on …** offers this Failed or Over budget ticket; null for none. */
  retryOn: string | null
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const recordRowStatus = (r: AgentRecord): RowStatus =>
  r.outcome === 'over-budget' && r.tokens >= r.budget
    ? 'over'
    : outcomeOf(r) === 'failed'
      ? 'failed'
      : r.outcome === 'done'
        ? 'awaiting-merge'
        : 'stopped'

export function agentRows(args: {
  tickets: readonly TicketRow[]
  ledger: BuildLedger
  records: Readonly<Record<string, AgentRecord>>
  worktrees: readonly Worktree[]
  config: CraftoryConfig
  integrationBranch: string
  now: Millis
}): AgentRow[] {
  const { tickets, ledger, records, worktrees, config, integrationBranch, now } = args
  return [...tickets]
    .sort((a, b) => byNumber(a.issue, b.issue))
    .map((row): AgentRow => {
      const ref = row.issue.ref
      const run = runOf(ledger, ref)
      const record = records[ref]
      const base: Omit<AgentRow, 'status'> = {
        ref,
        title: row.issue.title,
        step: null,
        tokens: 0,
        budget: budgetFor(config, record),
        elapsedMs: null,
        worktree: null,
        branch: null,
        added: null,
        deleted: null,
        commits: null,
        note: null,
        retryOn: null,
      }
      const withGit = (path: string): Partial<AgentRow> => {
        const w = worktrees.find(x => samePath(x.path, path))
        if (w === undefined) return {}
        return {
          added: w.added,
          deleted: w.deleted,
          commits: [
            plural(w.commits, 'commit'),
            ...(w.behind > 0 ? [`${w.behind} behind`] : []),
          ].join(' · '),
        }
      }
      if (row.status === 'merged') {
        const kept = record !== undefined && worktrees.some(w => samePath(w.path, record.worktree))
        return {
          ...base,
          status: 'merged',
          tokens: record?.tokens ?? 0,
          elapsedMs: elapsedOf(record),
          note: `merged into ${integrationBranch} · worktree ${kept ? 'kept' : 'removed'}`,
        }
      }
      if (run?.status === 'running') {
        const status: RowStatus =
          run.budgetState === 'over'
            ? 'over'
            : run.stop !== null
              ? 'stopped'
              : run.budgetState === 'near'
                ? 'near'
                : 'running'
        return {
          ...base,
          status,
          step: run.tddStep,
          tokens: run.tokens,
          budget: run.budget,
          elapsedMs: now - run.startedAt,
          worktree: run.worktree,
          branch: run.branch,
          ...withGit(run.worktree),
        }
      }
      if (record !== undefined) {
        const status = recordRowStatus(record)
        return {
          ...base,
          status,
          retryOn: retryModel({
            status,
            escalateTo: config.routing.escalateTo,
            lastModel: record.model,
          }),
          tokens: record.tokens,
          elapsedMs: elapsedOf(record),
          worktree: record.worktree,
          branch: record.branch,
          note:
            record.outcome === 'over-budget' && record.tokens < record.budget
              ? `budget raised to ${budgetK(record.budget)} · run it again to continue`
              : testNote(record),
          ...withGit(record.worktree),
        }
      }
      if (row.status === 'human') {
        return { ...base, status: 'needs-you', note: 'ready-for-human · not for agents' }
      }
      if (row.status === 'blocked') {
        return { ...base, status: 'queued', note: `waits for ${row.blockedBy.join(', ')}` }
      }
      return {
        ...base,
        status: 'queued',
        note: ledger.isPaused
          ? 'paused'
          : ledger.queued.includes(ref)
            ? 'waits for a free slot'
            : 'ready to start',
      }
    })
}

const elapsedOf = (record: AgentRecord | undefined): number | null => {
  if (record === undefined) return null
  const end =
    record.endedAt === undefined ? Date.parse(record.startedAt) : Date.parse(record.endedAt)
  const ms = end - Date.parse(record.startedAt)
  return Number.isFinite(ms) ? ms : null
}

export const ROW_LABELS: Record<RowStatus, string> = {
  merged: 'Merged',
  'awaiting-merge': 'Done',
  running: 'Running',
  queued: 'Queued',
  'needs-you': 'Needs you',
  near: 'Near budget',
  over: 'Over budget',
  failed: 'Failed',
  stopped: 'Stopped',
}

/** An agent still at work: running, or running near its budget. */
export const isRunning = (row: AgentRow) => row.status === 'running' || row.status === 'near'

/** The Feature's agents still at work, for the pane header's progress and the agents list. */
export const runningAgents = (view: Pick<AgentsView, 'rows'> | null): AgentRow[] =>
  (view?.rows ?? []).filter(isRunning)

export function agentSummary(rows: readonly AgentRow[]): string {
  const n = (...statuses: RowStatus[]) => rows.filter(r => statuses.includes(r.status)).length
  const parts: [number, string][] = [
    [n('running', 'near'), 'running'],
    [n('over'), 'over budget'],
    [n('failed'), 'failed'],
    [n('stopped'), 'stopped'],
    [n('awaiting-merge'), 'to merge'],
    [n('merged'), 'merged'],
    [n('queued'), 'queued'],
    [n('needs-you'), 'for you'],
  ]
  return parts.flatMap(([count, word]) => (count > 0 ? [`${count} ${word}`] : [])).join(' · ')
}

export const kTokens = (n: number) => (n === 0 ? '0' : `${(n / 1000).toFixed(1)}k`)

export function elapsedText(ms: number | null): string {
  if (ms === null || ms <= 0) return '—'
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

export type AgentsView = {
  summary: string
  tokens: string
  rows: AgentRow[]
  more: number
  footer: string
  isPaused: boolean
  note: string | null
}

export const MAX_AGENT_ROWS = 8

export function agentsView(args: {
  rows: readonly AgentRow[]
  config: CraftoryConfig
  isPaused: boolean
  note: string | null
  /** Throttling is in force: the summary says so, so the lower parallelism is no mystery. */
  isThrottled?: boolean
}): AgentsView {
  const { rows, config, isPaused, note } = args
  const summary = agentSummary(rows)
  return {
    summary: args.isThrottled === true ? [summary, THROTTLED].filter(Boolean).join(' · ') : summary,
    tokens: `${kTokens(rows.reduce((sum, r) => sum + r.tokens, 0))} tokens`,
    rows: rows.slice(0, MAX_AGENT_ROWS),
    more: Math.max(0, rows.length - MAX_AGENT_ROWS),
    footer: `One git worktree per agent · ${budgetK(config.worktrees.tokenBudget)} token budget each`,
    isPaused,
    note,
  }
}

export const hasMeterLine = (row: AgentRow) =>
  row.tokens > 0 || row.step !== null || row.elapsedMs !== null

export const hasWorktreeLine = (row: AgentRow) => row.worktree !== null || row.note !== null

export function barRole(row: AgentRow): 'skill' | 'hook' | 'danger' | 'perm' {
  if (row.status === 'merged') return 'perm'
  const state = budgetState(row.tokens, row.budget)
  return state === 'over' ? 'danger' : state === 'near' ? 'hook' : 'skill'
}

export const barPercent = (row: AgentRow) =>
  Math.min(100, Math.round((row.tokens / Math.max(1, row.budget)) * 100))
