import type {
  AgentRecord,
  BuildLedger,
  CraftoryConfig,
  Feature,
  Issue,
  IssueRef,
  PhaseId,
  PhaseMark,
  PullRequest,
  Running,
  SkillName,
  TrackerSnapshot,
} from '../types'
import type { BudgetStanding } from './budgets'
import { budgetK, outcomeOf } from './build'
import { isSkipped } from './features'
import { PHASE_ORDER, PHASES, predecessor } from './phases'
import { argFor, byNumber } from './tracker/refs'

export type SkipReason = 'off' | 'feature' | 'entry'

export type PhaseState =
  | { kind: 'done'; artifact: string | null }
  | { kind: 'running'; progress: string | null }
  | { kind: 'needs-you'; meta: string }
  | { kind: 'failed'; meta: string }
  /** An implementer ran out of its token budget. */
  | { kind: 'over-budget'; unit: 'tokens'; ticket: IssueRef; budget: number }
  /** The phase's dollar spend reached its budget, while it runs, is up next or waits on you. */
  | { kind: 'over-budget'; unit: 'usd'; usd: number; budget: number }
  | { kind: 'next' }
  | { kind: 'gated'; by: PhaseId; blockers: string[] }
  | { kind: 'skipped'; why: SkipReason }
  | { kind: 'todo' }

export type PhaseView = {
  phase: PhaseId
  state: PhaseState
  command: SkillName | null
  args: string
  artifact: string | null
  blockers: string[]
  canMarkDone: boolean
}

/** Where a ticket stands in its Feature's flow; `human` is ready-for-human, for no agent. */
export const TICKET_STATUS = {
  merged: 'merged',
  ready: 'ready',
  blocked: 'blocked',
  human: 'human',
  open: 'open',
} as const

export type TicketStatus = (typeof TICKET_STATUS)[keyof typeof TICKET_STATUS]

export type TicketRow = { issue: Issue; status: TicketStatus; blockedBy: IssueRef[] }

export type Flow = {
  feature: Feature
  title: string
  phases: PhaseView[]
  next: PhaseId | null
  current: PhaseId | null
  doneCount: number
  enabledCount: number
  spec: Issue | null
  tickets: TicketRow[]
  /** The Feature's pull request is still open: Ship reads as done once it is ready, before it merges. */
  hasOpenPr?: true
  /** Review is done and the known Code host has no PR yet: Ship can ask for one, `base` null when unread. */
  openPr?: { branch: string; base: string | null }
}

export type FlowInput = {
  feature: Feature
  config: CraftoryConfig
  tracker: TrackerSnapshot | null
  /** The active Feature's PR as the Code host answers it; a Feature gets it only from its own integration branch. */
  pr?: PullRequest | null
  /** The Code host behind `origin`, with its default branch; null or left out when none is known. */
  codeHost?: { defaultBranch: string | null } | null
  running: Running | null
  build?: BuildLedger | null
  /** Each phase's dollar spend against its budget; a phase left out has none. */
  budgets?: Partial<Record<PhaseId, BudgetStanding>>
  /** What Build asks after the spec reference, such as a draft PR; none when left out. */
  buildRequest?: string | null
}

export type Facts = {
  feature: Feature
  spec: Issue | null
  tickets: TicketRow[]
  marks: Partial<Record<PhaseId, PhaseMark>>
  runningPhase: PhaseId | null
  pr: PullRequest | null
  liveAgents: number
  hasTrackerEvidence: boolean
  /** The configured per-agent budget; a record's own budget counts only when higher. */
  tokenBudget: number
}

export type Evidence =
  | { done: true; artifact: string | null }
  | { done: false; blockers: string[]; artifact?: string | null }

export type Rule = (facts: Facts) => Evidence

const isMerged = (issue: Issue) => issue.status === 'done' || issue.status === 'closed'

const ticketStatus = (issue: Issue, byRef: ReadonlyMap<string, Issue>): TicketStatus => {
  if (isMerged(issue)) return 'merged'
  if (issue.role === 'ready-for-human') return 'human'
  const open = issue.blockedBy.filter(ref => {
    const blocker = byRef.get(ref)
    return blocker === undefined || !isMerged(blocker)
  })
  if (open.length > 0) return 'blocked'
  return issue.role === 'ready-for-agent' || issue.role === null ? 'ready' : 'open'
}

const count = (rows: readonly TicketRow[], status: TicketStatus) =>
  rows.filter(r => r.status === status).length

export function ticketsLine(rows: readonly TicketRow[]): string {
  const refs = rows.map(r => r.issue).sort(byNumber)
  const span = refs.length > 1 ? `${refs[0]!.ref} to ${refs.at(-1)!.ref}` : refs[0]!.ref
  const parts = (
    [
      ['merged', 'merged'],
      ['ready', 'ready'],
      ['blocked', 'blocked'],
      ['human', 'for you'],
      ['open', 'open'],
    ] as const
  ).flatMap(([status, word]) => {
    const n = count(rows, status)
    return n > 0 ? [`${n} ${word}`] : []
  })
  return [span, ...(parts.length > 0 ? [parts.join(', ')] : [])].join(' · ')
}

const laterStarted = (f: Facts, phase: PhaseId) =>
  PHASE_ORDER.slice(PHASE_ORDER.indexOf(phase) + 1).some(
    p => f.marks[p]?.ranAt !== undefined || f.runningPhase === p,
  )

const integrationBranchOf = (f: Facts): string | null =>
  f.feature.kind === 'specced' ? f.feature.record.integrationBranch || null : null

const listRefs = (rows: readonly TicketRow[]) => {
  const refs = rows.map(r => r.issue.ref)
  return refs.length > 3
    ? `${refs.slice(0, 3).join(', ')} and ${refs.length - 3} more`
    : refs.join(', ')
}

const agentsOf = (f: Facts): AgentRecord[] =>
  f.feature.kind === 'specced' ? Object.values(f.feature.record.agents) : []

const lastMergeAt = (f: Facts): number =>
  Math.max(
    0,
    ...agentsOf(f)
      .filter(a => a.outcome === 'done' && a.endedAt !== undefined)
      .map(a => Date.parse(a.endedAt!)),
  )

const RULES: Record<PhaseId, Rule> = {
  align: f => {
    const mark = f.marks.align
    const artifact = mark?.artifacts?.join(' · ') ?? null
    if (mark?.ranAt !== undefined && (laterStarted(f, 'align') || f.spec !== null))
      return { done: true, artifact }
    return {
      done: false,
      blockers: [mark?.ranAt !== undefined ? 'the grill has not ended' : 'not run yet'],
      artifact,
    }
  },
  spec: f => {
    if (f.spec !== null) return { done: true, artifact: f.spec.location }
    if (f.feature.kind === 'specced') return { done: true, artifact: f.feature.record.spec }
    return { done: false, blockers: ['no spec is attached to this feature yet'] }
  },
  tickets: f => {
    if (f.tickets.length === 0) return { done: false, blockers: ['no tickets yet'] }
    if (f.tickets.length > 1 && f.tickets.every(t => t.issue.blockedBy.length === 0))
      return { done: false, blockers: ['the tickets have no blocking edges'] }
    return { done: true, artifact: ticketsLine(f.tickets) }
  },
  build: f => {
    const branch = integrationBranchOf(f)
    const work = f.tickets.filter(t => t.status !== 'human')
    if (work.length === 0)
      return { done: false, blockers: ['no tickets to build'], artifact: branch }
    const open = work.filter(t => t.status !== 'merged')
    if (open.length === 0) return { done: true, artifact: branch }
    return { done: false, blockers: [`${listRefs(open)} not merged yet`], artifact: branch }
  },
  review: f => {
    const mark = f.marks.review
    const branch = integrationBranchOf(f)
    const blocked = (why: string): Evidence => ({ done: false, blockers: [why], artifact: branch })
    if (!EVIDENCE.build(f).done) return blocked('Build is not done')
    if (mark?.ranAt === undefined)
      return blocked('code-review has not run on the integration branch')
    if (mark.endedAt === undefined) return blocked('the review has not finished')
    if (lastMergeAt(f) > Date.parse(mark.endedAt))
      return blocked('a ticket merged after the last review')
    return { done: true, artifact: branch }
  },
  ship: f => {
    const pr = f.pr
    if (pr === null) return { done: false, blockers: ['no pull request yet'] }
    if (pr.state === 'closed')
      return { done: false, blockers: ['the pull request was closed'], artifact: pr.url }
    if (pr.state === 'open' && pr.isDraft)
      return {
        done: false,
        blockers: ['the pull request is still a draft'],
        artifact: `${pr.ref} (draft)`,
      }
    return { done: true, artifact: pr.url }
  },
  retro: f => {
    const mark = f.marks.retro
    if (!EVIDENCE.ship(f).done) return { done: false, blockers: ['Ship is not done'] }
    if (mark?.ranAt === undefined) return { done: false, blockers: ['not run yet'] }
    if (mark.endedAt === undefined) return { done: false, blockers: ['the retro has not finished'] }
    // The ranked suggestions /retro produced are the evidence, none among them when it said so
    const ranked = mark.artifacts?.at(-1)
    if (ranked !== undefined) return { done: true, artifact: ranked }
    if (mark.unparsedAt !== undefined)
      return { done: false, blockers: ['the retro produced no ranked suggestions'] }
    // A retro that finished before its suggestions were read stays done
    return { done: true, artifact: null }
  },
}

export const canMark = (f: Facts, phase: PhaseId): boolean =>
  PHASES[phase].markDone === 'always' || !f.hasTrackerEvidence

/** The one place a person's mark stands in for evidence that is not there yet. */
export const EVIDENCE = Object.fromEntries(
  PHASE_ORDER.map((phase): [PhaseId, Rule] => [
    phase,
    f => {
      const evidence = RULES[phase](f)
      return !evidence.done && canMark(f, phase) && f.marks[phase]?.markedDoneAt !== undefined
        ? { done: true, artifact: evidence.artifact ?? null }
        : evidence
    },
  ]),
) as Record<PhaseId, Rule>

const buildProgress = (f: Facts): string | null => {
  const work = f.tickets.filter(t => t.status !== 'human')
  return work.length === 0
    ? null
    : `${work.filter(t => t.status === 'merged').length}/${work.length}`
}

function buildAttention(f: Facts): PhaseState | undefined {
  const merged = new Set(
    f.tickets.filter(t => t.status === 'merged').map(t => t.issue.ref as string),
  )
  const open = agentsOf(f).filter(a => !merged.has(a.ticket))
  const budgetOf = (a: AgentRecord) => Math.max(f.tokenBudget, a.budget)
  const over = open.find(a => a.outcome === 'over-budget' && a.tokens >= budgetOf(a))
  if (over !== undefined)
    return { kind: 'over-budget', unit: 'tokens', ticket: over.ticket, budget: budgetOf(over) }
  const failed = open.find(a => outcomeOf(a) === 'failed')
  return failed === undefined ? undefined : { kind: 'failed', meta: `${failed.ticket} failed` }
}

export const isSelfEntry = (feature: Feature): boolean =>
  feature.kind === 'specced' &&
  feature.record.origin === 'issue' &&
  feature.record.entry === 'build'

/** The PR when it comes from the Feature's integration branch: the Code host reads only the active one's. */
const prFrom = (feature: Feature, pr: PullRequest | null): PullRequest | null =>
  pr !== null && feature.kind === 'specced' && pr.branch === feature.record.integrationBranch
    ? pr
    : null

export function factsOf({ feature, config, tracker, pr, running, build }: FlowInput): Facts {
  const issues = tracker?.rich ? tracker.issues : []
  const specRef = feature.kind === 'specced' ? feature.record.spec : null
  const byRef = new Map(issues.map(i => [i.ref as string, i]))
  const own = specRef === null ? [] : issues.filter(i => i.parent === specRef).sort(byNumber)
  const itself = specRef === null ? undefined : byRef.get(specRef)
  const children = own.length === 0 && isSelfEntry(feature) && itself ? [itself] : own
  const live =
    running !== null && (running.feature === null || running.feature === feature.key)
      ? running.phase
      : null
  return {
    feature,
    spec: specRef === null ? null : (byRef.get(specRef) ?? null),
    tickets: children.map(issue => ({
      issue,
      status: ticketStatus(issue, byRef),
      blockedBy: issue.blockedBy,
    })),
    marks: feature.kind === 'draft' ? feature.draft.marks : feature.record.marks,
    runningPhase: live,
    pr: prFrom(feature, pr ?? null),
    liveAgents: Object.values(build?.runs ?? {}).filter(r => r.status === 'running').length,
    hasTrackerEvidence: tracker?.rich ?? true,
    tokenBudget: config.worktrees.tokenBudget,
  }
}

const skipReason = (input: FlowInput, phase: PhaseId): SkipReason | undefined => {
  const { feature, config } = input
  if (!config.phases[phase].enabled) return 'off'
  if (feature.kind === 'specced' && isSkipped(feature.record, phase)) return 'feature'
  const entry = feature.kind === 'draft' ? feature.draft.entry : feature.record.entry
  return PHASE_ORDER.indexOf(phase) < PHASE_ORDER.indexOf(entry) ? 'entry' : undefined
}

const OPEN_FOR_MARK: ReadonlySet<PhaseState['kind']> = new Set(['todo', 'next', 'gated'])

/** The states a phase over its dollar budget gives way to Over budget from. */
const OVER_BUDGET_SHOWS: ReadonlySet<PhaseState['kind']> = new Set(['running', 'next', 'needs-you'])

export function deriveFlow(input: FlowInput): Flow {
  const { feature, config, running } = input
  const facts = factsOf(input)
  const live = facts.runningPhase === null ? null : running
  const evidence = Object.fromEntries(PHASE_ORDER.map(p => [p, EVIDENCE[p](facts)])) as Record<
    PhaseId,
    Evidence
  >
  const kindOf = (phase: PhaseId): PhaseState => {
    const why = skipReason(input, phase)
    if (why !== undefined) return { kind: 'skipped', why }
    const e = evidence[phase]
    if (phase === 'build' && !e.done) {
      const attention = buildAttention(facts)
      if (attention !== undefined) return attention
    }
    const progress = phase === 'build' ? buildProgress(facts) : null
    if (live !== null && live.phase === phase) {
      return live.isAwaitingUser
        ? { kind: 'needs-you', meta: live.progress ?? 'waiting on you' }
        : { kind: 'running', progress: live.progress ?? progress }
    }
    if (phase === 'build' && !e.done && facts.liveAgents > 0) return { kind: 'running', progress }
    if (e.done) return { kind: 'done', artifact: e.artifact }
    return { kind: 'todo' }
  }
  const states = Object.fromEntries(PHASE_ORDER.map(p => [p, kindOf(p)])) as Record<
    PhaseId,
    PhaseState
  >
  const on = (p: PhaseId) => states[p].kind !== 'skipped'
  const clearsGate = (p: PhaseId) =>
    states[p].kind === 'done' ||
    (PHASES[p].gateClears === 'ran' && facts.marks[p]?.ranAt !== undefined)
  const blockersOf = (p: PhaseId) => {
    const e = evidence[p]
    const state = states[p]
    if (state.kind === 'running' || state.kind === 'needs-you')
      return [`${PHASES[p].label} is still running`]
    if (state.kind === 'over-budget' && state.unit === 'tokens')
      return [`${state.ticket} hit its ${budgetK(state.budget)} token budget`]
    if (state.kind === 'failed') return [state.meta]
    return e.done ? [] : e.blockers
  }

  for (const phase of PHASE_ORDER) {
    if (states[phase].kind !== 'todo') continue
    const by = predecessor(phase, on)
    if (by !== undefined && config.phases[by].gate && !clearsGate(by)) {
      states[phase] = { kind: 'gated', by, blockers: blockersOf(by) }
    }
  }
  const lastDone = PHASE_ORDER.findLastIndex(p => states[p].kind === 'done')
  const candidate = PHASE_ORDER.slice(lastDone + 1).find(on)
  if (candidate !== undefined && config.automation.suggestNext && states[candidate].kind === 'todo')
    states[candidate] = { kind: 'next' }

  const spec = facts.spec
  const specRef = feature.kind === 'specced' ? feature.record.spec : ''
  const specArg = spec === null || specRef === '' ? specRef : argFor([spec], specRef as IssueRef)
  const buildArg =
    input.buildRequest && specArg !== '' ? `${specArg} ${input.buildRequest}` : specArg
  // Over budget is how a live phase looks; where the flow stands (next, current) is unchanged
  const shownOf = (phase: PhaseId): PhaseState => {
    const state = states[phase]
    const budget = input.budgets?.[phase]
    return budget?.level === 'over' && OVER_BUDGET_SHOWS.has(state.kind)
      ? { kind: 'over-budget', unit: 'usd', usd: budget.usd, budget: budget.budget }
      : state
  }
  const phases = PHASE_ORDER.map((phase): PhaseView => ({
    phase,
    state: shownOf(phase),
    command:
      phase === 'build' && isSelfEntry(feature)
        ? PHASES.build.commands[1]
        : (config.phases[phase].command ?? null),
    args: phase === 'tickets' ? specArg : phase === 'build' ? buildArg : '',
    artifact: evidence[phase].artifact ?? null,
    blockers: blockersOf(phase),
    canMarkDone: canMark(facts, phase) && OPEN_FOR_MARK.has(states[phase].kind),
  }))
  return {
    feature,
    title:
      spec?.title ||
      (feature.kind === 'draft' ? feature.draft.title : feature.record.title) ||
      'Untitled feature',
    phases,
    next: PHASE_ORDER.find(p => states[p].kind === 'next') ?? null,
    current:
      PHASE_ORDER.find(p => states[p].kind === 'running' || states[p].kind === 'needs-you') ?? null,
    doneCount: phases.filter(s => s.state.kind === 'done').length,
    enabledCount: phases.filter(s => s.state.kind !== 'skipped').length,
    spec,
    tickets: facts.tickets,
    ...(facts.pr?.state === 'open' && { hasOpenPr: true as const }),
    ...openPrOf(input, facts, states),
  }
}

function openPrOf(
  input: FlowInput,
  facts: Facts,
  states: Record<PhaseId, PhaseState>,
): Pick<Flow, 'openPr'> {
  const branch = integrationBranchOf(facts)
  const host = input.codeHost
  const isShipOpen = states.ship.kind !== 'done' && states.ship.kind !== 'skipped'
  if (!host || branch === null || facts.pr !== null || states.review.kind !== 'done' || !isShipOpen)
    return {}
  return { openPr: { branch, base: host.defaultBranch } }
}

export const waitingForTriage = (tracker: TrackerSnapshot | null): number =>
  tracker?.rich
    ? tracker.issues.filter(i => i.kind === 'issue' && i.role === 'needs-triage').length
    : 0
