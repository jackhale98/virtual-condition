import type { Feature, SizeLimits } from '../../model/types'
import { located, plate } from '../examples'
import { type Rule, unconfirmed } from '../types'

const inOrder = (limits: SizeLimits | undefined) => !limits || (limits.min > 0 && limits.min < limits.max)

const limitsOn = (f: Feature): (SizeLimits | undefined)[] =>
  // A thread is named by one size. Its class says how far that may vary.
  f.kind === 'cylinders' ? [...(f.thread ? [] : [f.size]), f.height] : f.kind === 'turned' ? [f.size, f.length] : []

export const sizeLimitsInOrder: Rule = {
  id: 'size-limits-in-order',
  kind: 'input',
  message: 'The lower size limit must be smaller than the upper one.',
  clause: unconfirmed,
  find: ({ features, thickness }) => [
    ...features.filter((f) => !limitsOn(f).every(inOrder)).map((f) => ({ feature: f.id })),
    ...(inOrder(thickness) ? [] : [{ detail: 'Look at the thickness.' }]),
  ],
  examples: {
    valid: [plate([located], { size: { min: 10, max: 10.1 } })],
    invalid: [plate([located], { size: { min: 10.5, max: 10.3 } }), plate([located], { size: { min: 10.3, max: 10.3 } })],
  },
}
