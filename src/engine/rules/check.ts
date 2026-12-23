import type { Part } from '../model/types'
import { rules } from './library'
import type { RuleHit } from './types'

/** Every problem found on the drawing, in the order the rules are listed. */
export function checkDrawing(part: Part): RuleHit[] {
  return rules.flatMap(({ id, kind, message, find }) => find(part).map((f) => ({ ...f, rule: id, kind, message })))
}
