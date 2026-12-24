import type { Control } from '../engine'

const letters = (names: string[]) => names.map((letter) => ({ letter }))

/** Locked frames that finish a drawing, so that the player's feature is the only one left open. */
export function flatness(feature: string, value: number): Control {
  return surface('flatness', feature, value, [])
}

export function squareTo(feature: string, value: number, ...datums: string[]): Control {
  return surface('perpendicularity', feature, value, datums)
}

export function profile(feature: string, value: number, ...datums: string[]): Control {
  return surface('profile-of-a-surface', feature, value, datums)
}

export function totalRunout(feature: string, value: number, ...datums: string[]): Control {
  return surface('total-runout', feature, value, datums)
}

export function circularRunout(feature: string, value: number, ...datums: string[]): Control {
  return surface('circular-runout', feature, value, datums)
}

/** Holds one round feature to the axis of another. */
export function onAxis(feature: string, value: number, ...datums: string[]): Control {
  return { id: `position-${feature}`, characteristic: 'position', target: { feature, attach: 'size' }, segments: [{ value, diameter: true, datums: letters(datums) }], composite: false }
}

function surface(characteristic: Control['characteristic'], feature: string, value: number, datums: string[]): Control {
  return {
    id: `${characteristic}-${feature}`,
    characteristic,
    target: { feature, attach: 'surface' },
    segments: [{ value, diameter: false, datums: letters(datums) }],
    composite: false,
  }
}
