#!/usr/bin/env node
// Runs some of a mod's test files, not all: `node tools/test-one.mjs <mod> <file>…`, each file
// named as it is in `mods/<mod>/tests/` (`gate.test.ts`, or `gate` for short).
//
// `claude plugin test` takes a folder and runs every test file in it, with no filter. So the mod
// is copied to a temp folder without its other test files, the copy is run through
// claude-pinned.mjs (the version CI pins), and the copy is removed.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const TEST_FILE = /\.test\.tsx?$/

/** The file name a test is asked for by: as named, or with `.test.ts` added to a bare name. */
export const testFileOf = name => (TEST_FILE.test(name) ? name : `${name}.test.ts`)

/**
 * Whether the copy keeps `rel`, a path inside the mod: everything but the test files under
 * `tests/` not asked for. A test file deeper than `tests/` is kept, as a fixture.
 */
export function keeps(rel, wanted) {
  const parts = rel.split(path.sep)
  if (parts.length !== 2 || parts[0] !== 'tests' || !TEST_FILE.test(parts[1])) return true
  return wanted.has(parts[1])
}

function main([mod, ...names]) {
  if (!mod || names.length === 0) {
    console.error('usage: node tools/test-one.mjs <mod> <file>…   (files in mods/<mod>/tests/)')
    return 2
  }
  const source = path.join(root, 'mods', mod)
  const wanted = new Set(names.map(testFileOf))
  const missing = [...wanted].filter(f => !existsSync(path.join(source, 'tests', f)))
  if (!existsSync(source) || missing.length > 0) {
    console.error(
      existsSync(source)
        ? `no such test in mods/${mod}/tests: ${missing.join(', ')}`
        : `no mod ${mod}`,
    )
    return 2
  }
  const copy = mkdtempSync(path.join(tmpdir(), `test-one-${mod}-`))
  try {
    cpSync(source, copy, {
      recursive: true,
      filter: from => keeps(path.relative(source, from), wanted),
    })
    const run = spawnSync(
      process.execPath,
      [path.join(root, 'tools/claude-pinned.mjs'), 'plugin', 'test', copy],
      { stdio: 'inherit' },
    )
    return run.status ?? 1
  } finally {
    rmSync(copy, { recursive: true, force: true })
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = main(process.argv.slice(2))
