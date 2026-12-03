import type { PullRequest } from '../../types'
import { isSafeRef } from '../git'
import { parseIssueRef } from '../tracker/refs'
import { isRecord } from '../tracker/rows'
import type { Read, ReadResult } from '../tracker'
import type { CodeHostAdapter, CodeHostContext, HostRemote } from './index'

type CodeCommitRemote = Extract<HostRemote, { kind: 'codecommit' }>

/** A region or repository name never starts with `-`, so the CLI never reads it as an option. */
const NAME = '[A-Za-z0-9_.][A-Za-z0-9_.-]*'

/** `codecommit::<region>://[profile@]<repo>`, the git-remote-codecommit helper URL. */
const HELPER_REMOTE = new RegExp(`^codecommit::(${NAME})://(?:(${NAME})@)?(${NAME})$`)

/** `git-codecommit.<region>.amazonaws.com/v1/repos/<repo>` over https or ssh. */
const GIT_REMOTE = new RegExp(
  `^(?:https|ssh)://(?:[^@/\\s]+@)?git-codecommit\\.(${NAME})\\.amazonaws\\.com/v1/repos/(${NAME})$`,
)

export function recogniseCodeCommit(url: string): CodeCommitRemote | null {
  const helper = HELPER_REMOTE.exec(url)
  if (helper) {
    const [, region, profile, repo] = helper
    return { kind: 'codecommit', region: region!, repo: repo!, ...(profile && { profile }) }
  }
  const git = GIT_REMOTE.exec(url)
  return git ? { kind: 'codecommit', region: git[1]!, repo: git[2]! } : null
}

/** How many pull requests one refresh gets, open and closed together, to keep it bounded. */
export const CODECOMMIT_PR_CAP = 20

const STATUSES = ['OPEN', 'CLOSED'] as const
type Status = (typeof STATUSES)[number]

const remoteOf = (ctx: CodeHostContext) => ctx.remote as CodeCommitRemote

const aws = (remote: CodeCommitRemote, ...args: string[]): Read => ({
  kind: 'run',
  argv: [
    'aws',
    'codecommit',
    ...args,
    '--region',
    remote.region,
    ...(remote.profile === undefined ? [] : ['--profile', remote.profile]),
    '--output',
    'json',
  ],
})

const flag = (argv: readonly string[], name: string) => {
  const at = argv.indexOf(name)
  return at === -1 ? undefined : argv[at + 1]
}

function parseJson(stdout: string): unknown {
  try {
    return JSON.parse(stdout)
  } catch {
    return undefined
  }
}

type Ran = Extract<ReadResult, { kind: 'run' }>

/** The successful runs of one CodeCommit command, in the order they were asked. */
const ran = (results: readonly ReadResult[], command: string) =>
  results.filter((r): r is Ran => r.kind === 'run' && r.argv[2] === command && r.exitCode === 0)

/** The ids `list-pull-requests` gave for a status; null when it was not asked or failed. */
function listed(results: readonly ReadResult[], status: Status): string[] | null {
  const list = ran(results, 'list-pull-requests').find(
    r => flag(r.argv, '--pull-request-status') === status,
  )
  if (list === undefined) return null
  const json = parseJson(list.stdout)
  const ids = isRecord(json) ? json.pullRequestIds : undefined
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : null
}

const branchName = (ref: unknown) =>
  typeof ref === 'string' ? ref.replace(/^refs\/heads\//, '') : undefined

/** `get-pull-request` output as the PR, when its target's source is `branch`; null otherwise. */
export function parsePullRequest(
  stdout: string,
  remote: CodeCommitRemote,
  branch: string,
): PullRequest | null {
  const json = parseJson(stdout)
  const pr = isRecord(json) ? json.pullRequest : undefined
  if (
    !isRecord(pr) ||
    typeof pr.pullRequestId !== 'string' ||
    !Array.isArray(pr.pullRequestTargets)
  )
    return null
  const ref = parseIssueRef(pr.pullRequestId)
  const status = pr.pullRequestStatus
  const target = pr.pullRequestTargets.find(
    (t: unknown) => isRecord(t) && branchName(t.sourceReference) === branch,
  ) as Record<string, unknown> | undefined
  if (!ref || target === undefined || (status !== 'OPEN' && status !== 'CLOSED')) return null
  const merged = isRecord(target.mergeMetadata) && target.mergeMetadata.isMerged === true
  return {
    ref,
    url: `https://${remote.region}.console.aws.amazon.com/codesuite/codecommit/repositories/${remote.repo}/pull-requests/${pr.pullRequestId}/details?region=${remote.region}`,
    branch,
    base: branchName(target.destinationReference) ?? '',
    isDraft: false,
    state: status === 'OPEN' ? 'open' : merged ? 'merged' : 'closed',
  }
}

/** The first PR got whose target comes from `branch`: open ones are got first, so they win. */
const match = (results: readonly ReadResult[], remote: CodeCommitRemote, branch: string) =>
  ran(results, 'get-pull-request')
    .map(r => parsePullRequest(r.stdout, remote, branch))
    .find(pr => pr !== null) ?? null

/** `get-repository` output: the default branch, or null. */
export function parseDefaultBranch(stdout: string): string | null {
  const json = parseJson(stdout)
  const meta = isRecord(json) ? json.repositoryMetadata : undefined
  const name =
    isRecord(meta) && typeof meta.defaultBranch === 'string' ? meta.defaultBranch.trim() : ''
  return name ? name : null
}

const integrationBranch = (ctx: CodeHostContext) =>
  ctx.branch !== null && isSafeRef(ctx.branch) ? ctx.branch : null

/**
 * The next round of reads: the repository and the open PR ids; then each open PR; with none from
 * the branch, the closed PR ids the cap leaves room for; then each of those. Nothing once a round
 * fails, a PR matches or the cap is spent.
 */
function plan(ctx: CodeHostContext, previous: readonly ReadResult[]): Read[] {
  const remote = remoteOf(ctx)
  const branch = integrationBranch(ctx)
  const list = (status: Status, max: number) =>
    aws(
      remote,
      'list-pull-requests',
      '--repository-name',
      remote.repo,
      '--pull-request-status',
      status,
      '--max-items',
      String(max),
    )
  const get = (id: string) => aws(remote, 'get-pull-request', '--pull-request-id', id)
  if (previous.length === 0)
    return [
      aws(remote, 'get-repository', '--repository-name', remote.repo),
      ...(branch === null ? [] : [list('OPEN', CODECOMMIT_PR_CAP)]),
    ]
  if (branch === null || match(previous, remote, branch) !== null) return []
  const asked = new Set(
    previous.flatMap(r =>
      r.kind === 'run' && r.argv[2] === 'get-pull-request'
        ? [flag(r.argv, '--pull-request-id')]
        : [],
    ),
  )
  const spent = asked.size
  for (const status of STATUSES) {
    const ids = listed(previous, status)
    if (ids === null) {
      const room = CODECOMMIT_PR_CAP - spent
      const tried = previous.some(
        r => r.kind === 'run' && flag(r.argv, '--pull-request-status') === status,
      )
      return tried || room <= 0 ? [] : [list(status, room)]
    }
    const fresh = ids.filter(id => !asked.has(id) && !id.startsWith('-'))
    if (fresh.length > 0) return fresh.slice(0, CODECOMMIT_PR_CAP - spent).map(get)
  }
  return []
}

export const codecommit: CodeHostAdapter = {
  kind: 'codecommit',
  recognise: recogniseCodeCommit,
  steps: 4,
  plan,
  parse: (ctx, results) => {
    const remote = remoteOf(ctx)
    const branch = integrationBranch(ctx)
    const repo = ran(results, 'get-repository')[0]
    return {
      pr: branch === null ? null : match(results, remote, branch),
      defaultBranch: repo === undefined ? null : parseDefaultBranch(repo.stdout),
    }
  },
  touches: command => /\baws\s+codecommit\b/.test(command),
}
