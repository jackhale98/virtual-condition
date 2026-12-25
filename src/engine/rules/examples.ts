import type { Characteristic, Control, CylinderPattern, Part, Segment, SizeLimits, Vec2 } from '../model/types'

/** Used only by rule examples. Each part is fully controlled apart from the one feature under test. */

type FrameOptions = Partial<Segment> & { attach?: 'surface' | 'size'; feature?: string; id?: string }

const letters = (...names: string[]) => names.map((letter) => ({ letter }))

/** A typical frame of each kind on the feature under test. */
export function frame(characteristic: Characteristic, options: FrameOptions = {}): Control {
  const round = characteristic === 'position' || characteristic === 'perpendicularity' || characteristic === 'concentricity'
  const datums = characteristic.startsWith('profile') ? letters('A', 'B', 'C')
    : characteristic.endsWith('runout') ? letters('A-B') : letters('A')
  const { attach = round ? 'size' : 'surface', feature = 'tested', id = `${characteristic}-${feature}`, ...segment } = options
  return {
    id,
    characteristic,
    target: { feature, attach },
    segments: [{ value: 0.2, diameter: round, datums, ...segment }],
    composite: false,
  }
}

const flat = (feature: string) => frame('flatness', { feature, value: 0.05, datums: [] })
const square = (feature: string, ...to: string[]) =>
  frame('perpendicularity', { feature, attach: 'surface', value: 0.1, diameter: false, datums: letters(...to) })

/** Four holes in a plate. The holes are datum B, so the plate is measured from them. */
export function plate(controls: Control[], options: { size?: SizeLimits; count?: number } = {}): Part {
  const { size = { min: 10.3, max: 10.5 }, count = 4 } = options
  return {
    id: 'plate',
    features: [
      { kind: 'plane', id: 'face', normal: 'z' },
      { kind: 'cylinders', id: 'tested', material: 'internal', centers: [[40, 40], [-40, 40], [-40, -40], [40, -40]], size, statedCount: count, squareTo: 'face' },
    ],
    datumFeatures: [
      { letter: 'A', feature: 'face', attach: 'surface' },
      { letter: 'B', feature: 'tested', attach: 'size' },
    ],
    seating: ['A', 'B'],
    thickness: { min: 13.8, max: 14.2 },
    controls: [flat('face'), ...controls],
  }
}

/** A plate that sits against two stops, B and C, with one curved edge. */
export function curvedPlate(controls: Control[]): Part {
  return {
    id: 'curved plate',
    features: [
      { kind: 'plane', id: 'face', normal: 'z' },
      { kind: 'plane', id: 'long-stop', normal: 'y', length: 100 },
      { kind: 'plane', id: 'end-stop', normal: 'x', length: 80 },
      { kind: 'edge', id: 'tested', stations: [[100, 0], [85, 65], [0, 80]], squareTo: 'face' },
    ],
    datumFeatures: [
      { letter: 'A', feature: 'face', attach: 'surface' },
      { letter: 'B', feature: 'long-stop', attach: 'surface' },
      { letter: 'C', feature: 'end-stop', attach: 'surface' },
    ],
    seating: ['A', 'B', 'C'],
    thickness: { min: 13.8, max: 14.2 },
    controls: [flat('face'), square('long-stop', 'A'), square('end-stop', 'A', 'B'), ...controls],
  }
}

/** A housing that sits against two stops, B and C, with one bore. */
export function housing(controls: Control[], options: { size?: SizeLimits } = {}): Part {
  const { size = { min: 22, max: 22.02 } } = options
  const stopped = curvedPlate(controls)
  return {
    ...stopped,
    id: 'housing',
    features: [...stopped.features.filter((f) => f.id !== 'tested'), { kind: 'cylinders', id: 'tested', material: 'internal', centers: [[45, 35]], size, statedCount: 1, squareTo: 'face' }],
  }
}

/** One half of a molded shell. Two holes in the face where it meets the other half hold it, and a half-round groove in that face is under test. */
export function moldedHalf(controls: Control[]): Part {
  const hole = (id: string, center: Vec2): CylinderPattern => ({ kind: 'cylinders', id, material: 'internal', centers: [center], size: { min: 6, max: 6.05 }, statedCount: 1, squareTo: 'face' })
  return {
    id: 'molded half',
    features: [{ kind: 'plane', id: 'face', normal: 'z' }, hole('first', [90, 12]), hole('second', [10, 12]), { kind: 'cradle', id: 'tested', at: 50, from: 0, to: 100, radius: 18.05, stations: 9 }],
    datumFeatures: [{ letter: 'A', feature: 'face', attach: 'surface' }, { letter: 'B', feature: 'first', attach: 'size' }, { letter: 'C', feature: 'second', attach: 'size' }],
    seating: ['A', 'B', 'C'],
    thickness: { min: 24.8, max: 25.2 },
    controls: [flat('face'), frame('perpendicularity', { feature: 'first', value: 0.05 }), frame('position', { feature: 'second', value: 0.1, datums: letters('A', 'B') }), ...controls],
  }
}

/** The same housing with two bores. The first one is datum D, and is measured from the face and the two stops. */
export function gearHousing(controls: Control[], options: { size?: SizeLimits } = {}): Part {
  const { size = { min: 26, max: 26.02 } } = options
  const stopped = housing(controls, { size })
  const bore = (id: string, center: Vec2): CylinderPattern => ({ kind: 'cylinders', id, material: 'internal', centers: [center], size, statedCount: 1, squareTo: 'face' })
  return {
    ...stopped,
    id: 'gear housing',
    features: [...stopped.features.filter((f) => f.id !== 'tested'), bore('first', [30, 28]), bore('tested', [62, 52])],
    datumFeatures: [...stopped.datumFeatures, { letter: 'D', feature: 'first', attach: 'size' }],
    controls: [...stopped.controls, frame('position', { feature: 'first', value: 0.2, datums: letters('A', 'B', 'C') }), frame('perpendicularity', { feature: 'first', value: 0.02 })],
  }
}

/** A base that sits against two stops, B and C, with four tapped holes right through it. */
export function tappedPlate(controls: Control[], { count = 4 }: { count?: number } = {}): Part {
  const stopped = housing(controls)
  const thread: CylinderPattern = {
    kind: 'cylinders', id: 'tested', material: 'internal', centers: [[100, 100], [20, 100], [20, 20], [100, 20]], size: { min: 8, max: 8 },
    thread: 'M8×1.25-6H', statedCount: count, squareTo: 'face',
  }
  return { ...stopped, id: 'tapped plate', features: [...stopped.features.filter((f) => f.id !== 'tested'), thread], thickness: { min: 16, max: 16.4 } }
}

/** A round flange with tapped holes around its bore, datum B. A small hole says which way round it goes, and its outside is datum D. */
export function flange(controls: Control[]): Part {
  const height = { min: 49.5, max: 50.5 }
  const round = (id: string, limits: SizeLimits, center: Vec2 = [0, 0], more: Partial<CylinderPattern> = {}): CylinderPattern =>
    ({ kind: 'cylinders', id, material: 'internal', centers: [center], size: limits, statedCount: 1, squareTo: 'face', ...more })
  const threads: Partial<CylinderPattern> = { centers: [[80, 0], [0, 80], [-80, 0], [0, -80]], thread: 'M12×1.75-6H', deep: { min: 24, max: 26 }, statedCount: 4 }
  return {
    id: 'flange',
    features: [
      { kind: 'plane', id: 'face', normal: 'z' }, round('bore', { min: 100, max: 100.1 }), round('index', { min: 8, max: 8.02 }, [62, 0], { deep: { min: 12, max: 13 } }),
      round('outside', { min: 199.8, max: 200.2 }, [0, 0], { material: 'external', height }), round('tested', { min: 12, max: 12 }, [0, 0], threads),
    ],
    datumFeatures: [
      { letter: 'A', feature: 'face', attach: 'surface' }, { letter: 'B', feature: 'bore', attach: 'size' }, { letter: 'C', feature: 'index', attach: 'size' }, { letter: 'D', feature: 'outside', attach: 'size' },
    ],
    seating: ['A', 'B', 'C'],
    thickness: height,
    controls: [
      flat('face'), frame('perpendicularity', { feature: 'bore', value: 0.05 }), frame('position', { feature: 'index', value: 0.2, datums: letters('A', 'B') }),
      frame('position', { feature: 'outside', value: 1, datums: letters('A', 'B') }), ...controls,
    ],
  }
}

/** A boss with a bore through it. The boss is the datum, so the bore is measured from its axis. */
export function spigot(controls: Control[], options: { size?: SizeLimits; boss?: SizeLimits } = {}): Part {
  const { size = { min: 12, max: 12.2 }, boss = { min: 20, max: 20.2 } } = options
  const round = (id: string, material: 'internal' | 'external', limits: SizeLimits, height?: SizeLimits): CylinderPattern =>
    ({ kind: 'cylinders', id, material, centers: [[0, 0]], size: limits, statedCount: 1, squareTo: 'face', ...(height && { height }) })
  return {
    id: 'spigot',
    features: [round('boss', 'external', boss, { min: 25.5, max: 26.5 }), { kind: 'plane', id: 'face', normal: 'z' }, round('tested', 'internal', size)],
    datumFeatures: [
      { letter: 'A', feature: 'boss', attach: 'size' },
      { letter: 'B', feature: 'face', attach: 'surface' },
    ],
    seating: ['A', 'B'],
    thickness: { min: 7.8, max: 8.2 },
    controls: [square('face', 'A'), ...controls],
  }
}

/** The same boss lying on its side, with a foot that keeps it from turning. That one is placed by a frame on its face. */
export function footed(controls: Control[], foot: Control[] = [frame('profile-of-a-surface', { feature: 'foot', datums: letters('A') })]): Part {
  const part = spigot(controls)
  return {
    ...part, id: 'footed', features: [...part.features, { kind: 'plane', id: 'foot', normal: 'y' }],
    datumFeatures: [...part.datumFeatures, { letter: 'C', feature: 'foot', attach: 'surface' }], seating: ['A', 'B', 'C'], controls: [...part.controls, ...foot],
  }
}

/** A rod by itself. Its two ends are square to its own axis, which is all there is to measure from. */
export function rod(controls: Control[], size: SizeLimits = { min: 9.9, max: 10 }): Part {
  const length = { min: 79.5, max: 80.5 }
  return {
    id: 'rod',
    features: [
      { kind: 'cylinders', id: 'tested', material: 'external', centers: [[0, 0]], size, height: length, statedCount: 1, squareTo: 'end' },
      { kind: 'plane', id: 'end', normal: 'z' },
    ],
    datumFeatures: [{ letter: 'A', feature: 'tested', attach: 'size' }],
    seating: ['A'],
    thickness: length,
    controls: [square('end', 'A'), ...controls],
  }
}

/** A round plate that sits on its face, with a boss standing on it. The plate is measured from the boss. */
export function bossPlate(controls: Control[], size: SizeLimits = { min: 11.9, max: 12 }): Part {
  const round = (id: string, limits: SizeLimits, height: SizeLimits): CylinderPattern =>
    ({ kind: 'cylinders', id, material: 'external', centers: [[0, 0]], size: limits, height, statedCount: 1, squareTo: 'face' })
  return {
    id: 'boss plate',
    features: [{ kind: 'plane', id: 'face', normal: 'z' }, round('tested', size, { min: 19.5, max: 20.5 }), round('plate', { min: 59.5, max: 60.5 }, { min: 11.8, max: 12.2 })],
    datumFeatures: [
      { letter: 'A', feature: 'face', attach: 'surface' },
      { letter: 'B', feature: 'tested', attach: 'size' },
    ],
    seating: ['A', 'B'],
    thickness: { min: 11.8, max: 12.2 },
    controls: [flat('face'), frame('position', { feature: 'plate', value: 0.5, datums: letters('A', 'B') }), ...controls],
  }
}

const disc = (id: string, size: SizeLimits, thickness: SizeLimits): CylinderPattern =>
  ({ kind: 'cylinders', id, material: 'external', centers: [[0, 0]], size, height: thickness, statedCount: 1, squareTo: 'tested' })

/** A round cover that seals on its own face. The frames under test are on that face, or on the thickness. */
export function seal(controls: Control[], size: SizeLimits = { min: 7.8, max: 8.2 }): Part {
  return {
    id: 'cover',
    features: [{ kind: 'slab', id: 'tested', size }, disc('outside', { min: 79.7, max: 80.3 }, size)],
    datumFeatures: [{ letter: 'A', feature: 'tested', attach: 'surface' }],
    seating: ['A'],
    thickness: size,
    controls: [frame('perpendicularity', { feature: 'outside' }), ...controls],
  }
}

/** A round spacer that stands on one face, datum A. The frames under test are on the face opposite, or on the thickness. */
export function spacer(controls: Control[], size: SizeLimits = { min: 24.9, max: 25.1 }): Part {
  const standing = seal(controls, size)
  return {
    ...standing,
    id: 'spacer',
    features: [{ kind: 'plane', id: 'face', normal: 'z' }, { kind: 'slab', id: 'tested', size, from: 'face' }, disc('outside', { min: 39.7, max: 40.3 }, size)],
    datumFeatures: [{ letter: 'A', feature: 'face', attach: 'surface' }],
    controls: [flat('face'), ...standing.controls],
  }
}

/** A shaft that turns in two bearings, with one surface between them. */
export function shaft(controls: Control[]): Part {
  const turned = (id: string, min: number, max: number, length: number) =>
    ({ kind: 'turned', id, size: { min, max }, length: { min: length - 0.1, max: length + 0.1 } }) as const
  return {
    id: 'shaft',
    features: [turned('left-journal', 19.98, 20, 15), turned('tested', 29.9, 30, 80), turned('right-journal', 19.98, 20, 15)],
    datumFeatures: [
      { letter: 'A', feature: 'left-journal', attach: 'size' },
      { letter: 'B', feature: 'right-journal', attach: 'size' },
    ],
    seating: ['A-B'],
    controls: [
      frame('total-runout', { feature: 'left-journal', value: 0.01 }),
      frame('total-runout', { feature: 'right-journal', value: 0.01 }),
      ...controls,
    ],
  }
}

export const located = frame('position', { modifier: 'M' })
export const locatedFrom = (...datums: string[]) => frame('position', { value: 0.1, datums: letters(...datums) })
