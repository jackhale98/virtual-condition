import * as THREE from 'three'
import type { rotorDirector } from '../../src/app/acts/rotor-bench'
import type { RotorLook } from '../../src/stage/rotor-scenery'

/** Builds one moment as the stage would, then measures from the point of the dial straight down to the shaft as it is drawn. */
export function gapUnderDial(scenery: ReturnType<typeof rotorDirector.scenery>, look: RotorLook): number | undefined {
  scenery.build(look, () => undefined)
  const [shaft, dial] = [scenery.objects[0], scenery.objects.at(-1)]
  const point = dial?.getObjectByName('point')
  if (!shaft || !dial?.visible || !point) return undefined
  for (const o of [shaft, dial]) o.updateMatrixWorld(true)
  const at = new THREE.Box3().setFromObject(point, true)
  const middle = at.getCenter(new THREE.Vector3())
  const hit = new THREE.Raycaster(new THREE.Vector3(middle.x, middle.y, 200), new THREE.Vector3(0, 0, -1)).intersectObject(shaft, true).find((h) => h.object.name !== 'chalk')
  return hit ? at.min.z - hit.point.z : undefined
}
