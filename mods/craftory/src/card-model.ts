import type { Space } from 'claude-code'
import type { CraftoryConfig, PhaseId, SkillName } from '../types'
import type { Action } from './action'
import { budgetText, type SpendFigure } from './budgets'
import { budgetK, type AgentsView } from './build'
import type { Flow, PhaseView } from './evidence'
import { handoffOf } from './features'
import { PHASE_ORDER, PHASES, type PhaseSpec } from './phases'
import type { WindowView } from './rate-limits'
import { routeOf, routeText } from './routing'
import { usdText } from './spend'
import type { SummaryRow } from './spend-summary'
import { across, type Role, SPACE, PHASE_LOOKS } from './theme'
import { clip } from './ui'

export const TITLE_MAX = 24

export function phaseMeta(view: PhaseView, flow: Flow): string | null {
  const s = view.state
  switch (s.kind) {
    case 'done':
      if (view.phase === 'spec')
        return flow.feature.kind === 'specced' ? flow.feature.record.spec : null
      return view.phase === 'tickets' && flow.tickets.length > 0
        ? String(flow.tickets.length)
        : null
    case 'running':
      return s.progress
    case 'needs-you':
    case 'failed':
      return s.meta
    case 'over-budget':
      return s.unit === 'tokens'
        ? `${s.ticket} · ${budgetK(s.budget)}`
        : `${usdText(s.usd)} / ${budgetText(s.budget)}`
    case 'next':
      return flow.feature.kind === 'specced' &&
        flow.feature.record.entry === view.phase &&
        flow.feature.record.enteredFrom !== null
        ? flow.feature.record.enteredFrom
        : null
    case 'gated':
    case 'skipped':
    case 'todo':
      return null
    default: {
      const _exhaustive: never = s
      return _exhaustive
    }
  }
}

export function focusPhase(flow: Flow): PhaseView {
  const pick = (phase: PhaseId | null) => flow.phases.find(s => s.phase === phase)
  return (
    pick(flow.current) ??
    pick(flow.next) ??
    [...flow.phases].reverse().find(s => s.state.kind === 'done') ??
    flow.phases[0]!
  )
}

/** The summary's three parts: the feature title, the focus phase's name and its count, if any. */
export function summaryParts(flow: Flow): { title: string; phase: string; count: string | null } {
  const view = focusPhase(flow)
  return { title: flow.title, phase: PHASES[view.phase].label, count: phaseMeta(view, flow) }
}

export function chipText(flow: Flow, spend: string | null = null): string {
  const { title, phase, count } = summaryParts(flow)
  return `${clip(title, TITLE_MAX)} · ${phase}${count ? ` ${count}` : ''}${spend ? ` · ${spend}` : ''}`
}

export const GEAR_RESERVE = 3
/** The cells the Archive button takes beside the gear: glyph, label and gap. */
export const ARCHIVE_RESERVE = 2 + 'Archive'.length + 1

const phaseWidth = (view: PhaseView, flow: Flow) => {
  const meta = phaseMeta(view, flow)
  return 2 + PHASES[view.phase].label.length + (meta ? 1 + meta.length : 0)
}

const MIN_TITLE = 8
/** The gear draws one glyph; its gap is counted with the others. */
const GEAR_CELLS = 1
/** Cells a rich chip's padding and border add to its text, and the gear's own hit area. */
const RICH_CHIP = 4
const RICH_GEAR = 2

export type RailFit = {
  /** `row` draws the rail, `chip` the summary in its place. */
  mode: 'row' | 'chip'
  titleMax: number
  /** The map chip draws its compact counts (`2✓ 4?`) so the row fits the terminal. */
  compactMap: boolean
  /** The rows may wrap onto further lines (rich surfaces). */
  wrap: boolean
}

/**
 * How the rail fits the band. Rich surfaces always draw its two rows and wrap them; the terminal
 * draws them when the phases row fits in cells and the head row keeps a title, first with the full
 * map chip, then with the compact one, and otherwise the summary.
 */
export function fitRail(args: {
  flow: Flow
  columns: number
  rich: boolean
  waiting: number
  features: number
  /** The Archive button is drawn, and takes cells from the head row. */
  isArchivable?: boolean
  /** Cells of the map chip, full and compact; null with no map. */
  map: { full: number; compact: number } | null
}): RailFit {
  const { flow, columns, rich, waiting, features, map, isArchivable = false } = args
  const gap = across(SPACE.railGap)
  // The head row, less its title: the Triage button (tray glyph and label), the divider, the gear
  // and the gaps between them. A rich chip also carries its own padding and border.
  const triage = 2 + 'Triage'.length + (waiting > 0 ? 1 + String(waiting).length : 0)
  const head = (mapCells: number | null) =>
    triage +
    1 +
    GEAR_CELLS +
    3 * gap +
    (features > 1 ? 2 : 0) +
    (isArchivable ? ARCHIVE_RESERVE : 0) +
    (mapCells === null ? 0 : mapCells + 1 + 2 * gap) +
    (rich ? RICH_CHIP * (2 + (mapCells === null ? 0 : 1) + (isArchivable ? 1 : 0)) + RICH_GEAR : 0)
  const least = Math.min(MIN_TITLE, flow.title.length)
  const chips = map === null ? [null] : [map.full, map.compact]
  if (rich) {
    // The head row never wraps: the map chip goes compact, then the title clips, to keep one row.
    const fits = chips.map((chip, index) => ({
      chip,
      index,
      titleMax: Math.min(TITLE_MAX, columns - head(chip)),
    }))
    const found = fits.find(f => f.titleMax >= least) ?? fits.at(-1)!
    return {
      mode: 'row',
      titleMax: Math.max(least, found.titleMax),
      compactMap: found.index > 0,
      wrap: true,
    }
  }
  // The phases row: the seven steps, their connectors and the gaps between them.
  const steps =
    flow.phases.reduce((sum, s) => sum + phaseWidth(s, flow), 0) +
    (flow.phases.length - 1) * (1 + gap)
  if (steps <= columns)
    for (const [index, chip] of chips.entries()) {
      const titleMax = Math.min(TITLE_MAX, columns - head(chip))
      if (titleMax >= least) return { mode: 'row', titleMax, compactMap: index > 0, wrap: false }
    }
  return { mode: 'chip', titleMax: 0, compactMap: false, wrap: false }
}

export type CardDensity = 'roomy' | 'compact'

/**
 * A card's spacing. Roomy everywhere, except over a rail that wraps (Desktop), where the card goes
 * compact so it and the rail fit the band together. A card still taller than the band scrolls.
 * The terminal never goes compact: there `xs` is no row, and the card would lose its blank lines.
 */
export const CARD_SPACE = {
  roomy: { padX: 'lg', padY: 'lg', gap: 'md' },
  compact: { padX: 'lg', padY: 'xs', gap: 'xs' },
} as const satisfies Record<CardDensity, { padX: Space; padY: Space; gap: Space }>

/** Compact only over a wrapping rail on a rich surface. */
export const cardDensity = (fit: RailFit, rich: boolean): CardDensity =>
  rich && fit.mode === 'row' && fit.wrap ? 'compact' : 'roomy'

export type CardView = {
  kicker: string
  role: Role
  title: string
  why: string
  commands: string[]
  noCommand: string | null
  helpers: readonly SkillName[]
  artifactLabel: string | null
  artifact: string | null
  gate: string | null
  primary: { label: string; action: Action } | null
  secondary: { id: string; label: string; action: Action }[]
  agents: AgentsView | null
  /** The Feature's latest handoff document, linked from every phase card; null without one. */
  handoff: string | null
  /** What the phase has cost (`$2.14 of $12 · 318k fresh · 61% cache`); null when it spent nothing. */
  spend: SpendFigure | null
  /** The account's rate-limit windows, on the Build card only; empty off a subscription. */
  windows: readonly WindowView[]
  /** Build's forecast (`Build ≈ $9.20 (p90 $14) for 5 tickets`), on the Tickets card only. */
  forecast: string | null
  /** What the phase's subagents run on (`sonnet · medium`); null while both are on session. */
  runsOn: string | null
  /** The Feature's spend summary as label and text rows, on the Retro card only. */
  summary: readonly SummaryRow[]
}

const TRIAGE_WHY =
  'Intake for work that comes from outside the flow: bug reports, requests and outside PRs. Triage labels each one. Ready-for-agent items then enter the flow at Align; a small bug can go straight to Build.'

export function triageCard(waiting: number): CardView {
  return {
    kicker: 'Entry point · outside the 7 phases',
    role: 'hook',
    title: 'Triage inbox',
    why: TRIAGE_WHY,
    commands: ['/triage'],
    noCommand: null,
    helpers: [],
    artifactLabel: 'Waiting',
    artifact: waiting > 0 ? `${waiting} new · labelled needs-triage` : 'Nothing waiting',
    gate: null,
    primary: { label: '/triage', action: { kind: 'run-phase', phase: 'triage' } },
    secondary: [],
    agents: null,
    handoff: null,
    spend: null,
    windows: [],
    forecast: null,
    runsOn: null,
    summary: [],
  }
}

type Secondary = CardView['secondary']

function secondaryOf(view: PhaseView, specRef: string | null, isDone: boolean): Secondary {
  const kind = view.state.kind
  if (view.phase === 'spec' && isDone && specRef !== null)
    return [{ id: 'open-spec', label: `Open ${specRef}`, action: { kind: 'open-tickets' } }]
  if (view.phase === 'tickets' && isDone)
    return [{ id: 'open-tickets', label: 'Open in panel', action: { kind: 'open-tickets' } }]
  const isAgentOver = view.state.kind === 'over-budget' && view.state.unit === 'tokens'
  if (view.phase === 'build' && (kind === 'failed' || isAgentOver))
    return [
      {
        id: 'diagnose',
        label: 'Diagnose',
        action: { kind: 'diagnose', about: 'Build is failing' },
      },
    ]
  if (view.phase === 'ship' && view.artifact !== null)
    return [{ id: 'pr', label: 'Rewrite the body with /pr', action: { kind: 'write-pr' } }]
  return []
}

const markDoneButton = (phase: PhaseId): Secondary => [
  { id: 'mark-done', label: 'Mark done', action: { kind: 'mark-done', phase } },
]

/** The buttons a phase offers, on its card and on its row of the Flow tab. */
export function phaseButtons(view: PhaseView, flow: Flow): Pick<CardView, 'primary' | 'secondary'> {
  const command =
    view.command === null ? null : `/${view.command}${view.args ? ` ${view.args}` : ''}`
  const isDone = view.state.kind === 'done'
  const specRef = flow.feature.kind === 'specced' ? flow.feature.record.spec : null
  const openPr = view.phase === 'ship' ? flow.openPr : undefined
  return {
    primary:
      command !== null
        ? {
            label: isDone ? `Re-run ${command}` : command,
            action: { kind: 'run-phase', phase: view.phase },
          }
        : openPr !== undefined
          ? { label: 'Open the PR', action: { kind: 'open-pr', ...openPr } }
          : null,
    secondary: [
      ...secondaryOf(view, specRef, isDone),
      ...(view.canMarkDone ? markDoneButton(view.phase) : []),
    ],
  }
}

export function phaseCard(
  view: PhaseView,
  flow: Flow,
  config: CraftoryConfig,
  agents: AgentsView | null = null,
  spend: SpendFigure | null = null,
  windows: readonly WindowView[] = [],
  forecast: string | null = null,
  summary: readonly SummaryRow[] = [],
): CardView {
  const spec: PhaseSpec = PHASES[view.phase]
  const look = PHASE_LOOKS[view.state.kind]
  const next = PHASE_ORDER.slice(PHASE_ORDER.indexOf(view.phase) + 1).find(
    p => config.phases[p].enabled,
  )
  const gate =
    view.state.kind === 'gated'
      ? `Gated: ${view.state.blockers.join(', ') || `${PHASES[view.state.by].label} is not done`}. ${
          config.deny.hardGates
            ? 'Hard gates refuses it until then.'
            : 'It still runs after you confirm.'
        }`
      : config.phases[view.phase].gate && next !== undefined
        ? `Gate on: if ${spec.label} is not done when ${PHASES[next].label} starts, Craftory ${config.deny.hardGates ? 'refuses it' : 'asks you to confirm first'}.`
        : null
  return {
    kicker: `Phase ${spec.n} of ${PHASE_ORDER.length} · ${look.label}`,
    role: look.role,
    title: spec.label,
    why: spec.why,
    commands: view.command === null ? [] : [`/${view.command}`],
    noCommand: view.command === null ? `None to type. ${spec.startedBy ?? ''}`.trim() : null,
    helpers: spec.helpers,
    artifactLabel: view.artifact === null ? null : spec.artifactLabel,
    artifact: view.artifact,
    gate,
    ...phaseButtons(view, flow),
    agents: view.phase === 'build' ? agents : null,
    handoff: handoffOf(flow.feature),
    spend,
    windows: view.phase === 'build' ? windows : [],
    forecast: view.phase === 'tickets' ? forecast : null,
    summary: view.phase === 'retro' ? summary : [],
    runsOn: routeText(routeOf(config, view.phase)),
  }
}
