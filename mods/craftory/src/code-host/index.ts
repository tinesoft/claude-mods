/**
 * The Code host: the service behind the `origin` remote that holds the integration branch's pull
 * request. It is read apart from the issue tracker, so a Local tracker on a GitHub repo still sees
 * its PR. Like a tracker it is a pure plan of reads and a pure parse of their results, run by the
 * shell executor; the rest of Craftory sees only the answer, never which host gave it.
 *
 * Each host is an adapter: it recognises its remote URLs, plans its CLI calls and parses them.
 * A failed or missing CLI, output it cannot parse and no match all answer a null PR, quietly.
 */
import type { PullRequest, TrackerKind } from '../../types'
import type { Read, ReadResult } from '../tracker'
import { codecommit } from './codecommit'
import { github } from './github'
import { gitlab } from './gitlab'

/** The host a remote URL names, with whatever its adapter needs from the URL to read it. */
export type HostRemote =
  | { kind: 'github' }
  | { kind: 'gitlab' }
  | { kind: 'codecommit'; region: string; repo: string; profile?: string }

export type CodeHostKind = HostRemote['kind']

export type CodeHostContext = {
  remote: HostRemote
  /** The active Feature's integration branch; null when there is none to read a PR for. */
  branch: string | null
}

export type CodeHostAnswer = {
  pr: PullRequest | null
  /** The branch a PR targets by default on this host; null when it could not be read. */
  defaultBranch: string | null
}

export type CodeHostAdapter = {
  kind: CodeHostKind
  /** The remote this adapter reads, from the `origin` URL; null when the URL is not its host. */
  recognise: (url: string) => HostRemote | null
  /** How many rounds of reads it may need, each planned from the results so far. */
  steps?: number
  plan: (ctx: CodeHostContext, previous: readonly ReadResult[]) => Read[]
  parse: (ctx: CodeHostContext, results: readonly ReadResult[]) => CodeHostAnswer
  /** Whether a Bash command may have changed the PR, so the host is re-read. */
  touches: (command: string) => boolean
}

const ADAPTERS: Record<CodeHostKind, CodeHostAdapter> = { github, gitlab, codecommit }

export const NO_ANSWER: CodeHostAnswer = { pr: null, defaultBranch: null }

/** The host behind a remote URL; null for no remote or a host Craftory does not know. */
export function recogniseRemote(url: string | null): HostRemote | null {
  const text = url?.trim()
  if (!text) return null
  for (const adapter of Object.values(ADAPTERS)) {
    const remote = adapter.recognise(text)
    if (remote !== null) return remote
  }
  return null
}

/**
 * The Code host to read: the one `origin` names or, when it names none Craftory knows, the
 * tracker's own host, as a GitHub tracker read its PR through `gh` whatever the remote looked like
 * (a GitHub Enterprise clone, say), and a GitLab tracker reads its MR through `glab` the same way.
 */
export function codeHostFor(url: string | null, tracker: TrackerKind): HostRemote | null {
  if (tracker === 'github' || tracker === 'gitlab') return recogniseRemote(url) ?? { kind: tracker }
  return recogniseRemote(url)
}

/** Hosts that have draft PRs; CodeCommit has none, so nothing can ask it for one. */
const DRAFT_HOSTS: ReadonlySet<string> = new Set(['github', 'gitlab'])
/** Trackers that close work through PRs: `/implement-spec` opens a draft PR for them unasked. */
const PR_TRACKERS: ReadonlySet<TrackerKind> = new Set(['github', 'gitlab'])

/**
 * What Build adds after the spec reference to ask `/implement-spec` for a draft PR, or null when it
 * should not ask: the host is unknown or has no drafts, or the tracker already closes work through
 * PRs. It names no CLI, and no base when the default branch is unknown.
 */
export function draftPrRequest(
  host: string | null,
  tracker: TrackerKind,
  defaultBranch: string | null,
): string | null {
  if (host === null || !DRAFT_HOSTS.has(host) || PR_TRACKERS.has(tracker)) return null
  return defaultBranch === null
    ? 'and open a draft PR'
    : `and open a draft PR into ${defaultBranch}`
}

export async function readCodeHost(
  ctx: CodeHostContext,
  execute: (reads: readonly Read[]) => Promise<ReadResult[]>,
): Promise<CodeHostAnswer> {
  const adapter = ADAPTERS[ctx.remote.kind]
  const results: ReadResult[] = []
  for (let step = 0; step < (adapter.steps ?? 1); step++) {
    const reads = adapter.plan(ctx, results)
    if (reads.length === 0) break
    results.push(...(await execute(reads)))
  }
  return adapter.parse(ctx, results)
}

/** Whether a Bash command may have opened, changed or merged a PR on any known host. */
export const touchesCodeHost = (tool: { name: string; command?: string }) =>
  tool.name === 'Bash' && Object.values(ADAPTERS).some(a => a.touches(tool.command ?? ''))
