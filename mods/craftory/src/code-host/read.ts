/** What every Code host adapter reads with: its CLI's JSON, and the branch it may hand the CLI. */
import { isSafeRef } from '../git'
import type { CodeHostContext } from './index'

/** A CLI's stdout as JSON; undefined when it is not JSON. */
export function parseJson(stdout: string): unknown {
  try {
    return JSON.parse(stdout)
  } catch {
    return undefined
  }
}

/** A JSON field when it is a string; undefined otherwise. */
export const text = (v: unknown) => (typeof v === 'string' ? v : undefined)

/** The integration branch to read a PR for; null with none, or one git would read as an option. */
export const branchToRead = (ctx: CodeHostContext): string | null =>
  ctx.branch !== null && isSafeRef(ctx.branch) ? ctx.branch : null
