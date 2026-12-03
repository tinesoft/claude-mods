import { expect, test } from 'claude-code/testing'
import { readCodeHost, recogniseRemote } from '../src/code-host'
import { CODECOMMIT_PR_CAP } from '../src/code-host/codecommit'
import type { Read, ReadResult } from '../src/tracker'

test('CodeCommit remotes are recognised in each form, with their region and repository', () => {
  const app = { kind: 'codecommit', region: 'eu-west-1', repo: 'app' }
  for (const url of [
    'codecommit::eu-west-1://app',
    'https://git-codecommit.eu-west-1.amazonaws.com/v1/repos/app',
    'https://user-at-123@git-codecommit.eu-west-1.amazonaws.com/v1/repos/app',
    'ssh://git-codecommit.eu-west-1.amazonaws.com/v1/repos/app',
    'ssh://APKAEIBAERJR2EXAMPLE@git-codecommit.eu-west-1.amazonaws.com/v1/repos/app',
    '  codecommit::eu-west-1://app\n',
  ])
    expect(recogniseRemote(url)).toEqual(app)
  expect(recogniseRemote('codecommit::us-east-2://dev@my-repo')).toEqual({
    kind: 'codecommit',
    region: 'us-east-2',
    repo: 'my-repo',
    profile: 'dev',
  })
})

test('a CodeCommit lookalike is no host', () => {
  for (const url of [
    'codecommit://app',
    'codecommit::eu-west-1://',
    'https://git-codecommit.eu-west-1.amazonaws.com/v1/repos/',
    'https://example.com/git-codecommit.eu-west-1.amazonaws.com/v1/repos/app',
    'codecommit::eu-west-1://-app',
  ])
    expect(recogniseRemote(url)).toBeNull()
})

const REMOTE = { kind: 'codecommit', region: 'eu-west-1', repo: 'app' } as const

type Recorded = { id: string; source: string; status?: 'OPEN' | 'CLOSED'; isMerged?: boolean }

/** `aws codecommit get-pull-request` output, as the CLI records it. */
const getOutput = (pr: Recorded) =>
  JSON.stringify({
    pullRequest: {
      pullRequestId: pr.id,
      title: `PR ${pr.id}`,
      pullRequestStatus: pr.status ?? 'OPEN',
      pullRequestTargets: [
        {
          repositoryName: 'app',
          sourceReference: `refs/heads/${pr.source}`,
          destinationReference: 'refs/heads/develop',
          mergeMetadata: { isMerged: pr.isMerged ?? false },
        },
      ],
    },
  })

const flag = (argv: readonly string[], name: string) => {
  const at = argv.indexOf(name)
  return at === -1 ? undefined : argv[at + 1]
}

/**
 * Runs a read against a canned CodeCommit with these PRs, newest first, answering as `aws` would;
 * with `aws` missing, every call fails.
 */
const readWith = async (
  branch: string | null,
  prs: readonly Recorded[],
  options: {
    missing?: boolean
    remote?: typeof REMOTE | { kind: 'codecommit'; region: string; repo: string; profile: string }
  } = {},
) => {
  const asked: (readonly string[])[] = []
  const run = (argv: readonly string[]): { exitCode: number; stdout: string } => {
    if (options.missing) return { exitCode: 127, stdout: '' }
    const command = argv[2]
    if (command === 'get-repository')
      return {
        exitCode: 0,
        stdout: JSON.stringify({
          repositoryMetadata: { repositoryName: 'app', defaultBranch: 'develop' },
        }),
      }
    if (command === 'list-pull-requests') {
      const status = flag(argv, '--pull-request-status')
      const max = Number(flag(argv, '--max-items') ?? Infinity)
      const ids = prs.filter(pr => (pr.status ?? 'OPEN') === status).map(pr => pr.id)
      return { exitCode: 0, stdout: JSON.stringify({ pullRequestIds: ids.slice(0, max) }) }
    }
    if (command === 'get-pull-request') {
      const pr = prs.find(p => p.id === flag(argv, '--pull-request-id'))
      return pr ? { exitCode: 0, stdout: getOutput(pr) } : { exitCode: 255, stdout: '' }
    }
    return { exitCode: 252, stdout: '' }
  }
  const answer = await readCodeHost({ remote: options.remote ?? REMOTE, branch }, async reads =>
    reads.map((read: Read): ReadResult => {
      if (read.kind !== 'run') throw new Error('aws only')
      asked.push(read.argv)
      return { kind: 'run', argv: read.argv, ...run(read.argv) }
    }),
  )
  const gets = asked.filter(argv => argv[2] === 'get-pull-request')
  return { answer, asked, gets }
}

const URL = (id: string) =>
  `https://eu-west-1.console.aws.amazon.com/codesuite/codecommit/repositories/app/pull-requests/${id}/details?region=eu-west-1`

test('an open PR from the integration branch is read as open, never a draft', async () => {
  const { answer, asked } = await readWith('feat/csv', [
    { id: '7', source: 'feat/other' },
    { id: '6', source: 'feat/csv' },
  ])
  expect(answer).toEqual({
    pr: {
      ref: '#6',
      url: URL('6'),
      branch: 'feat/csv',
      base: 'develop',
      isDraft: false,
      state: 'open',
    },
    defaultBranch: 'develop',
  })
  expect(asked.every(argv => argv[0] === 'aws' && argv[1] === 'codecommit')).toBe(true)
  expect(asked.every(argv => flag(argv, '--region') === 'eu-west-1')).toBe(true)
  expect(asked.some(argv => flag(argv, '--pull-request-status') === 'CLOSED')).toBe(false)
})

test('with no open PR it looks over the closed ones: merged, or closed unmerged', async () => {
  const merged = await readWith('feat/csv', [
    { id: '7', source: 'feat/other' },
    { id: '5', source: 'feat/csv', status: 'CLOSED', isMerged: true },
  ])
  expect(merged.answer.pr).toMatchObject({ ref: '#5', state: 'merged', isDraft: false })
  const closed = await readWith('feat/csv', [
    { id: '5', source: 'feat/csv', status: 'CLOSED', isMerged: false },
  ])
  expect(closed.answer.pr).toMatchObject({ ref: '#5', state: 'closed' })
})

test('an open PR wins over an older closed one from the same branch', async () => {
  const { answer } = await readWith('feat/csv', [
    { id: '8', source: 'feat/csv' },
    { id: '5', source: 'feat/csv', status: 'CLOSED' },
  ])
  expect(answer.pr).toMatchObject({ ref: '#8', state: 'open' })
})

test('no PR from the branch is no PR', async () => {
  const { answer } = await readWith('feat/csv', [
    { id: '7', source: 'feat/other' },
    { id: '5', source: 'feat/older', status: 'CLOSED', isMerged: true },
  ])
  expect(answer).toEqual({ pr: null, defaultBranch: 'develop' })
})

test('one refresh inspects no more PRs than the cap, and a match past it is no PR', async () => {
  const others = Array.from({ length: CODECOMMIT_PR_CAP + 5 }, (_, i) => ({
    id: String(100 - i),
    source: `feat/other-${i}`,
  }))
  const { answer, gets } = await readWith('feat/csv', [
    ...others,
    { id: '1', source: 'feat/csv', status: 'CLOSED', isMerged: true },
  ])
  expect(gets.length).toBe(CODECOMMIT_PR_CAP)
  expect(answer.pr).toBeNull()
})

test('a missing aws is no PR and no default branch, not an error', async () => {
  const { answer } = await readWith('feat/csv', [{ id: '6', source: 'feat/csv' }], {
    missing: true,
  })
  expect(answer).toEqual({ pr: null, defaultBranch: null })
})

test('garbage from aws is no PR', async () => {
  const answer = await readCodeHost({ remote: REMOTE, branch: 'feat/csv' }, async reads =>
    reads.map(read => ({
      kind: 'run',
      argv: read.kind === 'run' ? read.argv : [],
      exitCode: 0,
      stdout: 'not json',
    })),
  )
  expect(answer).toEqual({ pr: null, defaultBranch: null })
})

test('with no integration branch, or one git reads as an option, only the default branch is read', async () => {
  for (const branch of [null, '--help']) {
    const { asked } = await readWith(branch, [{ id: '6', source: '--help' }])
    expect(asked.map(argv => argv[2])).toEqual(['get-repository'])
  }
})

test('a profile from the remote is passed to every call', async () => {
  const { asked } = await readWith('feat/csv', [{ id: '6', source: 'feat/csv' }], {
    remote: { ...REMOTE, profile: 'dev' },
  })
  expect(asked.length).toBeGreaterThan(0)
  expect(asked.every(argv => flag(argv, '--profile') === 'dev')).toBe(true)
})
