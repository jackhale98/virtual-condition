import { describe, expect, it } from 'vitest'
import { checkDrawing, rules } from '../../src/engine'

describe('rules library', () => {
  it('has unique ids', () => {
    expect(new Set(rules.map((r) => r.id)).size).toBe(rules.length)
  })

  it('never claims a confirmed clause without the owner recording one', () => {
    for (const rule of rules) {
      if (rule.clause.status !== 'confirmed') continue
      expect(rule.clause.number, rule.id).toBeTruthy()
      expect(rule.clause.confirmedBy, rule.id).toBeTruthy()
    }
  })

  describe.each(rules.map((r) => [r.id, r] as const))('%s', (id, rule) => {
    it('has examples both ways', () => {
      expect(rule.examples.valid.length).toBeGreaterThan(0)
      expect(rule.examples.invalid.length).toBeGreaterThan(0)
    })
    it.each(rule.examples.valid.map((p, i) => [i, p] as const))('accepts valid example %i', (_i, part) => {
      expect(checkDrawing(part).map((h) => h.rule)).toEqual([])
    })
    it.each(rule.examples.invalid.map((p, i) => [i, p] as const))('catches invalid example %i', (_i, part) => {
      expect(checkDrawing(part).map((h) => h.rule)).toContain(id)
    })
  })
})
