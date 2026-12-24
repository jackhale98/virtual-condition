import type { Part } from '../model/types'

/**
 * Why a drawing is sent back.
 * - standard: the callout is not allowed by the standard.
 * - incomplete: each callout is allowed, but the drawing does not control everything the part needs.
 * - input: the numbers cannot be used.
 * - unsupported: may be good practice, but this game cannot judge it yet. Never tell the player it is wrong.
 */
export type RuleKind = 'standard' | 'incomplete' | 'input' | 'unsupported'

export type Clause = {
  edition: 'ASME-Y14.5-2018'
  number: string | null
  /** Only the project owner sets 'confirmed', after checking their copy of the standard. */
  status: 'unconfirmed' | 'proposed' | 'confirmed'
  confirmedBy?: string
}

/** `detail` is a sentence about this case, shown after the rule's own message. */
export type Finding = { control?: string; feature?: string; datum?: string; detail?: string }

/** What the puzzle can work out about a drawing, beyond what every puzzle can. */
export type Able = {
  /** What a hole does when its frame names the three flat datums in another order than the part seats in. */
  anyOrder?: boolean
  /** What a hole does when its frame names the side behind the one that the part seats against. */
  anySide?: boolean
}

export type Rule = {
  id: string
  kind: RuleKind
  /** Plain words, written for this project. Never quoted from the standard. */
  message: string
  clause: Clause
  find: (part: Part, able: Able) => Finding[]
  /** Run as tests. A valid example must pass every rule, not only this one. */
  examples: { valid: Part[]; invalid: Part[] }
}

export type RuleHit = Finding & { rule: string; kind: RuleKind; message: string }

export const unconfirmed: Clause = { edition: 'ASME-Y14.5-2018', number: null, status: 'unconfirmed' }
