import { expect, test } from 'claude-code/testing'
import type { Flow } from '../src/evidence'
import { flowRows } from '../src/pane-view'
import { PHASE_ORDER, PHASES } from '../src/phases'
import type { Feature } from '../types'

const feature = {
  kind: 'specced',
  key: 'csv',
  record: { spec: '#42', title: 'CSV' },
} as unknown as Feature

const flow = {
  feature,
  title: 'Export invoices as CSV',
  phases: PHASE_ORDER.map(phase => ({
    phase,
    state: { kind: 'todo' },
    command: PHASES[phase].commands[0] ?? null,
    artifact: null,
  })),
  current: null,
  doneCount: 0,
  enabledCount: 7,
} as unknown as Flow

const commandOf = (phase: string) => flowRows(flow).find(r => r.phase === phase)?.command

test('a phase with a command shows it on its Flow row', () => {
  expect(commandOf('spec')).toBe('/to-spec')
  expect(commandOf('retro')).toBe('/retro')
})

test('a phase with no command shows none, not one of its helpers', () => {
  expect(commandOf('ship')).toBe('')
  expect(commandOf('review')).toBe('')
})
