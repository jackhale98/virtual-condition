import type { Vec2 } from '../engine'
import { circle, isRound, type Kit, openings, sections, slices } from '../parts/machines/kit'
import { textWidth, wavy, wrap } from './glyphs'
import type { Box } from './layout'

/** One view of a machine: a window on it, and everything in it that belongs to one group, drawn together. */
export type KitView = { window: Box; groups: { name: string; shapes: Vec2[][]; /** What is open in it. */ open: Vec2[][] }[]; mine: Vec2[][]; /** Where something runs on past the window. */ ends: Vec2[][] }
export type KitName = { lines: string[]; x: number; y: number; anchor: 'start' | 'end'; leader: readonly [Vec2, Vec2]; mine: boolean }

export type KitLayout = {
  text: number
  scale: number
  front: KitView
  above: KitView | undefined
  names: KitName[]
  breaks: Vec2[][]
  notes: { x: number; y: number; lines: string[] }
  /** Around everything that is written, and around the views. */
  boxes: Record<string, Box>
}

const [EDGE, ROW, GAP] = [14, 1.38, 16]
/** What is only there while it is being put together, or would look solid. */
const LEFT_OUT = ['mallet', 'water']
/** With less than this many pixels for each mm, the view from above is left out so that the other can be larger. The second is for one that has names of its own in it. */
const [LEAST, NAMED] = [1.05, 0.7]

/** The sheet of a machine that is made from pieces: cut open from the front, with what each thing is called and what the machine needs. */
export function layoutKit({ pieces, lying = [], turned = [], cased = [], sheet }: Kit, width: number, height: number): KitLayout {
  const text = Math.min(16, Math.max(12, Math.min(width / 34, height / 22)))
  const row = text * ROW
  const { front, above } = sheet
  const [wide, tall] = [front.u[1] - front.u[0], front.z[1] - front.z[0]]
  const deep = above ? above.v[1] - above.v[0] : 0

  // Names stand beside the view, on the side that they are nearer to.
  const most = Math.min(text * 8.6, width * 0.26)
  const centre = (front.u[0] + front.u[1]) / 2
  const words = sheet.names.map((n) => { const lines = wrap(n.text, most, text); return { ...n, mine: n.mine ?? false, above: n.above ?? false, lines, wide: Math.max(...lines.map((l) => textWidth(l, text))), left: n.at[0] < centre } })
  const column = (left: boolean) => Math.max(0, ...words.filter((n) => n.left === left).map((n) => n.wide + GAP))
  const [before, after] = [column(true), column(false)]

  // The notes go under the views, or beside them where the machine is tall. Whichever leaves it larger.
  const tries = [true, false].flatMap((both) => [false, true].map((beside) => {
    const room = beside ? Math.min(230, width * 0.36) : width - 2 * EDGE
    const notes = sheet.notes.map((n) => wrap(n, room, text))
    const rows = notes.flat().length * row + (notes.length - 1) * 5
    const across = width - 2 * EDGE - before - after - (beside ? room + GAP : 0)
    const up = height - 2 * EDGE - (beside ? 0 : rows + 10) - (both && above ? GAP : 0)
    const scale = Math.min(across / wide, up / (tall + (both ? deep : 0)), 4)
    return { both: both && above !== undefined, beside, notes, rows, room, scale, fits: !beside || rows <= height - 2 * EDGE }
  })).filter((t) => t.fits)
  const best = (list: typeof tries) => [...list].sort((a, b) => b.scale - a.scale)[0]
  const full = best(tries.filter((t) => t.both))
  const chosen = full && full.scale >= (words.some((n) => n.above) ? NAMED : LEAST) ? full : best(tries.filter((t) => !t.both))
  if (!chosen) throw new Error('This machine has no sheet')
  const { scale, both, beside, notes, rows, room } = chosen

  const used = before + scale * wide + after + (beside ? room + GAP : 0)
  const left = (width - used) / 2 + before
  const free = height - 2 * EDGE - (beside ? 0 : rows + 10) - scale * (tall + (both ? deep : 0)) - (both ? GAP : 0)
  const top = EDGE + free / 2
  const at = (u: number) => left + (u - front.u[0]) * scale
  const high: Box = { x: left, y: top, width: scale * wide, height: scale * deep }
  const low: Box = { x: left, y: both ? top + high.height + GAP : top, width: scale * wide, height: scale * tall }
  const up = (z: number) => low.y + (front.z[1] - z) * scale
  const back = (v: number) => high.y + ((above?.v[1] ?? 0) - v) * scale
  const rect = ([u0, u1]: Vec2, [z0, z1]: Vec2): Vec2[] => [[at(u0), up(z0)], [at(u1), up(z0)], [at(u1), up(z1)], [at(u0), up(z1)]]
  const inside = [...pieces.filter((p) => !LEFT_OUT.includes(p.moves)), ...lying, ...turned, ...cased, ...(sheet.also ?? [])]

  const groups = [...new Set(inside.map((p) => p.moves))]
  const drawn = (list: readonly Vec2[][]) => list.map((s) => s.map(([u, z]): Vec2 => [at(u), up(z)]))
  const cut = groups.map((name) => { const own = inside.filter((p) => p.moves === name); return { name, shapes: drawn(own.flatMap(sections)), open: drawn(own.flatMap(openings)) } })
  const ends = inside.flatMap((p) => ('outline' in p || 'casing' in p ? [] : slices(p)).flatMap(({ u: [u0, u1], z: [z0, z1] }) => front.u.flatMap((edge) => (u0 < edge && edge < u1 ? [wavy([at(edge), up(z0)], [at(edge), up(z1)])] : []))))
  const seen: KitView | undefined = both && above ? {
    window: high, ends: [],
    // What is higher covers what is lower.
    groups: inside.flatMap((p) => ('u' in p || 'outline' in p || 'casing' in p ? [] : [p])).filter((p) => p.from < above.z).sort((a, b) => a.to - b.to).map((p) => ({ name: p.moves, open: [], shapes: [(isRound(p.shape) ? circle(p.shape.at, p.shape.radius, 72) : p.shape).map(([u, v]): Vec2 => [at(u), back(v)])] })),
    mine: (above.mine ?? sheet.mine.slice(-1).map(({ u }) => circle([0, 0], (u[1] - u[0]) / 2, 72))).map((outline) => outline.map(([x, y]): Vec2 => [at(x), back(y)])),
  } : undefined

  // Names keep the order of what they point at, from the top down, and never touch.
  const names: KitName[] = []
  const heightOf = ({ at: [, k], above: over }: (typeof words)[number]) => (over ? back(k) : up(k))
  // Without the view from above there is nothing for its names to point at.
  const named = words.filter((n) => both || !n.above)
  const first = named.some((n) => n.above) ? high : low
  for (const side of [true, false]) {
    const list = named.filter((n) => n.left === side).sort((a, b) => heightOf(a) - heightOf(b))
    const total = list.reduce((sum, n) => sum + n.lines.length * row + 8, -8)
    // On a small sheet the names can be taller than the view. Then they start above it, and stay off the notes.
    let next = Math.max(EDGE / 2, first.y - Math.max(0, total - (low.y + low.height - first.y)))
    let rest = total
    for (const n of list) {
      const own = n.lines.length * row
      const wanted = heightOf(n) - own / 2
      const y = Math.max(next, Math.min(wanted, low.y + low.height - rest))
      const x = side ? low.x - GAP : low.x + low.width + GAP
      names.push({ lines: n.lines, x, y: y + text, anchor: side ? 'end' : 'start', leader: [[side ? x + 5 : x - 5, y + own / 2], [at(n.at[0]), heightOf(n)]], mine: n.mine })
      next = y + own + 8
      rest -= own + 8
    }
  }

  const lines = notes.flat()
  const note = beside ? { x: left + scale * wide + after + GAP, y: Math.max(EDGE, (height - rows) / 2) + text, lines } : { x: EDGE, y: height - EDGE - rows + text, lines }
  const nameBox = (n: KitName): Box => { const w = Math.max(...n.lines.map((l) => textWidth(l, text))); return { x: n.anchor === 'end' ? n.x - w : n.x, y: n.y - text, width: w, height: n.lines.length * row } }
  return {
    text, scale, names, notes: note, above: seen,
    front: { window: low, groups: cut, ends, mine: sheet.mine.map(({ u, z }) => rect(u, z)) },
    breaks: (sheet.breaks ?? []).map(({ z, u }) => wavy([at(u[0]), up(z)], [at(u[1]), up(z)])),
    boxes: {
      front: low, ...(both && { above: high }), notes: { x: note.x, y: note.y - text, width: Math.max(...lines.map((l) => textWidth(l, text))), height: lines.length * row },
      ...Object.fromEntries(names.map((n) => [n.lines.join(' '), nameBox(n)])),
    },
  }
}
export const LINE = ROW
