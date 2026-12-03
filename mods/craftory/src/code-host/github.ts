import type { PullRequest } from '../../types'
import { isSafeRef } from '../git'
import { parseIssueRef } from '../tracker/refs'
import { isRecord } from '../tracker/rows'
import type { CodeHostAdapter } from './index'

export const prViewArgv = (branch: string) =>
  [
    'gh',
    'pr',
    'view',
    branch,
    '--json',
    'number,url,headRefName,baseRefName,isDraft,state',
  ] as const

export const repoViewArgv = ['gh', 'repo', 'view', '--json', 'defaultBranchRef'] as const

const text = (v: unknown) => (typeof v === 'string' ? v : undefined)

function parseJson(stdout: string): unknown {
  try {
    return JSON.parse(stdout)
  } catch {
    return undefined
  }
}

/** `gh pr view --json number,url,headRefName,baseRefName,isDraft,state`; null for anything else. */
export function parsePr(stdout: string): PullRequest | null {
  const json = parseJson(stdout)
  if (!isRecord(json) || typeof json.number !== 'number') return null
  const ref = parseIssueRef(String(json.number))
  const state = text(json.state)?.toLowerCase()
  if (!ref || (state !== 'open' && state !== 'merged' && state !== 'closed')) return null
  return {
    ref,
    url: text(json.url) ?? '',
    branch: text(json.headRefName) ?? '',
    base: text(json.baseRefName) ?? '',
    isDraft: json.isDraft === true,
    state,
  }
}

/** `gh repo view --json defaultBranchRef`: the branch name, or null. */
export function parseDefaultBranch(stdout: string): string | null {
  const json = parseJson(stdout)
  const ref = isRecord(json) ? json.defaultBranchRef : undefined
  const name = isRecord(ref) ? text(ref.name)?.trim() : undefined
  return name ? name : null
}

/** github.com over https (`https://github.com/o/r`) or ssh (`git@github.com:o/r`, `ssh://…`). */
const GITHUB_REMOTE = /^(?:(?:https?|ssh|git):\/\/)?(?:[^@/\s]+@)?(?:www\.)?github\.com[:/]/i

export const github: CodeHostAdapter = {
  kind: 'github',
  recognise: url => (GITHUB_REMOTE.test(url) ? { kind: 'github' } : null),
  plan: (ctx, previous) => {
    if (previous.length > 0) return []
    // a branch git would read as an option is never handed to gh
    const branch = ctx.branch !== null && isSafeRef(ctx.branch) ? ctx.branch : null
    return [
      ...(branch === null ? [] : [{ kind: 'run' as const, argv: prViewArgv(branch) }]),
      { kind: 'run', argv: repoViewArgv },
    ]
  },
  parse: (_ctx, results) => {
    const ok = (sub: string) =>
      results.find(r => r.kind === 'run' && r.argv[1] === sub && r.exitCode === 0)
    const pr = ok('pr')
    const repo = ok('repo')
    return {
      pr: pr?.kind === 'run' ? parsePr(pr.stdout) : null,
      defaultBranch: repo?.kind === 'run' ? parseDefaultBranch(repo.stdout) : null,
    }
  },
  touches: command => /\b(?:gh\s+pr|git\s+push)\b/.test(command),
}
