import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { doneCsv, featureWorld, MATT, newScan, startSession } from './harness'

const IMPLEMENT = `${MATT}:implement-spec`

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
