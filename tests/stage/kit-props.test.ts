import { expect, it } from 'vitest'
import { flatSolid } from '../../src/stage/machines/kit-props'

const lamp = (v: number) => ({ moves: 'lamp', outline: [[-4, 10], [4, 10], [4, 13], [-4, 13]] as [number, number][], v, color: '' })

it('takes a flat shape away with whatever it is on, once the machine is cut open', () => {
  // On the front of a lid, nearer to the viewer than the cut.
  expect(flatSolid(lamp(-40), false)).toBeDefined()
  expect(flatSolid(lamp(-40), true)).toBeUndefined()
  // A flame stands behind the cut, and is seen in both.
  expect(flatSolid(lamp(5), false)).toBeDefined()
  expect(flatSolid(lamp(5), true)).toBeDefined()
})
