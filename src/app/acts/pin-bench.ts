import { type PinLook, PinScenery } from '../../stage/pin-scenery'
import type { Director } from './director'
import type { PinScene } from './types'

/** A pin on its own, as bent as its size lets it be. Only the handbook shows one, and it needs no lens. */
export const pinDirector: Director<PinScene, PinLook> = {
  scenery: () => new PinScenery(),
  spots: () => [],
  moment({ size, plan: { largest, factor } }, phase) {
    // Shown = largest + factor × (actual − largest), as everywhere else.
    const shrunk = factor * (largest - size)
    return {
      look: { radius: (largest - shrunk) / 2, bend: shrunk, angle: 1.1 + 0.5 * phase, envelope: largest / 2 },
      view: 0, spot: () => undefined, lens: () => undefined, tie: () => undefined,
    }
  },
}
