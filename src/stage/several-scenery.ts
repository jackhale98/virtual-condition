import type { Vec2 } from '../engine'
import type { Paint, Scenery } from './scenery'
import type { Cut } from './solids'

/** Which of several things is on the bench, and how it stands. */
export type Shown<L> = { [K in keyof L]: { on: K; look: L[K] } }[keyof L]
/** Whatever is never shown can be left out. */
export type Each<L> = { readonly [K in keyof L]?: Scenery<L[K]> | undefined }

/**
 * Several things that take turns on one bench, such as each of the player's parts by itself and then all of them
 * together. Each is a scenery of its own, and knows nothing of the others.
 */
export class SeveralScenery<L> implements Scenery<Shown<L>> {
  readonly objects
  private now: keyof L

  constructor(private readonly each: Each<L>, first: keyof L) {
    this.objects = this.all().flatMap((s) => [...s.objects])
    this.now = first
  }

  private all(): Scenery<L[keyof L]>[] { return Object.values<Scenery<L[keyof L]> | undefined>(this.each).flatMap((s) => (s ? [s] : [])) }
  private of(on: keyof L): Scenery<L[keyof L]> {
    const own = this.each[on] as Scenery<L[keyof L]> | undefined
    if (!own) throw new Error(`There is no ${String(on)} on this bench`)
    return own
  }

  get room() { return this.of(this.now).room }
  cut({ on, look }: Shown<L>): Cut | undefined { return this.of(on).cut(look) }
  front({ on, look }: Shown<L>): Vec2 | undefined { return this.of(on).front?.(look) }

  build({ on, look }: Shown<L>, paint: Paint): void {
    this.now = on
    const own = this.of(on)
    // The one that is there hides whatever it does not need by itself.
    for (const scenery of this.all()) for (const object of scenery.objects) object.visible = scenery === own
    own.build(look, paint)
  }
}
