import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import {
  allText,
  featureWorld,
  mountBand,
  mountPane,
  startSession,
  turnComplete,
  type WorldOptions,
} from './harness'

const RETRO = 'The pull request merged · run a retro while it is fresh'

const CODECOMMIT = 'codecommit::eu-west-1://app'
const PR_URL =
  'https://eu-west-1.console.aws.amazon.com/codesuite/codecommit/repositories/app/pull-requests/6/details?region=eu-west-1'

type Pr = { status: 'OPEN' | 'CLOSED'; isMerged?: boolean } | null

const flag = (argv: readonly string[], name: string) => argv[argv.indexOf(name) + 1]

/** CodeCommit as `aws codecommit` answers it: one other open PR, and maybe PR 6 from `feat/csv`. */
const awsFor =
  (pr: { current: Pr }): WorldOptions['aws'] =>
  argv => {
    const other = { id: '7', status: 'OPEN', source: 'feat/other' }
    const prs = [
      other,
      ...(pr.current === null ? [] : [{ id: '6', source: 'feat/csv', ...pr.current }]),
    ]
    switch (argv[2]) {
      case 'get-repository':
        return {
          exitCode: 0,
          stdout: JSON.stringify({ repositoryMetadata: { defaultBranch: 'develop' } }),
        }
      case 'list-pull-requests': {
        const ids = prs.filter(p => p.status === flag(argv, '--pull-request-status')).map(p => p.id)
        return { exitCode: 0, stdout: JSON.stringify({ pullRequestIds: ids }) }
      }
      case 'get-pull-request': {
        const found = prs.find(p => p.id === flag(argv, '--pull-request-id'))
        if (found === undefined) return { exitCode: 255, stdout: '' }
        return {
          exitCode: 0,
          stdout: JSON.stringify({
            pullRequest: {
              pullRequestId: found.id,
              pullRequestStatus: found.status,
              pullRequestTargets: [
                {
                  sourceReference: `refs/heads/${found.source}`,
                  destinationReference: 'refs/heads/develop',
                  mergeMetadata: { isMerged: 'isMerged' in found && found.isMerged === true },
                },
              ],
            },
          }),
        }
      }
      default:
        return { exitCode: 252, stdout: '' }
    }
  }

/** A Local-tracker Feature on `feat/csv`, its repo on CodeCommit, Ship gating Retro. */
const local = (
  on: Parameters<typeof featureWorld>[0],
  pr: Pr,
  options: { config?: Record<string, unknown>; aws?: boolean } = {},
) => {
  const state = { current: pr }
  const w = featureWorld(on, {
    remote: CODECOMMIT,
    files: {
      '.craftory/config.json': JSON.stringify({
        phases: { ship: { gate: true } },
        ...options.config,
      }),
    },
    ...(options.aws !== false && { aws: awsFor(state) }),
  })
  return { w, state }
}

const flowTab = async ($: Engine) => {
  const pane = await mountPane($)
  const text = await allText(pane)
  await pane.unmount()
  return text
}

/** The Flow tab's Ship row, and its Retro row, which Ship gates. */
const rows = async ($: Engine) => {
  const text = await flowTab($)
  const ship = text.indexOf(' Ship ')
  const retro = text.indexOf(' Retro ', ship)
  return { text, ship: text.slice(ship, retro), retro: text.slice(retro) }
}

test('Local tracker on CodeCommit: no PR yet stays on Mark done', async ($, on) => {
  local(on, null)
  await startSession($)
  const { ship, retro } = await rows($)
  expect(ship).toContain('Mark done')
  expect(retro).toContain('Gated · no pull request yet')
})

test('Local tracker on CodeCommit: an open PR makes Ship done, as there are no drafts', async ($, on) => {
  local(on, { status: 'OPEN' })
  await startSession($)
  const { ship } = await rows($)
  expect(ship).toContain(PR_URL)
  expect(ship).not.toContain('Mark done')
})

test('Local tracker on CodeCommit: a merged PR makes Ship done', async ($, on) => {
  local(on, { status: 'CLOSED', isMerged: true })
  await startSession($)
  const { ship } = await rows($)
  expect(ship).toContain(PR_URL)
  expect(ship).not.toContain('Mark done')
})

test('Local tracker on CodeCommit: a closed, unmerged PR keeps Ship not done, and says so', async ($, on) => {
  local(on, { status: 'CLOSED', isMerged: false })
  await startSession($)
  const { ship, retro } = await rows($)
  expect(ship).toContain('Mark done')
  expect(retro).toContain('Gated · the pull request was closed')
})

test('a missing aws leaves Ship on Mark done, with no error shown', async ($, on) => {
  local(on, { status: 'OPEN' }, { aws: false })
  await startSession($)
  const { text, ship, retro } = await rows($)
  expect(ship).toContain('Mark done')
  expect(retro).toContain('Gated · no pull request yet')
  expect(text).not.toMatch(/aws|not found|failed/i)
})

test('a CodeCommit PR merged in the session offers the retro', async ($, on) => {
  const { state } = local(on, { status: 'OPEN' }, { config: { automation: { retroOnPr: true } } })
  await startSession($)
  const band = async () => allText(await mountBand($, 'terminal', 200))
  expect(await band()).not.toContain(RETRO)
  state.current = { status: 'CLOSED', isMerged: true }
  await $.tool.call({
    tool: 'Bash',
    command:
      'aws codecommit merge-pull-request-by-squash --pull-request-id 6 --repository-name app',
  } as never)
  await turnComplete($)
  expect(await band()).toContain(RETRO)
})

test('`aws codecommit create-pull-request` re-reads the PR before the turn ends', async ($, on) => {
  const { w, state } = local(on, null)
  await startSession($)
  expect((await rows($)).ship).not.toContain(PR_URL)
  state.current = { status: 'OPEN' }
  await $.tool.call({
    tool: 'Bash',
    command:
      'aws codecommit create-pull-request --title CSV --targets repositoryName=app,sourceReference=feat/csv',
  } as never)
  await w.clock.advance(1_500)
  expect((await rows($)).ship).toContain(PR_URL)
})
