import * as THREE from 'three'
import type { Solid } from '../../src/stage/solids'

/** Volume from the surface alone. It is only right when the surface is closed and faces outward. */
export function volume({ body, section }: Solid): number {
  let sum = 0
  for (const g of section ? [body, section] : [body]) {
    const p = g.getAttribute('position')
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, i)
    for (let i = 0; i < p.count; i += 3) sum += at(i).dot(at(i + 1).cross(at(i + 2))) / 6
  }
  return sum
}
