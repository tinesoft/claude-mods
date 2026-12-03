import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import {
  allText,
  featureWorld,
  mountBand,
  mountPane,
  startSession,
  type WorldOptions,
} from './harness'

const GITHUB = 'git@github.com:acme/app.git'
const SPEC = '.scratch/csv/spec.md'

/** `gh` on a repo whose PRs target `develop`, and no PR yet for the integration branch. */
const gh =
  (defaultBranch: string | null): WorldOptions['gh'] =>
  argv => {
    if (argv[1] === 'repo' && argv[2] === 'view')
      return defaultBranch === null
        ? { exitCode: 1, stdout: '' }
        : { exitCode: 0, stdout: JSON.stringify({ defaultBranchRef: { name: defaultBranch } }) }
    if (argv[1] === 'pr' && argv[2] === 'view') return { exitCode: 1, stdout: '' }
    return { exitCode: 0, stdout: '[]' }
  }

const world = (
  on: Parameters<typeof featureWorld>[0],
  options: {
    draftPrOnBuild: boolean
    remote?: string
    tracker?: string
    defaultBranch?: string | null
  },
) =>
  featureWorld(on, {
    ...(options.remote !== undefined && { remote: options.remote }),
    files: {
      '.craftory/config.json': JSON.stringify({
        automation: { draftPrOnBuild: options.draftPrOnBuild },
      }),
      ...(options.tracker !== undefined && {
        'docs/agents/issue-tracker.md': `# Issue tracker: ${options.tracker}\n`,
      }),
    },
    gh: gh(options.defaultBranch === undefined ? 'develop' : options.defaultBranch),
  })

/** The label of the Build card's primary button: the command a press runs. */
const buildCommand = async ($: Engine) => {
  await startSession($)
  await (await mountBand($, 'terminal', 200, 60)).press({ key: 'phase-build' })
  const band = await mountBand($, 'terminal', 200, 60)
  return String((await band.find({ key: 'primary' }))?.props.label)
}

test('Local tracker on GitHub, setting on: Build asks for a draft PR into the default branch', async ($, on) => {
  world(on, { draftPrOnBuild: true, remote: GITHUB })
  expect(await buildCommand($)).toBe(`r: /implement-spec ${SPEC} and open a draft PR into develop`)
})

test('Local tracker on GitHub, setting on, default branch unknown: the request names no base', async ($, on) => {
  world(on, { draftPrOnBuild: true, remote: GITHUB, defaultBranch: null })
  expect(await buildCommand($)).toBe(`r: /implement-spec ${SPEC} and open a draft PR`)
})

test('Local tracker on GitHub, setting off: Build asks for the spec alone', async ($, on) => {
  world(on, { draftPrOnBuild: false, remote: GITHUB })
  expect(await buildCommand($)).toBe(`r: /implement-spec ${SPEC}`)
})

test('Local tracker on an unknown remote, setting on: Build asks for the spec alone', async ($, on) => {
  world(on, { draftPrOnBuild: true, remote: 'git@bitbucket.org:acme/app.git' })
  expect(await buildCommand($)).toBe(`r: /implement-spec ${SPEC}`)
})

test('Local tracker with no remote, setting on: Build asks for the spec alone', async ($, on) => {
  world(on, { draftPrOnBuild: true })
  expect(await buildCommand($)).toBe(`r: /implement-spec ${SPEC}`)
})

test('Local tracker on GitLab, setting on: Build asks for a draft PR into the default branch', async ($, on) => {
  featureWorld(on, {
    remote: 'git@gitlab.com:acme/app.git',
    files: { '.craftory/config.json': JSON.stringify({ automation: { draftPrOnBuild: true } }) },
    glab: argv =>
      argv[1] === 'repo' && argv[2] === 'view'
        ? { exitCode: 0, stdout: JSON.stringify({ default_branch: 'develop' }) }
        : { exitCode: 1, stdout: '' },
  })
  expect(await buildCommand($)).toBe(`r: /implement-spec ${SPEC} and open a draft PR into develop`)
})

test('GitLab tracker on GitLab, setting on: the tracker already closes work through PRs, so nothing is added', async ($, on) => {
  featureWorld(on, {
    remote: 'git@gitlab.com:acme/app.git',
    files: {
      '.craftory/config.json': JSON.stringify({ automation: { draftPrOnBuild: true } }),
      'docs/agents/issue-tracker.md': '# Issue tracker: GitLab\n',
    },
    glab: argv =>
      argv[1] === 'repo' && argv[2] === 'view'
        ? { exitCode: 0, stdout: JSON.stringify({ default_branch: 'develop' }) }
        : { exitCode: 1, stdout: '' },
  })
  expect(await buildCommand($)).not.toContain('draft')
})

test('Local tracker on CodeCommit, setting on: CodeCommit has no drafts, so nothing is added', async ($, on) => {
  featureWorld(on, {
    remote: 'codecommit::eu-west-1://app',
    files: { '.craftory/config.json': JSON.stringify({ automation: { draftPrOnBuild: true } }) },
    aws: argv =>
      argv[2] === 'get-repository'
        ? {
            exitCode: 0,
            stdout: JSON.stringify({ repositoryMetadata: { defaultBranch: 'develop' } }),
          }
        : { exitCode: 0, stdout: JSON.stringify({ pullRequestIds: [] }) },
  })
  expect(await buildCommand($)).toBe(`r: /implement-spec ${SPEC}`)
})

test('GitHub tracker, setting on: the tracker already closes work through PRs, so nothing is added', async ($, on) => {
  world(on, { draftPrOnBuild: true, remote: GITHUB, tracker: 'GitHub' })
  expect(await buildCommand($)).not.toContain('draft')
})

test('pressing Build runs /implement-spec with the draft-PR request', async ($, on) => {
  const w = world(on, { draftPrOnBuild: true, remote: GITHUB })
  expect(await buildCommand($)).toContain('draft')
  await (await mountBand($, 'terminal', 200, 60)).press({ key: 'primary' })
  expect(w.commandsRun.at(-1)).toEqual({
    command: 'mattpocock-skills:implement-spec',
    args: `${SPEC} and open a draft PR into develop`,
  })
})

test('the Tickets tab runs all with the same draft-PR request', async ($, on) => {
  const w = world(on, { draftPrOnBuild: true, remote: GITHUB })
  await startSession($)
  const pane = await mountPane($)
  await pane.press({ key: 'tab-tickets' })
  await pane.redraw()
  expect(await allText(pane)).toContain(
    `/implement-spec ${SPEC} and open a draft PR into develop · run all in parallel`,
  )
  await pane.press({ key: 'implement-spec' })
  expect(w.commandsRun.at(-1)).toEqual({
    command: 'mattpocock-skills:implement-spec',
    args: `${SPEC} and open a draft PR into develop`,
  })
})
