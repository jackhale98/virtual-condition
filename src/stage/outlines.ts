import type { Vec2 } from '../engine'

/** Moves every side of an outline out by the same distance, or in when it is negative. Its points run counterclockwise. */
export function offsetOutline(outline: readonly Vec2[], by: number): Vec2[] {
  const out = outline.map(([ax, ay], i): Vec2 => {
    const [bx, by_] = outline[(i + 1) % outline.length] as Vec2
    const length = Math.hypot(bx - ax, by_ - ay) || 1
    return [(by_ - ay) / length, -(bx - ax) / length]
  })
  return outline.map(([x, y], i) => {
    const [before, after] = [out.at(i - 1), out[i]] as [Vec2, Vec2]
    const reach = by / (1 + before[0] * after[0] + before[1] * after[1])
    return [x + reach * (before[0] + after[0]), y + reach * (before[1] + after[1])]
  })
}
