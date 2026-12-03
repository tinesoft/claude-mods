import { expect, test } from 'claude-code/testing'
import { codeHostFor, readCodeHost, recogniseRemote } from '../src/code-host'
import { parseDefaultBranch, parseMr } from '../src/code-host/gitlab'
import type { Read, ReadResult } from '../src/tracker'

test('GitLab remotes are recognised, gitlab.com and self-managed, over https and ssh', () => {
  for (const url of [
    'https://gitlab.com/acme/app.git',
    'https://gitlab.com/acme/group/app',
    'https://oauth2:token@gitlab.com/acme/app.git',
    'git@gitlab.com:acme/app.git',
    'ssh://git@gitlab.com/acme/app.git',
    'https://gitlab.acme.io/acme/app.git',
    'git@gitlab.internal:acme/app.git',
    'ssh://git@code.mygitlab.net:2222/acme/app.git',
  ])
    expect(recogniseRemote(url)).toEqual({ kind: 'gitlab' })
})

test('a host only naming gitlab in its path is not GitLab', () => {
  for (const url of [
    'https://example.com/gitlab.com/acme/app.git',
    'git@github.com:acme/gitlab-tools.git',
    '/srv/gitlab/app.git',
  ])
    expect(recogniseRemote(url)).not.toEqual({ kind: 'gitlab' })
})

test('a GitLab tracker reads through glab whatever origin looks like', () => {
  expect(codeHostFor('https://git.acme.io/acme/app.git', 'gitlab')).toEqual({ kind: 'gitlab' })
  expect(codeHostFor(null, 'gitlab')).toEqual({ kind: 'gitlab' })
  expect(codeHostFor('git@gitlab.com:acme/app.git', 'local')).toEqual({ kind: 'gitlab' })
})

/** Recorded `glab mr view feat/csv -F json`, trimmed to the fields that matter. */
const MR = {
  id: 90211,
  iid: 7,
  project_id: 311,
  title: 'Export invoices as CSV',
  state: 'opened',
  draft: false,
  work_in_progress: false,
  source_branch: 'feat/csv',
  target_branch: 'develop',
  web_url: 'https://gitlab.com/acme/app/-/merge_requests/7',
}

test('glab mr view output is read as the PR, its ref the !iid', () => {
  expect(parseMr(JSON.stringify(MR))).toEqual({
    ref: '!7',
    url: 'https://gitlab.com/acme/app/-/merge_requests/7',
    branch: 'feat/csv',
    base: 'develop',
    isDraft: false,
    state: 'open',
  })
})

test('opened, merged, closed and locked read as open, merged, closed and closed', () => {
  const stateOf = (state: string) => parseMr(JSON.stringify({ ...MR, state }))?.state
  expect(stateOf('opened')).toBe('open')
  expect(stateOf('merged')).toBe('merged')
  expect(stateOf('closed')).toBe('closed')
  expect(stateOf('locked')).toBe('closed')
})

test('draft, or the older work_in_progress, reads as a draft', () => {
  expect(parseMr(JSON.stringify({ ...MR, draft: true }))?.isDraft).toBe(true)
  const older = { ...MR, draft: undefined, work_in_progress: true }
  expect(parseMr(JSON.stringify(older))?.isDraft).toBe(true)
})

test('no MR, garbage or an unknown state read as no PR', () => {
  expect(parseMr('no open merge request available for "feat/csv"')).toBeNull()
  expect(parseMr('')).toBeNull()
  expect(parseMr('[]')).toBeNull()
  expect(parseMr(JSON.stringify({ ...MR, iid: '7' }))).toBeNull()
  expect(parseMr(JSON.stringify({ ...MR, state: 'all' }))).toBeNull()
})

test('glab repo view output is read as the default branch', () => {
  expect(parseDefaultBranch('{"id":311,"default_branch":"develop","name":"app"}\n')).toBe('develop')
  expect(parseDefaultBranch('{"default_branch":""}')).toBeNull()
  expect(parseDefaultBranch('{"default_branch":null}')).toBeNull()
  expect(parseDefaultBranch('not json')).toBeNull()
})

/** Runs a read against canned glab answers, by subcommand; anything unanswered fails as glab would. */
const readWith = async (branch: string | null, answers: Record<string, string>) => {
  const asked: (readonly string[])[] = []
  const answer = await readCodeHost({ remote: { kind: 'gitlab' }, branch }, async reads =>
    reads.map((read: Read): ReadResult => {
      if (read.kind !== 'run') throw new Error('glab only')
      asked.push(read.argv)
      const stdout = answers[read.argv[1]!]
      return {
        kind: 'run',
        argv: read.argv,
        exitCode: stdout === undefined ? 1 : 0,
        stdout: stdout ?? '',
      }
    }),
  )
  return { answer, asked }
}

test('the read asks glab for the branch MR and the default branch', async () => {
  const { answer, asked } = await readWith('feat/csv', {
    mr: JSON.stringify(MR),
    repo: '{"default_branch":"develop"}',
  })
  expect(answer).toEqual({ pr: parseMr(JSON.stringify(MR)), defaultBranch: 'develop' })
  expect(asked).toEqual([
    ['glab', 'mr', 'view', 'feat/csv', '-F', 'json'],
    ['glab', 'repo', 'view', '-F', 'json'],
  ])
})

test('a failed or missing glab is no PR and no default branch, not an error', async () => {
  expect((await readWith('feat/csv', {})).answer).toEqual({ pr: null, defaultBranch: null })
})

test('a branch that git would read as an option is never handed to glab mr view', async () => {
  const { asked } = await readWith('--web', { mr: JSON.stringify(MR) })
  expect(asked.some(argv => argv[1] === 'mr')).toBe(false)
})
