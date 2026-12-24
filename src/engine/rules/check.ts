import type { Part } from '../model/types'
import { rules } from './library'
import type { Able, RuleHit } from './types'

/**
 * Every problem found on the drawing, in the order the rules are listed. A drawing with any hit must
 * not pass. "Cannot be judged yet" is only reported when nothing is actually wrong.
 */
export function checkDrawing(part: Part, able: Able = {}): RuleHit[] {
  const hits = rules.flatMap(({ id, kind, message, find }) => find(part, able).map((f) => ({ ...f, rule: id, kind, message })))
  const mistakes = hits.filter((h) => h.kind !== 'unsupported')
  return mistakes.length ? mistakes : hits
}
