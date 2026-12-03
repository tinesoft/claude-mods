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

const GITLAB = 'git@gitlab.com:acme/app.git'
const MR_URL = 'https://gitlab.com/acme/app/-/merge_requests/7'
const GITLAB_TRACKER = { 'docs/agents/issue-tracker.md': '# Issue tracker: GitLab\n' }

type Mr = { state: string; draft?: boolean } | null

/** What `glab` answers: the integration branch `feat/csv`'s MR, or none; no issues; `develop`. */
const glabFor =
  (mr: { current: Mr }): WorldOptions['glab'] =>
  argv => {
    if (argv[1] === 'mr' && argv[2] === 'view') {
      if (mr.current === null) return { exitCode: 1, stdout: '' }
      return {
        exitCode: 0,
        stdout: JSON.stringify({
          iid: 7,
          web_url: MR_URL,
          source_branch: 'feat/csv',
          target_branch: 'develop',
          draft: mr.current.draft ?? false,
          state: mr.current.state,
        }),
      }
    }
    if (argv[1] === 'repo' && argv[2] === 'view')
      return { exitCode: 0, stdout: JSON.stringify({ default_branch: 'develop' }) }
    return { exitCode: 0, stdout: '[]' }
  }

/** A Feature on `feat/csv` with the given tracker, its repo on GitLab, Ship gating Retro. */
const onGitlab = (
  on: Parameters<typeof featureWorld>[0],
  tracker: 'Local' | 'GitLab',
  mr: Mr,
  options: { remote?: string; config?: Record<string, unknown> } = {},
) => {
  const state = { current: mr }
  const w = featureWorld(on, {
    remote: options.remote ?? GITLAB,
    files: {
      ...(tracker === 'GitLab' && GITLAB_TRACKER),
      '.craftory/config.json': JSON.stringify({
        phases: { ship: { gate: true } },
        ...options.config,
      }),
    },
    glab: glabFor(state),
  })
  return { w, state }
}

/** The Flow tab's Ship row, and its Retro row, which Ship gates. */
const rows = async ($: Engine) => {
  const pane = await mountPane($)
  const text = await allText(pane)
  await pane.unmount()
  const ship = text.indexOf(' Ship ')
  const retro = text.indexOf(' Retro ', ship)
  return { text, ship: text.slice(ship, retro), retro: text.slice(retro) }
}

for (const tracker of ['Local', 'GitLab'] as const) {
  test(`${tracker} tracker on GitLab: an MR that is not a draft makes Ship done`, async ($, on) => {
    onGitlab(on, tracker, { state: 'opened' })
    await startSession($)
    const { ship } = await rows($)
    expect(ship).toContain(MR_URL)
    expect(ship).not.toContain('Mark done')
  })

  test(`${tracker} tracker on GitLab: a merged MR makes Ship done`, async ($, on) => {
    onGitlab(on, tracker, { state: 'merged' })
    await startSession($)
    const { ship } = await rows($)
    expect(ship).toContain(MR_URL)
    expect(ship).not.toContain('Mark done')
  })

  test(`${tracker} tracker on GitLab: a draft MR keeps Ship open, still a draft`, async ($, on) => {
    onGitlab(on, tracker, { state: 'opened', draft: true })
    await startSession($)
    const { ship, retro } = await rows($)
    expect(ship).toContain('Mark done')
    expect(retro).toContain('Gated · the pull request is still a draft')
  })

  for (const state of ['closed', 'locked']) {
    test(`${tracker} tracker on GitLab: a ${state} MR keeps Ship not done`, async ($, on) => {
      onGitlab(on, tracker, { state })
      await startSession($)
      const { ship, retro } = await rows($)
      expect(ship).toContain('Mark done')
      expect(retro).toContain('Gated · the pull request was closed')
    })
  }

  test(`${tracker} tracker on GitLab: no MR yet stays on Mark done`, async ($, on) => {
    onGitlab(on, tracker, null)
    await startSession($)
    const { ship, retro } = await rows($)
    expect(ship).toContain('Mark done')
    expect(retro).toContain('Gated · no pull request yet')
  })
}

test('a self-managed GitLab host is read too', async ($, on) => {
  onGitlab(on, 'Local', { state: 'opened' }, { remote: 'https://gitlab.acme.io/acme/app.git' })
  await startSession($)
  expect((await rows($)).ship).toContain(MR_URL)
})

test('a missing glab leaves Ship on Mark done, with no error shown', async ($, on) => {
  featureWorld(on, {
    remote: GITLAB,
    files: { '.craftory/config.json': JSON.stringify({ phases: { ship: { gate: true } } }) },
  })
  await startSession($)
  const { text, ship, retro } = await rows($)
  expect(ship).toContain('Mark done')
  expect(retro).toContain('Gated · no pull request yet')
  expect(text).not.toMatch(/glab|not found|failed/i)
})

test('an MR merged in the session offers the retro', async ($, on) => {
  const { state } = onGitlab(
    on,
    'Local',
    { state: 'opened' },
    { config: { automation: { retroOnPr: true } } },
  )
  await startSession($)
  const band = async () => allText(await mountBand($, 'terminal', 200))
  expect(await band()).not.toContain(RETRO)
  state.current = { state: 'merged' }
  await $.tool.call({ tool: 'Bash', command: 'glab mr merge 7 --squash' } as never)
  await turnComplete($)
  expect(await band()).toContain(RETRO)
})

test('`glab mr create` re-reads the MR before the turn ends', async ($, on) => {
  const { w, state } = onGitlab(on, 'Local', null)
  await startSession($)
  expect((await rows($)).ship).not.toContain(MR_URL)
  state.current = { state: 'opened' }
  await $.tool.call({ tool: 'Bash', command: 'glab mr create --draft --fill' } as never)
  await w.clock.advance(1_500)
  expect((await rows($)).ship).toContain(MR_URL)
})
