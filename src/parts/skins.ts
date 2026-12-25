import type { Control, Edge, Part, SizeLimits, Skin, SkinShape, Vec2 } from '../engine'
import { flatness, squareTo } from './callouts'

/*
 * A panel that comes off a wing, and the skin around the opening that it goes into. Both are described by the same
 * section along the wing's chord, with the air from the left: x runs from the front edge of the panel to the rear, y is up
 * from the flat landing that the panel lies on, and z runs along the wing. The skin has the same section all the way along z.
 */

/** Places along one stretch of skin that are measured. */
const STATIONS = 5
/** The two stretches of skin: up to where they meet, or ahead of the opening, and from there on, or behind it. */
export const [FRONT, REAR] = ['front', 'rear'] as const
/** The letters where a stretch of the panel starts and ends. */
export const ENDS = { front: ['J', 'K'], rear: ['K', 'L'] } as const

type Recipe = { id: string; shape: SkinShape; /** How wide it is along the wing: the panel, or the opening. */ wide: SizeLimits; /** For every surface that no other frame is on. */ general: number; controls: Control[] }

/** How high the true surface is above the landing, this far from the front edge of the panel. */
export function skinAt({ radius, crest: [x0, high] }: Pick<SkinShape, 'radius' | 'crest'>, x: number): number {
  return high - radius + Math.sqrt(radius ** 2 - (x - x0) ** 2)
}

const stretch = (shape: SkinShape, id: string, from: number, to: number, between?: Edge['between']): Edge => ({
  kind: 'edge', id, squareTo: 'side', ...(between && { between }),
  stations: Array.from({ length: STATIONS }, (_, i): Vec2 => { const x = from + ((to - from) * i) / (STATIONS - 1); return [x, skinAt(shape, x)] }),
})

export function wingPanel(recipe: Recipe): Part {
  const { shape } = recipe
  if (shape.meets <= 0 || shape.meets >= shape.long) throw new Error(`The two stretches of ${recipe.id} have to meet somewhere between its front and its rear edge`)
  return skinPart(recipe, { kind: 'panel', shape }, [stretch(shape, FRONT, 0, shape.meets, ENDS.front), stretch(shape, REAR, shape.meets, shape.long, ENDS.rear)])
}

/** `gap` is how much longer the opening is than the panel, which sits against the front of it. `around` is how much skin there is ahead of it and behind it. */
export function wingOpening({ gap, around, ...recipe }: Recipe & { gap: number; around: number }): Part {
  const { shape } = recipe
  const rear = shape.long + gap
  return skinPart(recipe, { kind: 'opening', shape, gap, around }, [stretch(shape, FRONT, -around, 0), stretch(shape, REAR, rear, rear + around)])
}

function skinPart({ id, shape, wide, general, controls }: Recipe, skin: Skin, skins: Edge[]): Part {
  const [first, last] = [skinAt(shape, 0), skinAt(shape, shape.long)]
  if (!(Math.min(first, last) > 0)) throw new Error(`The skin of ${id} comes down to its landing before the edge`)
  return {
    id,
    features: [
      { kind: 'plane', id: 'landing', normal: 'y' }, { kind: 'plane', id: 'front-edge', normal: 'x' }, { kind: 'plane', id: 'side', normal: 'z' },
      ...skins,
    ],
    datumFeatures: [
      { letter: 'A', feature: 'landing', attach: 'surface' }, { letter: 'B', feature: 'front-edge', attach: 'surface' }, { letter: 'C', feature: 'side', attach: 'surface' },
    ],
    seating: ['A', 'B', 'C'],
    // Between the two sides, which are its flat faces: the section runs from one to the other.
    thickness: wide,
    controls: [flatness('landing', 0.05), squareTo('front-edge', 0.1, 'A'), squareTo('side', 0.1, 'A', 'B'), ...controls],
    looks: { general, skin },
  }
}

export type SkinBody = Skin & { general: number; wide: SizeLimits }

/** The panel or the opening that a part is, or nothing if it is neither. */
export function skinOf({ looks, thickness }: Part): SkinBody | undefined {
  return looks && 'skin' in looks && thickness ? { ...looks.skin, general: looks.general, wide: thickness } : undefined
}
