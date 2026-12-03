import { expect, test } from 'claude-code/testing'
import { codeHostFor, readCodeHost, recogniseRemote } from '../src/code-host'
import { parseDefaultBranch, parsePr } from '../src/code-host/github'
import type { Read, ReadResult } from '../src/tracker'

test('GitHub remotes are recognised over https and ssh', () => {
  for (const url of [
    'https://github.com/acme/app.git',
    'https://github.com/acme/app',
    'https://token@github.com/acme/app.git',
    'git@github.com:acme/app.git',
    'ssh://git@github.com/acme/app.git',
    '  git@github.com:acme/app.git\n',
  ])
    expect(recogniseRemote(url)).toEqual({ kind: 'github' })
})

test('anything else is no host: another host, a lookalike, a path, or no remote', () => {
  for (const url of [
    'git@bitbucket.org:acme/app.git',
    'https://dev.azure.com/acme/app/_git/app',
    'https://github.company.com/acme/app.git',
    'https://example.com/github.com/acme/app.git',
    '/srv/git/app.git',
    '',
    null,
  ])
    expect(recogniseRemote(url)).toBeNull()
})

test('a GitHub tracker reads through gh whatever origin looks like; other trackers do not', () => {
  expect(codeHostFor('https://github.company.com/acme/app.git', 'github')).toEqual({
    kind: 'github',
  })
  expect(codeHostFor(null, 'github')).toEqual({ kind: 'github' })
  expect(codeHostFor(null, 'local')).toBeNull()
  expect(codeHostFor('git@bitbucket.org:acme/app.git', 'local')).toBeNull()
  expect(codeHostFor('git@github.com:acme/app.git', 'local')).toEqual({ kind: 'github' })
})

const PR = {
  number: 50,
  url: 'https://github.com/acme/app/pull/50',
  headRefName: 'feat/csv',
  baseRefName: 'develop',
  isDraft: true,
  state: 'OPEN',
}

test('gh pr view output is read as the PR, in each state', () => {
  expect(parsePr(JSON.stringify(PR))).toEqual({
    ref: '#50',
    url: 'https://github.com/acme/app/pull/50',
    branch: 'feat/csv',
    base: 'develop',
    isDraft: true,
    state: 'open',
  })
  expect(parsePr(JSON.stringify({ ...PR, state: 'MERGED', isDraft: false }))?.state).toBe('merged')
  expect(parsePr(JSON.stringify({ ...PR, state: 'CLOSED' }))?.state).toBe('closed')
})

test('no PR, garbage or an unknown state read as no PR', () => {
  expect(parsePr('no pull requests found for branch "feat/csv"')).toBeNull()
  expect(parsePr('')).toBeNull()
  expect(parsePr('[]')).toBeNull()
  expect(parsePr(JSON.stringify({ ...PR, number: '50' }))).toBeNull()
  expect(parsePr(JSON.stringify({ ...PR, state: 'QUEUED' }))).toBeNull()
})

test('gh repo view output is read as the default branch', () => {
  expect(parseDefaultBranch('{"defaultBranchRef":{"name":"develop"}}\n')).toBe('develop')
  expect(parseDefaultBranch('{"defaultBranchRef":{"name":""}}')).toBeNull()
  expect(parseDefaultBranch('{"defaultBranchRef":null}')).toBeNull()
  expect(parseDefaultBranch('not json')).toBeNull()
})

/** Runs a read against canned gh answers, by subcommand; anything unanswered fails as gh would. */
const readWith = async (branch: string | null, answers: Record<string, string>) => {
  const asked: (readonly string[])[] = []
  const answer = await readCodeHost({ remote: { kind: 'github' }, branch }, async reads =>
    reads.map((read: Read): ReadResult => {
      if (read.kind !== 'run') throw new Error('gh only')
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

test('the read asks gh for the branch PR and the default branch', async () => {
  const { answer, asked } = await readWith('feat/csv', {
    pr: JSON.stringify(PR),
    repo: '{"defaultBranchRef":{"name":"develop"}}',
  })
  expect(answer).toEqual({ pr: parsePr(JSON.stringify(PR)), defaultBranch: 'develop' })
  expect(asked.map(argv => argv.slice(0, 4))).toEqual([
    ['gh', 'pr', 'view', 'feat/csv'],
    ['gh', 'repo', 'view', '--json'],
  ])
})

test('a failed gh is no PR and no default branch, not an error', async () => {
  expect((await readWith('feat/csv', {})).answer).toEqual({ pr: null, defaultBranch: null })
})

test('a branch that git would read as an option is never handed to gh pr view', async () => {
  const { answer, asked } = await readWith('--web', { pr: JSON.stringify(PR) })
  expect(asked.some(argv => argv[1] === 'pr')).toBe(false)
  expect(answer.pr).toBeNull()
})

test('with no integration branch only the default branch is read', async () => {
  const { asked } = await readWith(null, {})
  expect(asked.map(argv => argv[1])).toEqual(['repo'])
})
