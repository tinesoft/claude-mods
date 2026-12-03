import type { IssueRef, PullRequest } from '../../types'
import { isSafeRef } from '../git'
import { isRecord } from '../tracker/rows'
import type { CodeHostAdapter } from './index'

export const mrViewArgv = (branch: string) => ['glab', 'mr', 'view', branch, '-F', 'json'] as const

export const repoViewArgv = ['glab', 'repo', 'view', '-F', 'json'] as const

const text = (v: unknown) => (typeof v === 'string' ? v : undefined)

function parseJson(stdout: string): unknown {
  try {
    return JSON.parse(stdout)
  } catch {
    return undefined
  }
}

/** GitLab's MR states as Craftory's: a locked MR is one no longer taking changes, so closed. */
const STATES: Record<string, PullRequest['state']> = {
  opened: 'open',
  merged: 'merged',
  closed: 'closed',
  locked: 'closed',
}

/** `glab mr view <branch> -F json`, the GitLab REST MR object; null for anything else. */
export function parseMr(stdout: string): PullRequest | null {
  const json = parseJson(stdout)
  if (!isRecord(json) || typeof json.iid !== 'number') return null
  const state = STATES[text(json.state) ?? '']
  if (state === undefined) return null
  return {
    ref: `!${json.iid}` as IssueRef,
    url: text(json.web_url) ?? '',
    branch: text(json.source_branch) ?? '',
    base: text(json.target_branch) ?? '',
    isDraft: json.draft === true || json.work_in_progress === true,
    state,
  }
}

/** `glab repo view -F json`: the project's `default_branch`, or null. */
export function parseDefaultBranch(stdout: string): string | null {
  const json = parseJson(stdout)
  const name = isRecord(json) ? text(json.default_branch)?.trim() : undefined
  return name ? name : null
}

/**
 * gitlab.com or a self-managed host whose name contains `gitlab`, over https
 * (`https://gitlab.acme.io/g/app`) or ssh (`git@gitlab.com:g/app`, `ssh://…:2222/…`). Only the host
 * name counts, never the path.
 */
const GITLAB_REMOTE =
  /^(?:(?:https?|ssh|git):\/\/)?(?:[^@/\s]+@)?[^@/:\s]*gitlab[^@/:\s]*(?::\d+)?[:/]/i

export const gitlab: CodeHostAdapter = {
  kind: 'gitlab',
  recognise: url => (GITLAB_REMOTE.test(url) ? { kind: 'gitlab' } : null),
  plan: (ctx, previous) => {
    if (previous.length > 0) return []
    // a branch git would read as an option is never handed to glab
    const branch = ctx.branch !== null && isSafeRef(ctx.branch) ? ctx.branch : null
    return [
      ...(branch === null ? [] : [{ kind: 'run' as const, argv: mrViewArgv(branch) }]),
      { kind: 'run', argv: repoViewArgv },
    ]
  },
  parse: (_ctx, results) => {
    const ok = (sub: string) =>
      results.find(r => r.kind === 'run' && r.argv[1] === sub && r.exitCode === 0)
    const mr = ok('mr')
    const repo = ok('repo')
    return {
      pr: mr?.kind === 'run' ? parseMr(mr.stdout) : null,
      defaultBranch: repo?.kind === 'run' ? parseDefaultBranch(repo.stdout) : null,
    }
  },
  touches: command => /\bglab\s+mr\b/.test(command),
}
