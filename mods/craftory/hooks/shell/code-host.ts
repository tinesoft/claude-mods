import { atom, type EngineInterface, read, update } from 'claude-code'
import { type CodeHostAnswer, codeHostFor, NO_ANSWER, readCodeHost } from '../../src/code-host'
import type { PullRequest, RepoSnapshot } from '../../types'
import { remoteUrl } from './repo'
import { executeReads, trackerKindOf } from './tracker'

const codeHostState = atom({ plugin: 'craftory', key: 'codeHost' } as const, {
  ...NO_ANSWER,
  isKnown: false,
})

/** The integration branch's PR as the Code host last answered; null with none or no known host. */
export async function prOf($: EngineInterface): Promise<PullRequest | null> {
  return (await read($, codeHostState)).pr
}

/** The known Code host's default branch, null when unread; null for the whole host when none is known. */
export async function codeHostOf(
  $: EngineInterface,
): Promise<{ defaultBranch: string | null } | null> {
  const state = await read($, codeHostState)
  return state.isKnown ? { defaultBranch: state.defaultBranch } : null
}

/** Re-reads the active Feature's PR and the default branch from the host behind `origin`. */
export async function loadCodeHost($: EngineInterface, repo: RepoSnapshot, branch: string | null) {
  const remote = codeHostFor(await remoteUrl($), trackerKindOf(repo))
  const answer: CodeHostAnswer =
    remote === null
      ? NO_ANSWER
      : await readCodeHost({ remote, branch }, reads => executeReads($, reads))
  await update($, codeHostState, () => ({ ...answer, isKnown: remote !== null }))
}
