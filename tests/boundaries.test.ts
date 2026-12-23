import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

// The files named below do not exist, so type-aware linting is switched off for them.
const eslint = new ESLint({
  overrideConfig: {
    files: ['src/**/*.ts'],
    languageOptions: { parserOptions: { projectService: false } },
    rules: { '@typescript-eslint/no-floating-promises': 'off' },
  },
})

async function errorsFor(code: string, filePath: string) {
  const results = await eslint.lintText(code, { filePath })
  const messages = results.flatMap((r) => r.messages)
  expect(messages.filter((m) => m.fatal)).toEqual([])
  return messages.filter((m) => m.ruleId === 'no-restricted-imports')
}

describe('folder boundaries', () => {
  it.each([
    ["import 'react'", 'src/engine/x.ts'],
    ["import 'three'", 'src/engine/judge/x.ts'],
    ["import 'manifold-3d'", 'src/engine/x.ts'],
    ["import 'node:fs'", 'src/engine/x.ts'],
    ["import '../../app/App'", 'src/engine/judge/x.ts'],
    ["import '../puzzle/load'", 'src/engine/x.ts'],
    ["import '../app/App'", 'src/parts/x.ts'],
    ["import '../app/words'", 'src/handbook/x.ts'],
    ["import '../app/words'", 'src/stage/x.ts'],
    ["import 'react'", 'src/stage/x.ts'],
    ["import '../app/words'", 'src/drawing/x.ts'],
    ["import '../stage/stage'", 'src/drawing/x.ts'],
    ["import 'three'", 'src/app/x.ts'],
  ])('rejects %s in %s', async (code, file) => {
    expect(await errorsFor(code, file)).toHaveLength(1)
  })

  it.each([
    ["import '../model/types'", 'src/engine/judge/x.ts'],
    ["import '../engine/index'", 'src/parts/x.ts'],
    ["import 'react'", 'src/app/x.ts'],
    ["import 'three'", 'src/stage/x.ts'],
    ["import '../engine'", 'src/stage/x.ts'],
    ["import 'react'", 'src/drawing/x.ts'],
  ])('allows %s in %s', async (code, file) => {
    expect(await errorsFor(code, file)).toHaveLength(0)
  })
})
