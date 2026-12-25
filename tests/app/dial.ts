import * as THREE from 'three'
import type { Scenery } from '../../src/stage/scenery'

/** Builds one moment as the stage would, then measures from the point of the dial straight down to the part as it is drawn. The part is the first thing on the bench, and the dial the last. */
export function gapUnderDial<L>(scenery: Scenery<L>, look: L): number | undefined {
  scenery.build(look, () => undefined)
  const [part, dial] = [scenery.objects[0], scenery.objects.at(-1)]
  const point = dial?.getObjectByName('point')
  if (!part || !dial?.visible || !point) return undefined
  for (const o of [part, dial]) o.updateMatrixWorld(true)
  const at = new THREE.Box3().setFromObject(point, true)
  const middle = at.getCenter(new THREE.Vector3())
  const hit = new THREE.Raycaster(new THREE.Vector3(middle.x, middle.y, 200), new THREE.Vector3(0, 0, -1)).intersectObject(part, true).find((h) => h.object.name !== 'chalk')
  return hit ? at.min.z - hit.point.z : undefined
}
