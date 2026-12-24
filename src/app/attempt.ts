import type { SizeLimits } from '../engine'
import type { Answer, FrameName, FrameSpec } from '../puzzle/schema'

export type { FrameName, FrameSpec }
export type Attach = NonNullable<FrameSpec['attach']>

export type History = {
  past: Answer[]
  present: Answer
  future: Answer[]
  /** Changes made in the same gesture, such as one drag of a slider, are undone together. */
  gesture?: string
}

export type Change =
  | { type: 'count'; value: number | undefined }
  | { type: 'size'; value: SizeLimits; gesture?: string }
  | { type: 'place'; frame: FrameName; attach: Attach }
  | { type: 'edit'; frame: FrameName; set: { [K in keyof FrameSpec]?: FrameSpec[K] | undefined }; gesture?: string }
  | { type: 'remove'; frame: FrameName }
  | { type: 'replace'; answer: Answer }
  | { type: 'undo' }
  | { type: 'redo' }
  /** Ends the current gesture, so that the next change can be undone on its own. */
  | { type: 'settle' }

/** The datums with another letter in one box. A letter that is in another box already changes places with it, so none is ever there twice. */
export const swapped = (datums: FrameSpec['datums'], index: number, letter: string): FrameSpec['datums'] => {
  const [old, other] = [datums[index], datums.findIndex((d) => d.letter === letter)]
  return datums.map((d, i) => (i === index ? { letter } : i === other && old ? { letter: old.letter } : d))
}

/** A new frame holds a middling value and nothing else, so every choice is left to the player. */
const blankFrame: FrameSpec = { value: 0.5, datums: [], diameter: false }

const tidy = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T

export const start = (answer: Answer): History => ({ past: [], present: tidy(answer), future: [] })

function next(present: Answer, change: Exclude<Change, { type: 'undo' | 'redo' | 'settle' }>): Answer {
  switch (change.type) {
    case 'count': return tidy({ ...present, count: change.value })
    case 'size': return { ...present, size: change.value }
    case 'place': return { ...present, [change.frame]: { ...(present[change.frame] ?? blankFrame), attach: change.attach } }
    case 'edit': {
      const frame = present[change.frame]
      return frame ? { ...present, [change.frame]: tidy({ ...frame, ...change.set }) } : present
    }
    case 'remove': return tidy({ ...present, [change.frame]: undefined })
    case 'replace': return tidy(change.answer)
  }
}

export const same = (a: Answer, b: Answer): boolean => a === b || canonical(a) === canonical(b)

const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)

export function change(history: History, action: Change): History {
  const { past, present, future } = history
  if (action.type === 'undo') {
    const previous = past.at(-1)
    return previous ? { past: past.slice(0, -1), present: previous, future: [present, ...future] } : history
  }
  if (action.type === 'redo') {
    const [following, ...rest] = future
    return following ? { past: [...past, present], present: following, future: rest } : history
  }
  if (action.type === 'settle') return { past, present, future }
  const answer = next(present, action)
  if (same(answer, present)) return history
  const gesture = action.type === 'edit' || action.type === 'size' ? action.gesture : undefined
  const continues = gesture !== undefined && gesture === history.gesture
  return { past: continues ? past : [...past, present], present: answer, future: [], ...(gesture !== undefined && { gesture }) }
}
