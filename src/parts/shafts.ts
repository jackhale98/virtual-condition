import type { Control, Part, SizeLimits } from '../engine'
import { totalRunout } from './callouts'

/** A shaft that turns in two bearings, with one wider roller between them. */
export function shaftInBearings({ id, size, controls }: { id: string; size: SizeLimits; controls: Control[] }): Part {
  const journal = { size: { min: 19.98, max: 20 }, length: 15 }
  return {
    id,
    features: [
      { kind: 'turned', id: 'left-journal', ...journal },
      { kind: 'turned', id: 'right-journal', ...journal },
      { kind: 'turned', id: 'roller', size, length: 80 },
    ],
    datumFeatures: [
      { letter: 'A', feature: 'left-journal', attach: 'size' },
      { letter: 'B', feature: 'right-journal', attach: 'size' },
    ],
    seating: ['A-B'],
    controls: [totalRunout('left-journal', 0.01, 'A-B'), totalRunout('right-journal', 0.01, 'A-B'), ...controls],
  }
}
