import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Layer, Vec2 } from '../engine'
import { openingsIn, outlineOf } from '../parts/built'
import { lieDown, type SlabBody } from './slab-shape'
import { type Cut, curvedPlate, offsetOutline, type Solid, strips } from './solids'
import { RIGHT } from './view'

/*
 * A part made from pieces that lies on its back, so that the face it seats on can be seen. Heights here are above
 * its back, and its length goes across the view.
 */

export type Pieces = NonNullable<SlabBody['pieces']>

/** How wide a strip is that is bent as one flat piece, and how far apart the points on an outline are, in mm. Narrower strips look the same, and are slow to bend. */
const [STRIP, STEP] = [16, 6]

type Outlines = readonly { top: readonly Vec2[]; under?: readonly Vec2[] | undefined }[]

/** The part as one flat solid. `outlines` replaces those of its layers, each away from the face and at the face. */
export function lying(pieces: Pieces, thickness: number, cut?: Cut, outlines?: Outlines): Solid {
  const { layers, openings: all } = pieces
  const place = lieDown(pieces)
  const made = layers.flatMap((layer: Layer, i): Solid[] => {
    const openings = openingsIn(layer, all)
    const top = outlines?.[i]?.top ?? outlineOf(layer).map(place)
    const under = outlines?.[i]?.under
    // Where an opening ends inside the layer, that is one piece on another.
    const levels = [...new Set([layer.from, layer.to, ...openings.flatMap((o) => [o.from, o.to]).filter((z) => z > layer.from && z < layer.to)])].sort((a, b) => a - b)
    const at = (z: number) => (under ? top.map((p, n): Vec2 => { const q = under[n] ?? p; const k = (z - layer.from) / (layer.to - layer.from); return [q[0] + (p[0] - q[0]) * k, q[1] + (p[1] - q[1]) * k] }) : top)
    return levels.slice(1).map((to, n) => {
      const from = levels[n] as number
      const holes = openings.filter((o) => o.from <= from && o.to >= to).map((o) => { const c = place(o.at); return { top: c, bottom: c, radius: o.radius } })
      return curvedPlate(at(from), thickness - to, to - from, { holes, cut, ...(under && { under: at(to) }) })
    })
  })
  const sections = made.flatMap((m) => m.section ?? [])
  return { body: mergeGeometries(made.map((m) => m.body)), ...(sections.length && { section: mergeGeometries(sections) }) }
}

/** The same solid in narrow strips across the view, ready to be bent. */
export function flexible(body: Pieces, thickness: number, cut?: Cut): Solid {
  const flat = lying(body, thickness, cut)
  return { body: strips(flat.body, STRIP), ...(flat.section && { section: strips(flat.section, STRIP) }) }
}

/** Bends a flat solid. `to` says how high something at `u` across the view goes that was at height `z`. */
export function bent({ body, section }: Solid, to: (u: number, z: number) => number): Solid {
  const bend = (g: THREE.BufferGeometry) => {
    const [position, normal] = [g.getAttribute('position').clone(), g.getAttribute('normal').clone()]
    for (let i = 0; i < position.count; i++) {
      const [u, z] = [position.getX(i) * RIGHT[0] + position.getY(i) * RIGHT[1], position.getZ(i)]
      const facing = normal.getZ(i)
      if (Math.abs(facing) > 0.9) {
        const slope = to(u + 0.5, z) - to(u - 0.5, z)
        const long = Math.sign(facing) / Math.hypot(1, slope)
        normal.setXYZ(i, -slope * RIGHT[0] * long, -slope * RIGHT[1] * long, long)
      }
      position.setZ(i, to(u, z))
    }
    const made = new THREE.BufferGeometry()
    made.setAttribute('position', position)
    made.setAttribute('normal', normal)
    return made
  }
  return { body: bend(body), ...(section && { section: bend(section) }) }
}

/** Points along the widest outline of the part, close enough together to follow a bent face. `by` moves them out. */
export function edgeOf(pieces: Pieces, by = 0): Vec2[] {
  const [base] = pieces.layers
  const outline = base ? offsetOutline(outlineOf(base).map(lieDown(pieces)), by) : []
  return outline.flatMap((a, i): Vec2[] => {
    const b = outline[(i + 1) % outline.length] as Vec2
    const parts = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP))
    return Array.from({ length: parts }, (_, n): Vec2 => [a[0] + ((b[0] - a[0]) * n) / parts, a[1] + ((b[1] - a[1]) * n) / parts])
  })
}
