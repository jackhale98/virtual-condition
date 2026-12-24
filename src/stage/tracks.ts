const ease = (u: number) => u * u * (3 - 2 * u)

/** Keeps a list of (time, value) keys for each thing that moves, and eases between them. */
export function makeTracks<K extends string>(start: Readonly<Record<K, number>>) {
  const keys = Object.fromEntries(Object.entries<number>(start).map(([k, v]) => [k, [[0, v]]])) as Record<K, [number, number, ('even')?][]>
  const last = (track: K) => keys[track].at(-1)?.[1] ?? 0
  return {
    go(track: K, from: number, seconds: number, to: number) {
      keys[track].push([from, last(track)], [from + seconds, to])
    },
    /** The same at one speed all the way, for what runs like a clock. */
    steady(track: K, from: number, seconds: number, to: number) {
      keys[track].push([from, last(track)], [from + seconds, to, 'even'])
    },
    jump(track: K, at: number, to: number) {
      keys[track].push([at, last(track)], [at, to])
    },
    at(track: K, t: number): number {
      const list = keys[track]
      const next = list.findIndex(([time]) => time > t)
      if (next < 0) return last(track)
      const [[t0, v0], [t1, v1, even]] = [list[next - 1] ?? [0, 0], list[next] ?? [0, 0]]
      const u = (t - t0) / (t1 - t0)
      return v0 === v1 ? v0 : v0 + (v1 - v0) * (even ? u : ease(u))
    },
  }
}

/** The value set most recently. A change at the very moment a step ends belongs to the next step. */
export function latest<T>(list: readonly (readonly [number, T])[], time: number): T {
  const found = list.filter(([at]) => at < time).at(-1) ?? list[0]
  if (!found) throw new Error('The timeline has no start')
  return found[1]
}
