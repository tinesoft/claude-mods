import { atom, type EngineInterface, read, update } from 'claude-code'
import {
  type CodeHostAnswer,
  codeHostFor,
  draftPrRequest,
  NO_ANSWER,
  readCodeHost,
} from '../../src/code-host'
import type { PullRequest, RepoSnapshot } from '../../types'
import { remoteUrl, repoFacts } from './repo'
import { executeReads, trackerKindOf } from './tracker'

const codeHostState = atom({ plugin: 'craftory', key: 'codeHost' } as const, {
  ...NO_ANSWER,
  host: null,
})

/** The integration branch's PR as the Code host last answered; null with none or no known host. */
export async function prOf($: EngineInterface): Promise<PullRequest | null> {
  return (await read($, codeHostState)).pr
}

/** The known Code host and its default branch, null when unread; null for the whole host when none is known. */
export async function codeHostOf(
  $: EngineInterface,
): Promise<{ kind: string; defaultBranch: string | null } | null> {
  const state = await read($, codeHostState)
  return state.host === null ? null : { kind: state.host, defaultBranch: state.defaultBranch }
}

/**
 * What Build asks `/implement-spec` after the spec reference: a draft PR into the default branch
 * with `automation.draftPrOnBuild` on, on a host that has drafts; null when it asks nothing more.
 */
export async function buildRequestOf($: EngineInterface): Promise<string | null> {
  const [{ repo, config }, host] = await Promise.all([repoFacts($), codeHostOf($)])
  if (!config.automation.draftPrOnBuild) return null
  return draftPrRequest(host?.kind ?? null, trackerKindOf(repo), host?.defaultBranch ?? null)
}

/** Re-reads the active Feature's PR and the default branch from the host behind `origin`. */
export async function loadCodeHost($: EngineInterface, repo: RepoSnapshot, branch: string | null) {
  const remote = codeHostFor(await remoteUrl($), trackerKindOf(repo))
  const answer: CodeHostAnswer =
    remote === null
      ? NO_ANSWER
      : await readCodeHost({ remote, branch }, reads => executeReads($, reads))
  await update($, codeHostState, () => ({ ...answer, host: remote?.kind ?? null }))
}
