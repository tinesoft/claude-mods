import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { keeps, testFileOf } from './test-one.mjs'

const wanted = new Set(['gate.test.ts'])
const at = (...parts) => path.join(...parts)

test('a bare name is a .test.ts file, a full name is kept as it is', () => {
  assert.equal(testFileOf('gate'), 'gate.test.ts')
  assert.equal(testFileOf('card.test.tsx'), 'card.test.tsx')
})

test('the copy keeps the test files asked for and drops the others', () => {
  assert.equal(keeps(at('tests', 'gate.test.ts'), wanted), true)
  assert.equal(keeps(at('tests', 'card.test.ts'), wanted), false)
  assert.equal(keeps(at('tests', 'band.test.tsx'), wanted), false)
})

test('the copy keeps everything that is not a test file directly under tests/', () => {
  for (const rel of [
    '',
    'src',
    at('src', 'flow.test.ts'),
    'tests',
    at('tests', 'harness.ts'),
    at('tests', 'fixtures', 'old.test.ts'),
    at('hooks', 'register.tsx'),
  ])
    assert.equal(keeps(rel, wanted), true, rel)
})
