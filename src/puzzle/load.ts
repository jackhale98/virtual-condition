import { parse } from 'yaml'
import type { Control, Part, Problem, Segment } from '../engine'
import { plateWithHoles, plateWithPins } from '../parts/plates'
import { type Answer, puzzleFile, type PuzzleFile } from './schema'

export type Puzzle = Pick<PuzzleFile, 'id' | 'title' | 'teaches' | 'brief' | 'player' | 'reference' | 'expect' | 'hints'> & {
  problem: Problem
}

function toControls(answer: Answer, feature: string): Control[] {
  return Object.entries(answer).flatMap(([name, frame]) => {
    if (!frame) return []
    const { attach, modifier, ...rest } = frame
    const segment: Segment = { ...rest, ...(modifier && { modifier }) }
    return [{
      id: `${name}-${feature}`,
      characteristic: name as keyof Answer,
      target: { feature, attach },
      segments: [segment],
      composite: false,
    }]
  })
}

function buildPart(id: string, spec: PuzzleFile['parts'][string]): Part {
  const { rect } = spec.layout
  if (spec.use === 'plate-with-pins') {
    return plateWithPins({ id, rect, size: spec.pins.size, controls: toControls(spec.pins.controls ?? {}, 'pins') })
  }
  return plateWithHoles({ id, rect, size: spec.holes.size, controls: toControls(spec.holes.controls ?? {}, 'holes') })
}

function withAnswer(part: Part, feature: string, answer: Answer): Part {
  return { ...part, controls: [...part.controls.filter((c) => c.target.feature !== feature), ...toControls(answer, feature)] }
}

/** Reads a puzzle file. Throws with a readable message if anything in it is missing or misspelled. */
export function loadPuzzle(text: string): Puzzle {
  const file = puzzleFile.parse(parse(text))
  const parts = Object.entries(file.parts).map(([id, spec]) => buildPart(id, spec))
  const blank = parts.find((p) => p.id === file.player.part)
  if (!blank) throw new Error(`${file.id}: the player's part "${file.player.part}" is not in the parts list`)

  const { seed, count, size, location_spread, tilt_spread } = file.batch
  return {
    ...file,
    problem: {
      parts,
      player: { part: file.player.part, feature: file.player.feature },
      requirements: file.must_hold.map((r) => ({ type: 'assembles', parts: r.assembles })),
      batch: { seed, count, size, locationSpread: location_spread, tiltSpread: tilt_spread },
      reference: withAnswer(blank, file.player.feature, file.reference),
      solvedAt: file.solved_at,
    },
  }
}

/** The player's part with an answer filled in. */
export function answerToPart(puzzle: Puzzle, answer: Answer): Part {
  const { player, parts } = puzzle.problem
  const blank = parts.find((p) => p.id === player.part)
  if (!blank) throw new Error(`No part called "${player.part}"`)
  return withAnswer(blank, player.feature, answer)
}
