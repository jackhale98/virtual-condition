import { requirePlayable } from '../model/lookup'
import type { FeatureState, Part, Problem } from '../model/types'
import { inspector } from './inspect'
import { prepareCheck } from './requirements'

/** One made part held against one drawing: whether inspection passes it, and whether it would do its job. */
export type Trial = { passes: boolean; works: boolean }

/** What can be wrong with a drawing that nothing is missing from: it lets through a part that fails, or turns down one that works. */
export type Fault = 'unsafe' | 'wasteful'

/** Whether one part proves that a drawing has this fault. */
export const shows = ({ passes, works }: Trial, fault: Fault): boolean => (fault === 'unsafe' ? passes && !works : works && !passes)

/** Whether a part works depends on what it has to do, never on the drawing it is held against. */
export function createTrial({ parts, player, also, reference, requirements }: Problem): (drawing: Part, state: FeatureState) => Trial {
  const [feature, ...others] = player.features
  if (others.length || also?.length) throw new Error('A part can only be tried where the player controls one feature')
  requirePlayable(reference, feature)
  const all = new Map([...parts.filter((p) => p.id !== player.part), reference].map((p) => [p.id, p]))
  const checks = requirements.map((r) => prepareCheck(r, all))
  return (drawing, state) => ({ passes: inspector(drawing, feature)(state), works: checks.every((c) => c.works(state)) })
}
