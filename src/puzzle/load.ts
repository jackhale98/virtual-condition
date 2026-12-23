import { parse } from 'yaml'
import type { BatchSpec, Characteristic, Control, Part, Problem, Requirement, Segment } from '../engine'
import { plateWithCurvedEdge, plateWithHoles, plateWithPins } from '../parts/plates'
import { shaftInBearings } from '../parts/shafts'
import { type Answer, puzzleFile, type PuzzleFile } from './schema'

export type Puzzle = Pick<PuzzleFile, 'id' | 'title' | 'teaches' | 'brief' | 'player' | 'reference' | 'expect' | 'hints'> & {
  problem: Problem
  names: Names
}

/** What to call things when talking about this puzzle: the player's part, and the pin it goes over, the part it must match or what it turns against. */
export type Names = { part: string; mate: string }

const ROUND: readonly Characteristic[] = ['position', 'perpendicularity', 'concentricity']

/** How a frame is normally drawn, so that puzzle files only mention what is unusual. */
export function usualForm(characteristic: Characteristic): { diameter: boolean; attach: 'size' | 'surface' } {
  return ROUND.includes(characteristic) ? { diameter: true, attach: 'size' } : { diameter: false, attach: 'surface' }
}

export function toControls(answer: Answer, feature: string): Control[] {
  const { count, ...frames } = answer
  // The frame that places a feature goes above the one that only refines it.
  const inOrder = Object.entries(frames).sort(([a], [b]) => Number(b === 'position') - Number(a === 'position'))
  return inOrder.flatMap(([name, frame]) => {
    if (!frame) return []
    const characteristic = name as keyof typeof frames
    const usual = usualForm(characteristic)
    const { attach = usual.attach, diameter = usual.diameter, modifier, unequal, value, datums } = frame
    const segment: Segment = {
      value, diameter, datums,
      ...(modifier !== undefined && { modifier }),
      ...(unequal !== undefined && { unequal }),
    }
    return [{ id: `${name}-${feature}`, characteristic, target: { feature, attach }, segments: [segment], composite: false }]
  })
}

function buildPart(id: string, spec: PuzzleFile['parts'][string]): Part {
  switch (spec.use) {
    case 'plate-with-pins':
    case 'plate-with-holes': {
      const [build, feature, callout] = spec.use === 'plate-with-pins'
        ? [plateWithPins, 'pins', spec.pins] as const
        : [plateWithHoles, 'holes', spec.holes] as const
      // A callout with no count covers only the feature it points to.
      const { size, count = 1, controls = {} } = callout
      return build({ id, ...spec.layout, size, statedCount: count, controls: toControls(controls, feature) })
    }
    case 'plate-with-curved-edge':
      return plateWithCurvedEdge({ id, ...spec.layout, controls: toControls(spec.edge.controls ?? {}, 'edge') })
    case 'shaft-in-bearings':
      return shaftInBearings({ id, size: spec.roller.size, controls: toControls(spec.roller.controls ?? {}, 'roller') })
  }
}

function toRequirement(spec: PuzzleFile['must_hold'][number]): Requirement {
  if ('assembles' in spec) return { type: 'assembles', parts: spec.assembles }
  if ('max_step' in spec) return { type: 'max-step', ...spec.max_step }
  return { type: 'max-fim', ...spec.max_fim }
}

function toBatch(spec: PuzzleFile['batch']): BatchSpec {
  const { seed, count } = spec
  switch (spec.kind) {
    case 'cylinders':
      return { kind: spec.kind, seed, count, size: spec.size, locationSpread: spec.location_spread, tiltSpread: spec.tilt_spread }
    case 'edge':
      return { kind: spec.kind, seed, count, offsetMean: spec.offset_mean, offsetSpread: spec.offset_spread, waviness: spec.waviness }
    case 'turned':
      return { kind: spec.kind, seed, count, size: spec.size, eccentricSpread: spec.eccentric_spread, taperSpread: spec.taper_spread }
  }
}

function withAnswer(part: Part, featureId: string, answer: Answer): Part {
  const { count } = answer
  return {
    ...part,
    features: part.features.map((f) =>
      f.id === featureId && f.kind === 'cylinders' && count !== undefined ? { ...f, statedCount: count } : f),
    controls: [...part.controls.filter((c) => c.target.feature !== featureId), ...toControls(answer, featureId)],
  }
}

function blankPart(problem: Pick<Problem, 'parts' | 'player'>): Part {
  const { parts, player } = problem
  const blank = parts.find((p) => p.id === player.part)
  if (!blank?.features.some((f) => f.id === player.feature)) {
    throw new Error(`The player's feature "${player.part}/${player.feature}" is not in the parts list`)
  }
  return blank
}

/** Reads a puzzle file. Throws with a readable message if anything in it is missing or misspelled. */
export function loadPuzzle(text: string): Puzzle {
  const file = puzzleFile.parse(parse(text))
  const parts = Object.entries(file.parts).map(([id, spec]) => buildPart(id, spec))
  const player = { part: file.player.part, feature: file.player.feature }
  const pin = Object.values(file.parts).flatMap((p) => (p.use === 'plate-with-pins' ? [p.pins.called] : []))[0]
  const other = parts.find((p) => p.id !== player.part)?.id.replaceAll('-', ' ')
  // Nothing on a drawing meets a surface that turns, so it goes by what it runs against.
  const against = file.must_hold.flatMap((r) => ('max_fim' in r ? [r.max_fim.over === 'whole-surface' ? 'blade' : 'seal'] : []))[0]
  const mate = pin ?? other ?? against ?? 'pin'
  return {
    ...file,
    names: { part: player.part.replaceAll('-', ' '), mate },
    problem: {
      parts,
      player,
      requirements: file.must_hold.map(toRequirement),
      batch: toBatch(file.batch),
      reference: withAnswer(blankPart({ parts, player }), player.feature, file.reference),
      solvedAt: file.solved_at,
    },
  }
}

/** The player's part with an answer filled in. */
export function answerToPart(puzzle: Puzzle, answer: Answer): Part {
  return withAnswer(blankPart(puzzle.problem), puzzle.problem.player.feature, answer)
}

/** Every handbook page a puzzle needs: what it teaches, and the controls it offers. */
export const topicsOf = ({ teaches, player }: Pick<Puzzle, 'teaches' | 'player'>): string[] => [...new Set([...teaches, ...player.tools])]

/** Whether this version can draw a puzzle and act it out. */
export const canShow = ({ problem }: Puzzle): boolean => problem.requirements.every((r) => SHOWN[r.type])
const SHOWN: Readonly<Record<Requirement['type'], boolean>> = { assembles: true, 'max-step': true, 'max-fim': true }
