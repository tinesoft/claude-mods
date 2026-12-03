import type {
  AgentSetup,
  ConfigPatch,
  CraftoryConfig,
  EnterAt,
  ModelId,
  PhaseConfig,
  PhaseId,
  PrefOverrides,
  Prefs,
  SettingsSection,
  TrackerKind,
  TrackerSetup,
  TriageRole,
} from '../types'
import { DEFAULT_LABELS } from './agents-md'
import { budgetText, parseBudget } from './budgets'
import { budgetK } from './build'
import { RANGES } from './config'
import { AGENT_DOCS, CONFIG_FILE, normalise, withSlash } from './files'
import { PHASE_ORDER, PHASES } from './phases'
import { THROTTLE_OFF } from './rate-limits'
import { EFFORTS, isAlias, isModelId, MODEL_ALIASES, SESSION } from './routing'
import { NO_COST_LEDGER_NOTE } from './spend'
import { otherNote } from './tracker/links'

export type SettingsFile = 'config' | 'tracker' | 'triage' | 'domain' | 'steering' | 'prefs'

export type SettingsFacts = {
  config: CraftoryConfig
  setup: AgentSetup
  prefs: Prefs
  /** This session's host keeps a cost ledger, so dollar budgets apply. */
  hasCost: boolean
}

export type SettingsChange = {
  config?: ConfigPatch
  setup?: (current: AgentSetup) => AgentSetup
  prefs?: PrefOverrides
}

export type Choice = readonly [value: string, label: string]

type RowBase = {
  id: string
  label: string
  hint?: string | ((facts: SettingsFacts) => string)
  file: SettingsFile
  visible?: (facts: SettingsFacts) => boolean
  /** On and not editable: another row decides it. The hint says which. */
  locked?: (facts: SettingsFacts) => boolean
  header?: true
  /** Hidden where it does nothing: off the terminal, where the surface draws in its own theme. */
  terminalOnly?: true
}

export type SettingsRow = RowBase &
  (
    | {
        control: 'switch'
        read: (facts: SettingsFacts) => boolean
        write: (on: boolean) => SettingsChange
      }
    | {
        control: 'choice'
        options: (facts: SettingsFacts) => readonly Choice[]
        read: (facts: SettingsFacts) => string
        write: (value: string) => SettingsChange
        /** A field under the choices for a value of the person's own. */
        custom?: CustomNumber | CustomText
      }
    | {
        control: 'text'
        read: (facts: SettingsFacts) => string
        write: (text: string) => SettingsChange
        placeholder?: string
        rows?: number
        allowEmpty?: true
        check?: (text: string) => string | null
      }
  )

/** An own-value field for text: the value it reads typed text as, null when it is none. */
export type CustomText = {
  placeholder: string
  read: (text: string) => string | null
  /** What the refusal says the field takes. */
  takes: string
}

/** An own-value field: what it reads typed text as, and the bounds config.json clamps it to. */
export type CustomNumber = {
  placeholder: string
  parse: (text: string) => number | null
  range: readonly [min: number, max: number]
  show: (n: number) => string
}

export type SectionDef = {
  id: SettingsSection
  title: string
  blurb: (facts: SettingsFacts) => string
  rows: readonly SettingsRow[]
  custom?: 'glossary'
}

const toggle = (
  id: string,
  label: string,
  hint: string,
  read: (c: CraftoryConfig) => boolean,
  patch: (on: boolean) => ConfigPatch,
  extra: Partial<RowBase> = {},
): SettingsRow => ({
  id,
  label,
  hint,
  file: 'config',
  ...extra,
  control: 'switch',
  read: f => read(f.config),
  write: on => ({ config: patch(on) }),
})

const line = (
  id: string,
  label: string,
  hint: string,
  read: (c: CraftoryConfig) => string,
  patch: (text: string) => ConfigPatch,
  extra: Partial<RowBase> & { check?: (text: string) => string | null; allowEmpty?: true } = {},
): SettingsRow => ({
  id,
  label,
  hint,
  file: 'config',
  ...extra,
  control: 'text',
  read: f => read(f.config),
  write: text => ({ config: patch(text.trim()) }),
})

export const pathCheck = (text: string) =>
  normalise(text) === undefined ? 'Use a path inside the repo, such as .scratch/' : null

const listOf = (text: string) =>
  text
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)

const numbers = (steps: readonly number[], show: (n: number) => string, current: number) =>
  [...new Set([...steps, current])].sort((a, b) => a - b).map((n): Choice => [String(n), show(n)])

/** Reads `text` as a number, scaled by the unit after it; null when it is not one, or the unit is unknown. */
const withUnit =
  (units: Record<string, number>, integer = true) =>
  (text: string): number | null => {
    const match = /^(\d+(?:\.\d+)?)\s*([a-z]*)$/i.exec(text.trim())
    if (match === null) return null
    const scale = units[match[2]!.toLowerCase()]
    if (scale === undefined) return null
    const n = Number(match[1]) * scale
    return integer && !Number.isInteger(n) ? null : Math.round(n)
  }

const rangeOf = (path: string) => RANGES[path]!

const showSeconds = (n: number) => (n % 60 === 0 ? `${n / 60} min` : `${n} s`)

/** The value typed in a choice row's own-value field, or why it is not one. */
export function checkCustom(
  row: SettingsRow & { control: 'choice' },
  text: string,
): { value: string } | { problem: string } {
  const custom = row.custom
  if (custom === undefined) return { problem: `${row.label} takes one of its choices` }
  if ('read' in custom) {
    const value = custom.read(text)
    return value === null ? { problem: `${row.label}: ${custom.takes}` } : { value }
  }
  const [min, max] = custom.range
  const n = custom.parse(text)
  if (n === null || n < min || n > max)
    return { problem: `${row.label}: use ${custom.show(min)} to ${custom.show(max)}` }
  return { value: String(n) }
}

const TRACKER_KINDS: readonly Choice[] = [
  ['local', 'Local Markdown'],
  ['github', 'GitHub Issues'],
  ['gitlab', 'GitLab Issues'],
  ['other', 'Something else'],
]

const kindOf = (f: SettingsFacts) => f.setup.tracker.kind

export function trackerOfKind(kind: TrackerKind, old: TrackerSetup): TrackerSetup {
  const prs = 'prsAsRequests' in old && old.prsAsRequests
  switch (kind) {
    case 'local':
      return { kind }
    case 'github':
    case 'gitlab':
      return { kind, prsAsRequests: prs }
    case 'other':
      return { kind, description: old.kind === 'other' ? old.description : '' }
    default: {
      const _exhaustive: never = kind
      return _exhaustive
    }
  }
}

const isKind = (value: string): value is TrackerKind => TRACKER_KINDS.some(([k]) => k === value)

const ROLES: readonly [TriageRole, string][] = [
  ['needs-triage', 'Needs triage'],
  ['needs-info', 'Needs info'],
  ['ready-for-agent', 'Ready for agent'],
  ['ready-for-human', 'Ready for human'],
  ['wontfix', 'Won’t fix'],
]

const hasTriage = (f: SettingsFacts) => f.setup.triage !== null

const labelRows = ROLES.map(([role, title]): SettingsRow => ({
  id: `label-${role}`,
  label: title,
  file: 'triage',
  visible: hasTriage,
  control: 'text',
  read: f => f.setup.triage?.[role] ?? DEFAULT_LABELS[role],
  write: text => ({
    setup: s => ({ ...s, triage: { ...(s.triage ?? DEFAULT_LABELS), [role]: text.trim() } }),
  }),
}))

const prsRow = (kind: 'github' | 'gitlab'): SettingsRow => ({
  id: `prs-${kind}`,
  label: kind === 'github' ? 'Pull requests as requests' : 'Merge requests as requests',
  hint: 'Triage reads outside PRs the way it reads issues.',
  file: 'tracker',
  visible: f => kindOf(f) === kind,
  control: 'switch',
  read: f => f.setup.tracker.kind === kind && f.setup.tracker.prsAsRequests,
  write: on => ({ setup: s => ({ ...s, tracker: { kind, prsAsRequests: on } }) }),
})

const TRACKER_ROWS: readonly SettingsRow[] = [
  {
    id: 'tracker-kind',
    label: 'Issue tracker',
    hint: 'Written to docs/agents/issue-tracker.md, which Matt’s skills read.',
    file: 'tracker',
    control: 'choice',
    options: () => TRACKER_KINDS,
    read: kindOf,
    write: value => ({
      setup: s => (isKind(value) ? { ...s, tracker: trackerOfKind(value, s.tracker) } : s),
    }),
  },
  line(
    'github-spec-label',
    'Label for specs',
    'Craftory tells a spec by its headings too, so this is only a hint.',
    c => c.tracker.github.specLabel,
    text => ({ tracker: { github: { specLabel: text } } }),
    { visible: f => kindOf(f) === 'github' },
  ),
  line(
    'github-ticket-label',
    'Label for tickets',
    'Blocking edges stay in each ticket body.',
    c => c.tracker.github.ticketLabel,
    text => ({ tracker: { github: { ticketLabel: text } } }),
    { visible: f => kindOf(f) === 'github' },
  ),
  prsRow('github'),
  line(
    'gitlab-instance',
    'Instance',
    'Uses the glab CLI. The Tickets tab links to the project.',
    c => c.tracker.gitlab.instance,
    text => ({ tracker: { gitlab: { instance: text } } }),
    { visible: f => kindOf(f) === 'gitlab' },
  ),
  line(
    'gitlab-project',
    'Project path',
    'Such as group/project. Left empty, the git remote is used.',
    c => c.tracker.gitlab.project,
    text => ({ tracker: { gitlab: { project: text } } }),
    { visible: f => kindOf(f) === 'gitlab', allowEmpty: true },
  ),
  prsRow('gitlab'),
  {
    id: 'other-description',
    label: 'Tell Claude how to create, read and update issues',
    hint: 'Written under the heading of docs/agents/issue-tracker.md. Links in it appear in the Tickets tab.',
    file: 'tracker',
    visible: f => kindOf(f) === 'other',
    control: 'text',
    rows: 4,
    placeholder: 'We use Linear, team ENG. Create issues with the Linear connector…',
    read: f =>
      f.setup.tracker.kind === 'other' ? (otherNote(f.setup.tracker.description) ?? '') : '',
    write: text => ({
      setup: s => ({ ...s, tracker: { kind: 'other', description: text.trim() } }),
    }),
  },
  ...labelRows,
]

const DOCS_ROWS: readonly SettingsRow[] = [
  {
    id: 'docs-glossary',
    label: 'Glossary file',
    hint: 'Written to docs/agents/domain.md. An existing file is not moved.',
    file: 'domain',
    control: 'text',
    check: pathCheck,
    read: f => f.setup.docs.glossary,
    write: text => ({ setup: s => ({ ...s, docs: { ...s.docs, glossary: text.trim() } }) }),
  },
  {
    id: 'docs-adr',
    label: 'ADR folder',
    hint: 'Written to docs/agents/domain.md.',
    file: 'domain',
    control: 'text',
    check: pathCheck,
    read: f => f.setup.docs.adr,
    write: text => ({ setup: s => ({ ...s, docs: { ...s.docs, adr: withSlash(text.trim()) } }) }),
  },
  line(
    'docs-research',
    'Research notes',
    'Where the research skill saves its notes.',
    c => c.docs.research,
    text => ({ docs: { research: withSlash(text) } }),
    { check: pathCheck },
  ),
  {
    id: 'docs-steering',
    label: 'Agent steering file',
    hint: 'Holds the ## Agent skills block. The other file is left as it is.',
    file: 'steering',
    control: 'choice',
    options: () => [
      ['CLAUDE.md', 'CLAUDE.md'],
      ['AGENTS.md', 'AGENTS.md'],
    ],
    read: f => f.setup.steering,
    write: value => ({
      setup: s => ({
        ...s,
        steering: value === 'AGENTS.md' ? 'AGENTS.md' : 'CLAUDE.md',
      }),
    }),
  },
]

const ENTER_AT: readonly (readonly [EnterAt, string])[] = [
  ['align', 'Enter at Align'],
  ['bugs-build-else-align', 'Bugs enter at Build, the rest at Align'],
  ['tickets', 'Enter at Tickets'],
]

const ENTRY_ROWS: readonly SettingsRow[] = [
  toggle(
    'triage-enabled',
    'Triage intake (/triage)',
    'Bug reports, requests and outside PRs land in the Inbox, not in a phase.',
    c => c.entry.triage.enabled,
    on => ({ entry: { triage: { enabled: on } } }),
  ),
  {
    id: 'triage-enter-at',
    label: 'Ready-for-agent items enter at',
    file: 'config',
    control: 'choice',
    options: () => ENTER_AT,
    read: f => f.config.entry.triage.enterAt,
    write: value => ({
      config: {
        entry: { triage: { enterAt: ENTER_AT.find(([v]) => v === value)?.[0] ?? 'align' } },
      },
    }),
  },
  {
    id: 'wayfinder-suggest',
    label: 'Suggest wayfinder',
    file: 'config',
    control: 'choice',
    options: () => [
      ['long-grill', 'When a grill runs long'],
      ['off', 'Never'],
    ],
    read: f => f.config.entry.wayfinder.suggest,
    write: value => ({
      config: { entry: { wayfinder: { suggest: value === 'off' ? 'off' : 'long-grill' } } },
    }),
  },
]

const commandHint = (phase: PhaseId) => {
  const spec = PHASES[phase]
  return spec.commands.length > 0
    ? `${spec.pipelineDesc} Command: ${spec.commands.map(c => `/${c}`).join(' or ')}.`
    : `${spec.pipelineDesc} ${'startedBy' in spec ? spec.startedBy : ''}`.trim()
}

const phasePatch = (phase: PhaseId, change: Partial<PhaseConfig>): ConfigPatch => {
  const phases: NonNullable<ConfigPatch['phases']> = {}
  phases[phase] = change
  return { phases }
}

/** The model aliases, `session` shown as `sessionLabel`, plus a model id of the person's own. */
const modelChoices = (own: ModelId, sessionLabel: string): Choice[] =>
  [...MODEL_ALIASES, ...(isAlias(own) ? [] : [own])].map((m): Choice => [
    m,
    m === SESSION ? sessionLabel : m,
  ])

const modelField = (example: string): CustomText => ({
  placeholder: `Other, such as ${example}`,
  read: text => (isModelId(text.trim()) ? text.trim() : null),
  takes: 'type an alias or a full model id',
})

const phaseRows = (phase: PhaseId): SettingsRow[] => {
  const spec = PHASES[phase]
  const rows: SettingsRow[] = [
    toggle(
      `phase-${phase}-enabled`,
      `${spec.n}. ${spec.label}`,
      commandHint(phase),
      c => c.phases[phase].enabled,
      on => phasePatch(phase, { enabled: on }),
    ),
  ]
  if (spec.commands.length > 1) {
    rows.push({
      id: `phase-${phase}-command`,
      label: `${spec.label} command`,
      file: 'config',
      control: 'choice',
      options: () => spec.commands.map((c): Choice => [c, `/${c}`]),
      read: f => f.config.phases[phase].command ?? spec.commands[0] ?? '',
      write: value => ({
        config: phasePatch(phase, { command: spec.commands.find(c => c === value) }),
      }),
    })
  }
  rows.push(
    toggle(
      `phase-${phase}-gate`,
      `Gate after ${spec.label}`,
      'Asks you to confirm before the next phase runs while this one is not done.',
      c => c.phases[phase].gate,
      on => phasePatch(phase, { gate: on }),
    ),
    {
      id: `phase-${phase}-model`,
      label: `${spec.label} model`,
      hint:
        phase === 'build'
          ? 'What every implementer spawns on, unless Claude names a model. Session leaves it to the session.'
          : `What subagents started during ${spec.label} spawn on, unless Claude names a model. Session leaves it to the session.`,
      file: 'config',
      control: 'choice',
      options: f => modelChoices(f.config.phases[phase].model, 'Session'),
      custom: modelField('claude-sonnet-4-5'),
      read: f => f.config.phases[phase].model,
      write: value => ({ config: phasePatch(phase, { model: value }) }),
    },
    {
      id: `phase-${phase}-effort`,
      label: `${spec.label} effort`,
      hint: `How hard ${phase === 'build' ? 'every implementer thinks' : `subagents started during ${spec.label} think`}, on each step. Session leaves it to the session.`,
      file: 'config',
      control: 'choice',
      options: () => EFFORTS.map((e): Choice => [e, e === SESSION ? 'Session' : e]),
      read: f => f.config.phases[phase].effort,
      write: value => ({
        config: phasePatch(phase, { effort: EFFORTS.find(e => e === value) ?? SESSION }),
      }),
    },
  )
  return rows
}

const showUsd = (n: number) => (n === 0 ? 'Off' : budgetText(n))

/** A percent as typed, with or without `%`: `85`, `85%`. */
const parsePercent = (text: string) => withUnit({ '': 1 })(text.trim().replace(/\s*%$/, ''))

const budgetHint = (what: string) => (f: SettingsFacts) =>
  [
    `${what} Near budget at ${f.config.budgets.warnAtPercent}%, Over budget at 100%.`,
    ...(f.hasCost ? [] : [NO_COST_LEDGER_NOTE]),
  ].join(' ')

const budgetRow = (args: {
  id: string
  label: string
  what: string
  steps: readonly number[]
  path: string
  read: (c: CraftoryConfig) => number
  patch: (usd: number) => ConfigPatch
}): SettingsRow => ({
  id: args.id,
  label: args.label,
  hint: budgetHint(args.what),
  file: 'config',
  control: 'choice',
  options: f => numbers(args.steps, showUsd, args.read(f.config)),
  custom: {
    placeholder: 'Other, such as $15',
    parse: parseBudget,
    range: rangeOf(args.path),
    show: showUsd,
  },
  read: f => String(args.read(f.config)),
  write: value => ({ config: args.patch(Number(value)) }),
})

const FEATURE_BUDGET_ROW = budgetRow({
  id: 'budget-feature',
  label: 'Feature budget',
  what: 'Every Feature’s budget, in dollars, unless its own is set.',
  steps: [0, 5, 10, 20, 50],
  path: 'budgets.featureUsd',
  read: c => c.budgets.featureUsd,
  patch: usd => ({ budgets: { featureUsd: usd } }),
})

const phaseBudgetRow = (phase: PhaseId): SettingsRow =>
  budgetRow({
    id: `phase-${phase}-budget`,
    label: `${PHASES[phase].label} budget`,
    what: `What ${PHASES[phase].label} may cost each Feature, in dollars.`,
    steps: [0, 1, 5, 10, 25],
    path: `budgets.phaseUsd.${phase}`,
    read: c => c.budgets.phaseUsd[phase],
    patch: usd => {
      const phaseUsd: Partial<Record<PhaseId, number>> = {}
      phaseUsd[phase] = usd
      return { budgets: { phaseUsd } }
    },
  })

const WARN_AT_ROW: SettingsRow = {
  id: 'budget-warn-at',
  label: 'Near budget at',
  hint: 'How much of a budget is spent before its figures turn amber and say Near budget. Over budget is always 100%.',
  file: 'config',
  control: 'choice',
  options: f => numbers([70, 80, 90], n => `${n}%`, f.config.budgets.warnAtPercent),
  custom: {
    placeholder: 'Other, such as 75%',
    parse: parsePercent,
    range: rangeOf('budgets.warnAtPercent'),
    show: n => `${n}%`,
  },
  read: f => String(f.config.budgets.warnAtPercent),
  write: value => ({ config: { budgets: { warnAtPercent: Number(value) } } }),
}

const ESCALATE_ROW: SettingsRow = {
  id: 'routing-escalate-to',
  label: 'Retry stuck tickets on',
  hint: 'A Failed or Over budget ticket offers Retry on this model, in its kept worktree. Session hides the button.',
  file: 'config',
  control: 'choice',
  options: f => modelChoices(f.config.routing.escalateTo, 'Off'),
  custom: modelField('claude-opus-4-5'),
  read: f => f.config.routing.escalateTo,
  write: value => ({ config: { routing: { escalateTo: value } } }),
}

const PIPELINE_ROWS = [
  FEATURE_BUDGET_ROW,
  WARN_AT_ROW,
  ...PHASE_ORDER.flatMap(p => [...phaseRows(p), phaseBudgetRow(p)]),
  ESCALATE_ROW,
]

export const HELPERS = PHASE_ORDER.flatMap(p =>
  PHASES[p].helpers.length > 0 ? [{ phase: PHASES[p].label, skills: PHASES[p].helpers }] : [],
)

const wt = (c: CraftoryConfig) => c.worktrees

const rl = (c: CraftoryConfig) => c.rateLimits

const WORKTREE_ROWS: readonly SettingsRow[] = [
  line(
    'wt-folder',
    'Worktree folder',
    'Added to .gitignore when you save the setup.',
    c => wt(c).folder,
    text => ({ worktrees: { folder: withSlash(text) } }),
    { check: pathCheck },
  ),
  line(
    'wt-integration-branch',
    'Integration branch',
    'One per spec; tickets merge into it. {spec-slug} is the spec title.',
    c => wt(c).integrationBranch,
    text => ({ worktrees: { integrationBranch: text } }),
  ),
  line(
    'wt-ticket-branch',
    'Ticket branch',
    'Example: craftory/44-ledger-tax. {ticket} and {slug} are filled in.',
    c => wt(c).ticketBranch,
    text => ({ worktrees: { ticketBranch: text } }),
  ),
  {
    id: 'wt-max-parallel',
    label: 'Parallel worktrees, at most',
    hint: 'More tickets wait in the queue.',
    file: 'config',
    control: 'choice',
    options: f =>
      numbers(
        [1, 2, 3, 4, 6, 8, 10],
        n => (n === 1 ? '1 (one at a time)' : String(n)),
        wt(f.config).maxParallel,
      ),
    custom: {
      placeholder: 'Other, such as 12',
      parse: withUnit({ '': 1 }),
      range: rangeOf('worktrees.maxParallel'),
      show: String,
    },
    read: f => String(wt(f.config).maxParallel),
    write: value => ({ config: { worktrees: { maxParallel: Number(value) } } }),
  },
  {
    id: 'rl-throttle-at',
    label: 'Throttle at',
    hint: 'When any rate-limit window is this full, Build starts fewer agents at once. Off never throttles.',
    file: 'config',
    control: 'choice',
    options: f =>
      numbers(
        [70, 80, 90, THROTTLE_OFF],
        n => (n === THROTTLE_OFF ? 'Off' : `${n}%`),
        rl(f.config).throttleAt,
      ),
    custom: {
      placeholder: 'Other, such as 85%',
      parse: parsePercent,
      range: rangeOf('rateLimits.throttleAt'),
      show: n => `${n}%`,
    },
    read: f => String(rl(f.config).throttleAt),
    write: value => ({ config: { rateLimits: { throttleAt: Number(value) } } }),
  },
  {
    id: 'rl-throttled-parallel',
    label: 'While throttled',
    hint: 'Implementers at once while a window is that full; never more than the parallel limit.',
    file: 'config',
    control: 'choice',
    options: f =>
      numbers(
        [1, 2, 3],
        n => (n === 1 ? '1 (one at a time)' : String(n)),
        rl(f.config).throttledParallel,
      ),
    custom: {
      placeholder: 'Other, such as 4',
      parse: withUnit({ '': 1 }),
      range: rangeOf('rateLimits.throttledParallel'),
      show: String,
    },
    read: f => String(rl(f.config).throttledParallel),
    write: value => ({ config: { rateLimits: { throttledParallel: Number(value) } } }),
  },
  {
    id: 'wt-token-budget',
    label: 'Token budget per agent',
    hint: 'Amber at 80%. At 100% the agent stops and reports; its worktree is kept.',
    file: 'config',
    control: 'choice',
    options: f =>
      numbers(
        [40_000, 80_000, 120_000, 200_000, 300_000, 500_000],
        budgetK,
        wt(f.config).tokenBudget,
      ),
    custom: {
      placeholder: 'Other, such as 250k',
      parse: withUnit({ '': 1, k: 1000, m: 1_000_000 }, false),
      range: rangeOf('worktrees.tokenBudget'),
      show: budgetK,
    },
    read: f => String(wt(f.config).tokenBudget),
    write: value => ({ config: { worktrees: { tokenBudget: Number(value) } } }),
  },
  line(
    'wt-setup',
    'Setup command',
    'Runs in each new worktree. Leave empty to run nothing.',
    c => wt(c).setup,
    text => ({ worktrees: { setup: text } }),
    { allowEmpty: true },
  ),
  {
    id: 'wt-copy',
    label: 'Copy untracked files',
    hint: 'Comma-separated, from your checkout.',
    file: 'config',
    control: 'text',
    allowEmpty: true,
    read: f => wt(f.config).copy.join(', '),
    write: text => ({ config: { worktrees: { copy: listOf(text) } } }),
  },
  line(
    'wt-test',
    'Test command',
    'Runs in a ticket’s worktree after its implementer’s turn; a failure marks the ticket Failed. Leave empty to run nothing.',
    c => wt(c).test,
    text => ({ worktrees: { test: text } }),
    { allowEmpty: true },
  ),
  {
    id: 'wt-test-timeout',
    label: 'Test timeout',
    hint: 'A run still going then is stopped and the ticket is Failed, timed out.',
    file: 'config',
    control: 'choice',
    options: f => numbers([30, 60, 120, 300, 600], showSeconds, wt(f.config).testTimeoutSec),
    custom: {
      placeholder: 'Other, such as 90 s or 4 min',
      parse: withUnit({ '': 1, s: 1, sec: 1, m: 60, min: 60 }, false),
      range: rangeOf('worktrees.testTimeoutSec'),
      show: showSeconds,
    },
    read: f => String(wt(f.config).testTimeoutSec),
    write: value => ({ config: { worktrees: { testTimeoutSec: Number(value) } } }),
  },
  toggle(
    'wt-remove-after-merge',
    'Remove a worktree after its ticket merges',
    'Its branch is kept until the PR merges.',
    c => wt(c).removeAfterMerge,
    on => ({ worktrees: { removeAfterMerge: on } }),
  ),
  toggle(
    'wt-rebase-on-move',
    'Tell running agents when the integration branch moves',
    'Each running agent is asked to merge the new tip; a conflict pauses it and asks you.',
    c => wt(c).rebaseOnMove,
    on => ({ worktrees: { rebaseOnMove: on } }),
  ),
  toggle(
    'wt-keep-failed',
    'Keep worktrees of failed tickets',
    'So you or diagnosing-bugs can inspect the exact state.',
    c => wt(c).keepFailed,
    on => ({ worktrees: { keepFailed: on } }),
  ),
  toggle(
    'wt-prune-stale',
    'Prune stale worktrees',
    'Removes worktrees with no commits for 5 days when the session starts, prototype spikes included.',
    c => wt(c).pruneStale,
    on => ({ worktrees: { pruneStale: on } }),
  ),
]

const au = (c: CraftoryConfig) => c.automation

const AUTOMATION_ROWS: readonly SettingsRow[] = [
  toggle(
    'auto-suggest-next',
    'Suggest the next phase',
    'When a phase finishes, the rail highlights the next one with its command ready to run.',
    c => au(c).suggestNext,
    on => ({ automation: { suggestNext: on } }),
  ),
  toggle(
    'auto-live-agents',
    'Live agents in phase details',
    'For Build: each agent’s ticket, TDD step, token use against its budget, and status.',
    c => au(c).liveAgents,
    on => ({ automation: { liveAgents: on } }),
  ),
  toggle(
    'auto-underline-terms',
    'Underline glossary terms in replies',
    'Terms link to wait-what; hover a term in the row under the reply for its definition. Not on the terminal.',
    c => au(c).underlineTerms,
    on => ({ automation: { underlineTerms: on } }),
  ),
  toggle(
    'auto-retro-on-pr',
    'Offer a retro when the PR merges',
    'A band notice offers Run retro once the Feature’s PR merges. Otherwise retro waits until you run /retro.',
    c => au(c).retroOnPr,
    on => ({ automation: { retroOnPr: on } }),
  ),
  toggle(
    'auto-archive-on-ship',
    'Archive a feature once it ships',
    'Hides a Feature from the switcher and the rail when its Ship is done, and its retro too when one was offered. It comes back on new work, and you can unarchive it.',
    c => au(c).archiveOnShip,
    on => ({ automation: { archiveOnShip: on } }),
  ),
  toggle(
    'auto-draft-pr-on-build',
    'Ask for a draft PR on Build',
    'Build’s /implement-spec asks for a draft PR into the default branch, which it marks ready at its close-out, so Ship turns done without a press. Only on GitHub or GitLab, with a tracker that doesn’t already close work through PRs.',
    c => au(c).draftPrOnBuild,
    on => ({ automation: { draftPrOnBuild: on } }),
  ),
  toggle(
    'auto-handoff',
    'Write a handoff before the context window runs out',
    'At 80% of the context window, condense the session so a fresh one can pick up the ticket.',
    c => au(c).handoffAt80,
    on => ({ automation: { handoffAt80: on } }),
  ),
  toggle(
    'auto-weekly-architecture',
    'Weekly architecture check',
    'Runs improve-codebase-architecture and files what it finds with the needs-triage label.',
    c => au(c).weeklyArchitecture,
    on => ({ automation: { weeklyArchitecture: on } }),
  ),
  toggle(
    'auto-nudge-unmet-done',
    'Nudge when a phase ends without its evidence',
    'When a turn ends in a running phase whose Done-when is not met, the band says what is missing.',
    c => au(c).nudgeUnmetDone,
    on => ({ automation: { nudgeUnmetDone: on } }),
  ),
  toggle(
    'routing-main-thread',
    'Route the main session by phase',
    'While a phase runs, the main session’s steps run on that phase’s model and effort, and the band says so; between phases they go back to the session’s own. Switching the main model re-reads the context window once, so the first step after each switch costs more.',
    c => c.routing.mainThread,
    on => ({ routing: { mainThread: on } }),
  ),
  toggle(
    'deny-hard-gates',
    'Hard gates',
    'Refuses instead of asking, everywhere: a gated phase typed, called by Claude or pressed in the rail or pane (no Run anyway), edits in your checkout on an integration branch, and gh pr create, glab mr create or aws codecommit create-pull-request until Review is done. Turns on the rules below. Anything Craftory cannot read lets the call through.',
    c => c.deny.hardGates,
    on => ({ deny: { hardGates: on } }),
  ),
  toggle(
    'deny-skip-gate',
    'Deny a gated phase until the one before it is done',
    'Refuses the phase’s skill when Claude calls it or you type its command early, instead of asking. Rail and pane presses still ask. The denial names this switch.',
    c => c.deny.hardGates || c.deny.skipGate,
    on => ({ deny: { skipGate: on } }),
    { locked: f => f.config.deny.hardGates },
  ),
  toggle(
    'deny-edit-on-integration',
    'Deny edits in your checkout on an integration branch',
    'Refuses Edit and Write in the main checkout while it is on the worktrees.integrationBranch branch, so work stays in worktrees.',
    c => c.deny.hardGates || c.deny.editOnIntegrationBranch,
    on => ({ deny: { editOnIntegrationBranch: on } }),
    { locked: f => f.config.deny.hardGates },
  ),
  toggle(
    'deny-over-budget',
    'Deny phase skills and agents over budget',
    'Refuses a phase’s skill, typed, called by Claude or pressed, once that phase or the Feature is over budget, and new Build agents once Build or the Feature is. Work already running goes on. Without a cost ledger or a budget, nothing is refused. The denial names this switch.',
    c => c.deny.hardGates || c.deny.overBudget,
    on => ({ deny: { overBudget: on } }),
    { locked: f => f.config.deny.hardGates },
  ),
]

const pref = (patch: PrefOverrides): SettingsChange => ({ prefs: patch })

const PERSONAL_ROWS: readonly SettingsRow[] = [
  {
    id: 'pref-rail',
    label: 'Show the SDLC phase rail above the prompt bar',
    hint: 'Off: phases still run from slash commands and show in the side panel.',
    file: 'prefs',
    header: true,
    control: 'switch',
    read: f => f.prefs.rail,
    write: on => pref({ rail: on }),
  },
  {
    id: 'pref-rail-layout',
    label: 'Rail layout',
    file: 'prefs',
    control: 'choice',
    options: () => [
      ['row', 'Full rail'],
      ['summary', 'Summary chip'],
    ],
    read: f => f.prefs.railLayout,
    write: value => pref({ railLayout: value === 'summary' ? 'summary' : 'row' }),
  },
  {
    id: 'pref-theme',
    label: 'Theme',
    file: 'prefs',
    terminalOnly: true,
    control: 'choice',
    options: () => [
      ['auto', 'Auto'],
      ['light', 'Light'],
      ['dark', 'Dark'],
    ],
    read: f => f.prefs.theme,
    write: value => pref({ theme: value === 'light' || value === 'dark' ? value : 'auto' }),
  },
  {
    id: 'pref-ascii',
    label: 'ASCII glyphs',
    hint: 'Draw the rail with plain characters if your terminal shows boxes.',
    file: 'prefs',
    control: 'switch',
    read: f => f.prefs.ascii,
    write: on => pref({ ascii: on }),
  },
  {
    id: 'pref-ask-context',
    label: 'Ask what to add before a button runs a command',
    hint: 'Off: the command runs right away with what Craftory already passes it.',
    file: 'prefs',
    control: 'switch',
    read: f => f.prefs.askContext,
    write: on => pref({ askContext: on }),
  },
]

export const SECTIONS: readonly SectionDef[] = [
  {
    id: 'entry',
    title: 'Entry points',
    blurb: () => 'Ways into the flow that sit outside the 7 phases.',
    rows: ENTRY_ROWS,
  },
  {
    id: 'tracker',
    title: 'Issue tracker',
    blurb: () => 'Where specs and tickets live, and the label for each triage role.',
    rows: TRACKER_ROWS,
  },
  {
    id: 'docs',
    title: 'Docs layout',
    blurb: () => 'Where the glossary, ADRs and research notes are kept.',
    rows: DOCS_ROWS,
  },
  {
    id: 'glossary',
    title: 'Glossary',
    blurb: f =>
      `Terms in ${f.setup.docs.glossary}; grill-with-docs and domain-modeling add to it as you talk.`,
    rows: [],
    custom: 'glossary',
  },
  {
    id: 'pipeline',
    title: 'Pipeline',
    blurb: f => {
      const on = PHASE_ORDER.filter(p => f.config.phases[p].enabled).length
      return `${on} of ${PHASE_ORDER.length} phases on · a gate asks you to confirm before the next phase runs while this one is not done.`
    },
    rows: PIPELINE_ROWS,
  },
  {
    id: 'worktrees',
    title: 'Worktrees',
    blurb: () =>
      'Build agents each get their own git worktree, so parallel tickets never touch your checkout.',
    rows: WORKTREE_ROWS,
  },
  {
    id: 'automation',
    title: 'Automation',
    blurb: () => 'What Craftory does on its own.',
    rows: AUTOMATION_ROWS,
  },
  {
    id: 'personal',
    title: 'Personal',
    blurb: () => 'Yours alone: saved on this machine, never in the repo.',
    rows: PERSONAL_ROWS,
  },
]

export const ALL_ROWS: readonly SettingsRow[] = SECTIONS.flatMap(s => s.rows)

export const rowOf = (id: string): SettingsRow | undefined => ALL_ROWS.find(r => r.id === id)

export function pathOf(file: SettingsFile, setup: AgentSetup): string {
  switch (file) {
    case 'config':
      return CONFIG_FILE
    case 'tracker':
      return AGENT_DOCS.tracker
    case 'triage':
      return AGENT_DOCS.triage
    case 'domain':
      return AGENT_DOCS.domain
    case 'steering':
      return setup.steering
    case 'prefs':
      return '$.store'
    default: {
      const _exhaustive: never = file
      return _exhaustive
    }
  }
}

export const visibleRows = (
  section: SectionDef,
  facts: SettingsFacts,
  isTerminal: boolean,
): SettingsRow[] =>
  section.rows.filter(r => r.visible?.(facts) !== false && (isTerminal || r.terminalOnly !== true))

export function checkText(row: SettingsRow & { control: 'text' }, text: string): string | null {
  if (text.trim() === '' && row.allowEmpty !== true) return `${row.label} needs a value`
  return row.check?.(text.trim()) ?? null
}
