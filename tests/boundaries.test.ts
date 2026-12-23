import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

const eslint = new ESLint()

async function errorsFor(code: string, filePath: string) {
  const results = await eslint.lintText(code, { filePath })
  return results.flatMap((r) => r.messages).filter((m) => m.ruleId === 'no-restricted-imports')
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
  ])('rejects %s in %s', async (code, file) => {
    expect(await errorsFor(code, file)).toHaveLength(1)
  })

  it.each([
    ["import '../model/types'", 'src/engine/judge/x.ts'],
    ["import '../engine/index'", 'src/parts/x.ts'],
    ["import 'react'", 'src/app/x.ts'],
  ])('allows %s in %s', async (code, file) => {
    expect(await errorsFor(code, file)).toHaveLength(0)
  })
})
