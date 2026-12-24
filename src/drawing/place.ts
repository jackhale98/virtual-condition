import type { Vec2 } from '../engine'
import type { Box } from './layout'
import { passes, SHORT, together } from './leaders'

/*
 * Finds a place for every callout on a sheet by itself, so that a new part needs no layout of its own. Each
 * callout goes as near as it can to what it points at, clear of the views and of the other callouts.
 */

/** What a leader may end on: a circle, or a straight edge that is approached from outside. */
export type Target = { center: Vec2; radius: number } | { from: Vec2; to: Vec2; out: Vec2 }

export type Block = {
  name: string
  width: number
  height: number
  /** How far down the first row's middle is, where a leader leaves the side. */
  row: number
  /** How wide that row is, if a leader may only leave from the two ends of it. */
  words?: number
  /** Without one, there is no leader and the callout goes near `near`. */
  target?: Target
  near?: Vec2
  /** The hole that it is for, if that does not have the same name. */
  hole?: string
}

/** Views and the lines between them and their dimensions can be crossed by a leader but not covered, and `words` can be neither. */
export type Room = { width: number; height: number; views: readonly Box[]; lines: readonly Box[]; words: readonly Box[]; holes: readonly { of: string; center: Vec2; radius: number }[]; /** Leaders that are there already. */ paths?: readonly (readonly Vec2[])[] }
/** `clean`: no leader crosses a hole, or a view, that it is not for. `strict`: no hole. `loose`: only where there is no other way. */
export type Tidy = 'clean' | 'strict' | 'loose'
export type Placed = { at: Record<string, Vec2>; leads: Record<string, Vec2[]> }

const GAP = 13
const STEP = 9
/** Leaders this close for a while can be told apart, but a way that is this much longer for each pixel of it is better. */
const [CLOSE, BESIDE] = [34, 0.8]
/** Added to the length of a leader that may not be drawn at all. */
const NEVER = 10000
/**
 * The spots tried for each callout: the nearest few in each direction from what it is for. If another leader already comes
 * in from one side, every spot on that side is as bad as the nearest, so more of them would not help.
 */
const [SECTORS, EACH] = [12, 26]
/** A sheet this full of views and callouts never has room for all of them, so there is no need to look. */
const FULL = 0.8
const overlap = (a: Box, b: Box, gap: number) => a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap

/** Whether a straight line passes through the inside of a box. It is asked a great many times, so it makes nothing new. */
export function through(a: Vec2, b: Vec2, box: Box): boolean {
  let low = 0
  let high = 1
  for (let k: 0 | 1 = 0; ; k = 1) {
    const from = k ? box.y : box.x
    const to = from + (k ? box.height : box.width)
    const start = a[k]
    const d = b[k] - start
    if (Math.abs(d) < 1e-9) {
      if (start <= from || start >= to) return false
    } else {
      const t0 = (from - start) / d
      const t1 = (to - start) / d
      low = Math.max(low, Math.min(t0, t1))
      high = Math.min(high, Math.max(t0, t1))
      if (high - low <= 1e-6) return false
    }
    if (k) return true
  }
}
/** Whether a leader passes through the inside of a box. */
export function crosses(path: readonly Vec2[], box: Box): boolean {
  for (let i = 1; i < path.length; i++) if (through(path[i - 1] as Vec2, path[i] as Vec2, box)) return true
  return false
}
const lengthOf = (path: readonly Vec2[]) => path.slice(1).reduce((sum, [x, y], i) => { const [px, py] = path[i] as Vec2; return sum + Math.hypot(x - px, y - py) }, 0)

/** Where a leader may come down along a straight edge, the best first. */
const ALONG = [0.5, 0.25, 0.75, 0.08, 0.92]
const on = ({ from, to }: { from: Vec2; to: Vec2 }, u: number): Vec2 => [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u]

/** The ways a leader can leave a callout at `x`, `y` and reach what it is for. */
function waysFrom({ width, height, row, words, target }: Block, [x, y]: Vec2): Vec2[][] {
  if (!target) return []
  const [left, right, middleRow] = [x, x + (words ?? width), y + row]
  // Out at one end of a row, and perhaps along the callout first. Or out of the top or the bottom of a frame.
  const exits: Vec2[][] = [
    ...[13, 34].flatMap((out): Vec2[][] => [[[left, middleRow], [x - out, middleRow]], [[right, middleRow], [x + width + out, middleRow]]]),
    ...(height > 40 ? [[[left, middleRow], [x - 13, middleRow], [x - 13, y + height + 6]], [[right, middleRow], [x + width + 13, middleRow], [x + width + 13, y + height + 6]]] as Vec2[][] : []),
    ...(words === undefined ? [14, width / 2, width - 14].flatMap((by): Vec2[][] => [[[x + by, y + height], [x + by, y + height + 8]], [[x + by, y], [x + by, y - 8]]]) : []),
  ]
  const own: Box = { x, y, width, height }
  return exits.flatMap((path): Vec2[][] => {
    const bend = path.at(-1) as Vec2
    const ends: Vec2[] = 'center' in target
      ? [0, 24, -24, 48, -48].map((turn): Vec2 => {
          const angle = Math.atan2(bend[1] - target.center[1], bend[0] - target.center[0]) + (turn * Math.PI) / 180
          return [target.center[0] + target.radius * Math.cos(angle), target.center[1] + target.radius * Math.sin(angle)]
        })
      : ALONG.map((u) => on(target, u))
    return ends.flatMap((end): Vec2[][] => {
      if ('out' in target && (bend[0] - end[0]) * target.out[0] + (bend[1] - end[1]) * target.out[1] < 9) return []
      return through(bend, end, own) ? [] : [[...path, end]]
    })
  })
}

/** No leader from a callout here can be shorter than this. */
function nearest({ x, y, width, height }: Box, { target, near }: Block): number {
  const away = ([px, py]: Vec2) => Math.hypot(Math.max(x - px, 0, px - x - width), Math.max(y - py, 0, py - y - height))
  if (near) return Math.hypot(x + width / 2 - near[0], y + height / 2 - near[1])
  if (!target) return 0
  return 'center' in target ? Math.max(0, away(target.center) - target.radius) : Math.min(...ALONG.map((u) => away(on(target, u))))
}

type Spot = { at: Vec2; least: number }
/** The first few of these in each direction. They stay in the same order. */
function around(spots: readonly Spot[], { width, height, target }: Block): readonly Spot[] {
  if (!target) return spots.slice(0, 1)
  const [x, y] = 'center' in target ? target.center : on(target, 0.5)
  const taken = new Array<number>(SECTORS).fill(0)
  return spots.filter(({ at }) => {
    const sector = Math.floor(((Math.atan2(at[1] + height / 2 - y, at[0] + width / 2 - x) + Math.PI) / (2 * Math.PI)) * SECTORS) % SECTORS
    const n = (taken[sector] ?? 0) + 1
    taken[sector] = n
    return n <= EACH
  })
}

/** What is wrong with a leader, on top of how long it is. */
function trouble(path: readonly Vec2[], hole: string, room: Room, callouts: readonly Box[], tidy: Tidy): number {
  const end = path.at(-1)
  if (!end || path.some(([x, y]) => x < 3 || y < 3 || x > room.width - 3 || y > room.height - 3)) return NEVER
  if (callouts.some((b) => crosses(path, b)) || room.words.some((b) => crosses(path, b))) return NEVER
  const holes = room.holes.filter((h) => h.of !== hole && path.slice(1).some((to, i) => passes(path[i] as Vec2, to, h.center) < h.radius)).length
  if (tidy !== 'loose' && holes) return NEVER
  // Across a view that it does not end in, a leader would read as one of its lines.
  const over = (areas: readonly Box[]) => areas.filter((v) => (end[0] < v.x - 1 || end[0] > v.x + v.width + 1 || end[1] < v.y - 1 || end[1] > v.y + v.height + 1) && crosses(path, v)).length
  const other = over(room.views)
  return tidy === 'clean' && other ? NEVER : 170 * (other + over(room.lines)) + 450 * holes
}

/** Places the callouts in this order, or gives up if one of them has no room. `cost` is lower for a tidier sheet. */
function inOrder(blocks: readonly Block[], room: Room, tidy: Tidy): (Placed & { cost: number }) | undefined {
  const boxes: Record<string, Box> = {}
  const leads: Record<string, Vec2[]> = {}
  let total = 0
  for (const block of blocks) {
    const { name, width, height } = block
    const [callouts, paths] = [Object.values(boxes), [...(room.paths ?? []), ...Object.values(leads)]]
    const taken = [...room.views, ...room.lines, ...room.words, ...callouts]
    const spots: Spot[] = []
    for (let y = 4; y <= room.height - height - 4; y += STEP) {
      for (let x = 4; x <= room.width - width - 4; x += STEP) {
        const box = { x, y, width, height }
        if (taken.some((b) => overlap(box, b, GAP)) || paths.some((p) => crosses(p, { x: x - 6, y: y - 6, width: width + 12, height: height + 12 }))) continue
        spots.push({ at: [x, y], least: nearest(box, block) })
      }
    }
    let best: { at: Vec2; cost: number; way: Vec2[] | undefined } | undefined
    for (const { at, least } of around(spots.sort((a, b) => a.least - b.least), block)) {
      if (best && least >= best.cost) break
      if (!block.target) { best = { at, cost: least, way: undefined }; break }
      const own = { x: at[0], y: at[1], width, height }
      for (const way of waysFrom(block, at)) {
        const long = lengthOf(way)
        if (best && long >= best.cost) continue
        const straight = long + trouble(way, block.hole ?? name, room, [...callouts, own], tidy) + 260 * paths.filter((p) => meets(way, p)).length
        if (straight >= (best?.cost ?? NEVER) || paths.some((p) => together(way, p) > SHORT)) continue
        const sum = straight + BESIDE * paths.reduce((all, p) => all + Math.max(0, together(way, p, CLOSE) - SHORT), 0)
        if (sum < (best?.cost ?? NEVER)) best = { at, cost: sum, way }
      }
    }
    if (!best) return undefined
    total += best.cost
    boxes[name] = { x: best.at[0], y: best.at[1], width, height }
    if (best.way) leads[name] = best.way
  }
  return { cost: total, leads, at: Object.fromEntries(Object.entries(boxes).map(([n, b]) => [n, [b.x, b.y] as Vec2])) }
}

/** Whether two leaders cross. */
function meets(a: readonly Vec2[], b: readonly Vec2[]): boolean {
  const side = ([ax, ay]: Vec2, [bx, by]: Vec2, [cx, cy]: Vec2) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax))
  return a.slice(1).some((a1, i) => {
    const a0 = a[i] as Vec2
    return b.slice(1).some((b1, k) => {
      const b0 = b[k] as Vec2
      return side(a0, a1, b0) !== side(a0, a1, b1) && side(b0, b1, a0) !== side(b0, b1, a1)
    })
  })
}

const known = new Map<string, (Placed & { cost: number }) | undefined>()

/** A place for every callout with leaders that are easy to tell apart, or nothing if they do not all fit. The same question gets the same answer at once. */
export function placeBlocks(blocks: readonly Block[], room: Room, tidy: Tidy): (Placed & { cost: number }) | undefined {
  const key = JSON.stringify([blocks, room, tidy])
  if (!known.has(key)) {
    if (known.size > 400) known.clear()
    known.set(key, findPlaces(blocks, room, tidy))
  }
  return known.get(key)
}

function findPlaces(blocks: readonly Block[], room: Room, tidy: Tidy): (Placed & { cost: number }) | undefined {
  const area = (list: readonly { width: number; height: number }[]) => list.reduce((sum, b) => sum + (b.width + GAP) * (b.height + GAP), 0)
  if (area(blocks) + area(room.views) + area(room.lines) + area(room.words) > FULL * room.width * room.height) return undefined
  // The first of these that has room for all is nearly always as good as any other, and the sheet is drawn while the player waits.
  const orders = [blocks, [...blocks].sort((a, b) => b.width * b.height - a.width * a.height), [...blocks].reverse()]
  for (const order of orders) {
    const found = inOrder(order, room, tidy)
    if (found) return found
  }
  return undefined
}
