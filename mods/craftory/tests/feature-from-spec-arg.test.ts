import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { featureJson, featureWorld, MATT, startSession, ticketFile } from './harness'

const IMPLEMENT = `${MATT}:implement-spec`

/** `csv` is finished: its spec and every ticket are done, and it is the Feature remembered. */
const doneCsv = {
  '.craftory/features/csv.json': featureJson({
    marks: {
      align: { ranAt: '2026-10-20T10:00:00Z' },
      spec: { ranAt: '2026-10-20T10:00:00Z' },
      tickets: { ranAt: '2026-10-20T10:00:00Z' },
      build: { ranAt: '2026-10-21T10:00:00Z' },
    },
  }),
  '.scratch/csv/spec.md': '# Export invoices as CSV\n\nStatus: done\n',
  '.scratch/csv/issues/01-button.md': '# 01: Export button\n\nStatus: done\n',
  '.scratch/csv/issues/02-ledger.md': '# 02: Ledger tax\n\nStatus: done\n',
  '.scratch/csv/issues/03-filter.md': '# 03: Date filter\n\nStatus: done\n',
}

/** A new spec, `scan`, specced and ticketed while `csv` stayed the remembered Feature. */
const newScan = {
  '.scratch/scan/spec.md':
    '# Scan to stack\n\nStatus: ready-for-agent\n\n## Problem Statement\nx\n',
  '.scratch/scan/issues/01-scan.md': ticketFile(1, 'Scan a repo'),
}

const onMain = (argv: readonly string[]) =>
  argv[0] === 'git' && argv[1] === 'branch' && argv[2] === '--show-current'
    ? { exitCode: 0, stdout: 'main\n' }
    : undefined

const integrationLine = async ($: Engine, args: string) =>
  (
    (await $.prompt.submit({
      text: `/${IMPLEMENT} ${args}`,
      command: { name: IMPLEMENT, args },
    } as never)) as { context?: string[] }
  ).context?.find(line => line.includes('integration branch'))

test('implement-spec on a new spec names that spec’s branch, not the remembered Feature’s', async ($, on) => {
  featureWorld(on, {
    files: { ...doneCsv, ...newScan },
    store: { lastActive: { root: '/repo', key: 'spec:csv' } },
    shell: onMain,
  })
  await startSession($)
  const line = await integrationLine($, '.scratch/scan/spec.md')
  expect(line).toContain('`feat/scan-to-stack`')
  expect(line).not.toContain('feat/csv')
})

const world = (on: Parameters<typeof featureWorld>[0]) =>
  featureWorld(on, {
    files: { ...doneCsv, ...newScan },
    store: { lastActive: { root: '/repo', key: 'spec:csv' } },
    shell: onMain,
  })

test('a spec named by its ref, or a ticket of it, names that spec’s branch too', async ($, on) => {
  world(on)
  await startSession($)
  expect(await integrationLine($, 'scan')).toContain('`feat/scan-to-stack`')
  expect(await integrationLine($, 'csv')).toContain('`feat/csv`')
  expect(await integrationLine($, '.scratch/scan/issues/01-scan.md')).toContain(
    '`feat/scan-to-stack`',
  )
})

test('the named spec gets a record, entered at Build, and is remembered as the Feature', async ($, on) => {
  const w = world(on)
  await startSession($)
  await integrationLine($, '.scratch/scan/spec.md')
  const saved = JSON.parse(w.files.get('.craftory/features/scan.json') ?? '{}')
  expect(saved).toMatchObject({
    spec: 'scan',
    entry: 'build',
    integrationBranch: 'feat/scan-to-stack',
  })
  expect(w.store.get('lastActive')).toEqual({ root: '/repo', key: 'spec:scan' })
})

test('an active draft keeps a named spec with no record: it may be the draft’s own', async ($, on) => {
  const w = featureWorld(on, {
    files: newScan,
    store: {
      drafts: {
        d1: { title: 'Scan', entry: 'align', startedAt: '2026-10-24T09:00:00Z', marks: {} },
      },
      lastActive: { root: '/repo', key: 'draft:d1' },
    },
    shell: onMain,
  })
  await startSession($)
  await integrationLine($, 'scan')
  expect(w.files.has('.craftory/features/scan.json')).toBe(false)
  expect(w.store.get('lastActive')).toEqual({ root: '/repo', key: 'draft:d1' })
})
