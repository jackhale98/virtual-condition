import type { Control, Part, SizeLimits } from '../engine'
import { totalRunout } from './callouts'

const about = (length: number, by: number): SizeLimits => ({ min: length - by, max: length + by })

/** A shaft that turns in two bearings, with one wider roller between them. */
export function shaftInBearings({ id, size, controls }: { id: string; size: SizeLimits; controls: Control[] }): Part {
  const journal = { size: { min: 19.98, max: 20 }, length: about(15, 0.1) }
  return {
    id,
    features: [
      { kind: 'turned', id: 'left-journal', ...journal },
      { kind: 'turned', id: 'roller', size, length: about(80, 0.2) },
      { kind: 'turned', id: 'right-journal', ...journal },
    ],
    datumFeatures: [
      { letter: 'A', feature: 'left-journal', attach: 'size' },
      { letter: 'B', feature: 'right-journal', attach: 'size' },
    ],
    seating: ['A-B'],
    controls: [totalRunout('left-journal', 0.01, 'A-B'), totalRunout('right-journal', 0.01, 'A-B'), ...controls],
  }
}
