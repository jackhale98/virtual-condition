import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkDrawing } from '../../src/engine'
import { pages, RULE_PAGES } from '../../src/app/handbook'
import { entries } from '../../src/app/puzzles'
import { rules } from '../../src/engine'
import { boredPart, edgePlate, exampleOn, holesPlate, loadPage, loweredParts, pumpParts, roundPart, tappedPart, turnedShaft } from '../../src/handbook/load'
import { topicsOf } from '../../src/puzzle/load'

const root = join(import.meta.dirname, '../../handbook')
const all = readdirSync(root).map((folder) => ({ folder, page: loadPage(readFileSync(join(root, folder, 'page.yaml'), 'utf8')) }))
const ids = all.map(({ page }) => page.id)

describe.each(all.map((p) => [p.folder, p] as const))('handbook page %s', (folder, { page }) => {
  it('lives in a folder with its own name and has a review record', () => {
    expect(page.id).toBe(folder)
    expect(existsSync(join(root, folder, 'review.yaml'))).toBe(true)
  })

  it('shows a drawing that is complete and allowed', () => {
    const { example } = page
    // A pin by itself has nothing to be placed from, and its page is only about its size.
    expect(checkDrawing(exampleOn(page).part).map((h) => h.rule)).toEqual('pin' in example ? ['uncontrolled'] : [])
    if ('edge' in example) {
      const width = example.callout['profile-of-a-surface']?.value ?? 0
      if (example.slide === 'unequal') for (const unequal of [0, width]) expect(checkDrawing(edgePlate(example, { unequal }))).toEqual([])
    } else if ('shaft' in example) for (const runout of ['circular-runout', 'total-runout'] as const) expect(checkDrawing(turnedShaft(example, runout))).toEqual([])
    else if ('bore' in example) for (const modifier of ['M', 'L', undefined] as const) expect(checkDrawing(boredPart(example, { modifier }))).toEqual([])
    else if ('round' in example && example.modifiers) for (const modifier of ['M', 'L', undefined] as const) expect(checkDrawing(roundPart(example, { modifier }).part)).toEqual([])
    else if ('screws' in example) for (const projected of [4, example.screws.through + 4]) expect(checkDrawing(tappedPart(example, { projected }))).toEqual([])
    else if ('holes' in example && example.modifiers) for (const modifier of ['M', 'L', undefined] as const) expect(checkDrawing(holesPlate(example, { modifier }))).toEqual([])
    else if ('lowered' in example) expect(checkDrawing(loweredParts(example).cover)).toEqual([])
    else if ('gap' in example) for (const modifier of ['M', 'L', undefined] as const) {
      const { rotor, body, cover } = pumpParts(example, { modifier })
      for (const part of [rotor, body, cover]) expect(checkDrawing(part)).toEqual([])
    }
  })

  it('only points to pages that exist, and not to itself', () => {
    expect(ids).toEqual(expect.arrayContaining(page.see))
    expect(page.see).not.toContain(page.id)
  })

  // The handbook explains the tool. It must not show the answer, except where a page is about the value 0 itself.
  it('uses numbers of its own', () => {
    for (const { puzzle } of entries.filter((e) => e.puzzle.teaches.includes(page.id))) for (const theirs of Object.values(puzzle.reference)) {
      const own = page.example.callout
      if (own.count !== undefined) expect(own.count).not.toBe(theirs.count)
      for (const name of ['position', 'perpendicularity', 'straightness', 'profile-of-a-surface', 'circular-runout', 'total-runout'] as const) if (own[name]?.value && theirs[name]) expect(own[name].value).not.toBe(theirs[name].value)
      const sizes = puzzle.problem.parts.flatMap((p) => p.features.flatMap((f) => ('size' in f ? [f.size.min, f.size.max] : [])))
      if ('shaft' in page.example) expect(sizes).not.toContain(page.example.shaft.size.max)
      if ('round' in page.example) expect(sizes).not.toContain(page.example.round.size.max)
      if ('bores' in page.example) expect(sizes).not.toContain(page.example.bores.size.min)
      if ('screws' in page.example) expect(puzzle.problem.parts.flatMap((p) => p.features.map((f) => ('thread' in f ? f.thread : undefined)))).not.toContain(page.example.screws.thread)
      if ('gap' in page.example) expect(sizes).not.toContain(page.example.gap.wheel)
      if ('lowered' in page.example) expect([page.example.lowered.stands, page.example.callout.position?.projected]).not.toContain(theirs.position?.projected)
      if ('row' in page.example) expect([...sizes, ...puzzle.problem.requirements.flatMap((r) => (r.type === 'leaves-room' ? r.links.map((l) => l.times) : []))]).not.toEqual(expect.arrayContaining([page.example.row.count]))
      if ('holes' in page.example) expect(sizes).not.toContain(page.example.holes.size.min)
    }
  })
})

describe('the handbook', () => {
  it('has a page for everything taught by each puzzle in the game, and for each control it offers', () => {
    for (const { puzzle } of entries.filter((e) => e.playable)) for (const topic of topicsOf(puzzle)) expect(ids, puzzle.id).toContain(topic)
  })

  it('lists its pages in order, each with a place of its own', () => {
    expect(pages.map((p) => p.page.id)).toEqual([...all].sort((a, b) => a.page.order - b.page.order).map((p) => p.page.id))
    expect(new Set(all.map((p) => p.page.order)).size).toBe(all.length)
  })

  it('links the shop’s reasons to real pages', () => {
    for (const [rule, page] of Object.entries(RULE_PAGES)) {
      expect(rules.map((r) => r.id)).toContain(rule)
      expect(ids).toContain(page)
    }
  })
})
