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

const GITHUB = 'git@github.com:acme/app.git'
const PR_URL = 'https://github.com/acme/app/pull/50'

type Pr = { state: string; isDraft?: boolean } | null

/** What `gh pr view` answers for the integration branch `feat/csv`: the PR, or no PR at all. */
const ghFor =
  (pr: { current: Pr }): WorldOptions['gh'] =>
  argv => {
    if (argv[1] === 'pr' && argv[2] === 'view') {
      if (pr.current === null) return { exitCode: 1, stdout: '' }
      return {
        exitCode: 0,
        stdout: JSON.stringify({
          number: 50,
          url: PR_URL,
          headRefName: 'feat/csv',
          baseRefName: 'develop',
          isDraft: pr.current.isDraft ?? false,
          state: pr.current.state,
        }),
      }
    }
    if (argv[1] === 'repo' && argv[2] === 'view')
      return { exitCode: 0, stdout: JSON.stringify({ defaultBranchRef: { name: 'develop' } }) }
    return { exitCode: 0, stdout: '[]' }
  }

/** A Local-tracker Feature on `feat/csv`, its repo on the given remote, Ship gating Retro. */
const local = (
  on: Parameters<typeof featureWorld>[0],
  pr: Pr,
  options: { remote?: string | null; config?: Record<string, unknown> } = {},
) => {
  const state = { current: pr }
  const remote = options.remote === undefined ? GITHUB : options.remote
  const w = featureWorld(on, {
    ...(remote !== null && { remote }),
    files: {
      '.craftory/config.json': JSON.stringify({
        phases: { ship: { gate: true } },
        ...options.config,
      }),
    },
    gh: ghFor(state),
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
const rows = async ($: Engine) => rowsOf(await flowTab($))

const rowsOf = (text: string) => {
  const ship = text.indexOf(' Ship ')
  const retro = text.indexOf(' Retro ', ship)
  return { ship: text.slice(ship, retro), retro: text.slice(retro) }
}

test('Local tracker on GitHub: a PR ready for review makes Ship done', async ($, on) => {
  local(on, { state: 'OPEN' })
  await startSession($)
  const { ship } = await rows($)
  expect(ship).toContain(PR_URL)
  expect(ship).not.toContain('Mark done')
})

test('Local tracker on GitHub: a merged PR makes Ship done', async ($, on) => {
  local(on, { state: 'MERGED' })
  await startSession($)
  const { ship } = await rows($)
  expect(ship).toContain(PR_URL)
  expect(ship).not.toContain('Mark done')
})

test('Local tracker on GitHub: a draft PR keeps Ship open, still a draft', async ($, on) => {
  local(on, { state: 'OPEN', isDraft: true })
  await startSession($)
  const { ship, retro } = await rows($)
  expect(ship).toContain('Mark done')
  expect(retro).toContain('Gated · the pull request is still a draft')
})

test('Local tracker on GitHub: a closed PR keeps Ship not done, and says so', async ($, on) => {
  local(on, { state: 'CLOSED' })
  await startSession($)
  const { ship, retro } = await rows($)
  expect(ship).toContain('Mark done')
  expect(retro).toContain('Gated · the pull request was closed')
})

test('Local tracker on GitHub: no PR yet stays on Mark done', async ($, on) => {
  local(on, null)
  await startSession($)
  const { ship, retro } = await rows($)
  expect(ship).toContain('Mark done')
  expect(retro).toContain('Gated · no pull request yet')
})

for (const [name, remote] of [
  ['an unknown remote', 'git@bitbucket.org:acme/app.git'],
  ['no remote', null],
] as const) {
  test(`Local tracker with ${name}: Ship stays on Mark done, and gh is never asked`, async ($, on) => {
    const { w } = local(on, { state: 'OPEN' }, { remote })
    await startSession($)
    const { ship, retro } = await rows($)
    expect(ship).toContain('Mark done')
    expect(ship).not.toContain(PR_URL)
    expect(retro).toContain('Gated · no pull request yet')
    expect(w.ran.some(argv => argv[0] === 'gh')).toBe(false)
  })
}

test('a missing gh leaves Ship on Mark done, with no error shown', async ($, on) => {
  featureWorld(on, {
    remote: GITHUB,
    files: { '.craftory/config.json': JSON.stringify({ phases: { ship: { gate: true } } }) },
  })
  await startSession($)
  const text = await flowTab($)
  const { ship, retro } = rowsOf(text)
  expect(ship).toContain('Mark done')
  expect(retro).toContain('Gated · no pull request yet')
  expect(text).not.toMatch(/gh|not found|failed/i)
})

test('a PR merged in the session offers the retro on a Local tracker', async ($, on) => {
  const { state } = local(on, { state: 'OPEN' }, { config: { automation: { retroOnPr: true } } })
  await startSession($)
  const band = async () => allText(await mountBand($, 'terminal', 200))
  expect(await band()).not.toContain(RETRO)
  state.current = { state: 'MERGED' }
  await $.tool.call({ tool: 'Bash', command: 'gh pr merge 50 --squash' } as never)
  await turnComplete($)
  expect(await band()).toContain(RETRO)
})

for (const command of ['gh pr create --draft --fill', 'git push -u origin feat/csv']) {
  test(`\`${command}\` re-reads the PR before the turn ends`, async ($, on) => {
    const { w, state } = local(on, null)
    await startSession($)
    expect((await rows($)).ship).not.toContain(PR_URL)
    state.current = { state: 'OPEN' }
    await $.tool.call({ tool: 'Bash', command } as never)
    await w.clock.advance(1_500)
    expect((await rows($)).ship).toContain(PR_URL)
  })
}
