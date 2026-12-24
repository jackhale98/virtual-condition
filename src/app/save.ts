import { z } from 'zod'
import type { Puzzle } from '../puzzle/load'
import { asWritten, drawnOn, featuresOf } from '../puzzle/answers'
import { type Answer, answer as answerInFile, type Drawn } from '../puzzle/schema'

/** A puzzle file writes a size as [min, max], but an answer in play holds it by name. */
const one = answerInFile.extend({ size: z.object({ min: z.number(), max: z.number() }).optional() })
/** Where a puzzle has several features for the player, there is one for each of them, by its name. */
const answer = z.union([one, z.record(z.string(), one)])

/** What the player says of each shop's drawing, by its name, and the part on the bench that shows it. */
const order = z.record(z.string(), z.object({ claim: z.enum(['order', 'unsafe', 'wasteful']), made: z.record(z.string(), z.number()).optional() }))

const attempt = z.object({
  answer,
  outcome: z.enum(['sent-back', 'jams', 'wasteful', 'solved']),
  margin: z.number().optional(),
  score: z.number().optional(),
  order: order.optional().catch(undefined),
  /** Whether what was said about the other shops was right as well. */
  proven: z.boolean().optional(),
})
const progress = z.object({ draft: answer, tries: z.array(attempt), solved: z.boolean(), order: order.optional().catch(undefined) })

export type Order = z.output<typeof order>
type Kept = z.output<typeof progress>
/** One drawing the player released, and what came of it. */
export type Try = Omit<Kept['tries'][number], 'answer'> & { answer: Drawn }
export type Progress = Omit<Kept, 'draft' | 'tries'> & { draft: Drawn; tries: Try[] }
/** `read` lists the handbook pages the player has opened. */
export type Save = { version: 1; puzzles: Record<string, Kept>; read: string[] }

export const emptySave: Save = { version: 1, puzzles: {}, read: [] }

/**
 * Reads saved progress without ever throwing. `keep` means the text came from a newer version of the
 * game and must not be overwritten. When the format changes, raise the version and convert old saves
 * here, with a test for each old version.
 */
export function readSave(text: string | null): { save: Save; keep: boolean } {
  let found: unknown
  try {
    found = JSON.parse(text ?? 'null')
  } catch {
    found = null
  }
  const file = z.object({ version: z.number(), puzzles: z.record(z.string(), z.unknown()), read: z.array(z.string()).catch([]) }).safeParse(found)
  if (!file.success) return { save: emptySave, keep: false }
  if (file.data.version > 1) return { save: emptySave, keep: true }
  const puzzles = Object.entries(file.data.puzzles).flatMap(([id, value]) => {
    const read = progress.safeParse(value)
    return read.success ? [[id, read.data] as const] : []
  })
  return { save: { version: 1, puzzles: Object.fromEntries(puzzles), read: file.data.read }, keep: false }
}

export const writeSave = (save: Save): string => JSON.stringify(save)

const KEY = 'virtual-condition'

/** How far the player is with a puzzle, or where it starts: a blank callout, or what a colleague has drawn. */
export function progressIn(save: Save, { id, startsFrom = {}, problem }: Saved): Progress {
  const features = featuresOf(problem)
  const kept = save.puzzles[id]
  const on = (written: Answer | Drawn) => drawnOn(features, written)
  try {
    if (kept) return { ...kept, draft: on(kept.draft), tries: kept.tries.map((t) => ({ ...t, answer: on(t.answer) })) }
  } catch {
    // It was drawn on features that this puzzle no longer has.
  }
  return { draft: on(startsFrom), tries: [], solved: false }
}

type Saved = Pick<Puzzle, 'id' | 'startsFrom'> & { problem: Pick<Puzzle['problem'], 'player' | 'also'> }

/** The save with this in it. */
export function withProgress(save: Save, { id, problem }: Saved, { draft, tries, ...rest }: Progress): Save {
  const features = featuresOf(problem)
  const kept: Kept = { ...rest, draft: asWritten(features, draft), tries: tries.map((t) => ({ ...t, answer: asWritten(features, t.answer) })) }
  return { ...save, puzzles: { ...save.puzzles, [id]: kept } }
}

/** Browser storage can be missing or full. The game still works then, without saving. */
export function loadProgress(puzzle: Saved): Progress {
  try {
    return progressIn(readSave(localStorage.getItem(KEY)).save, puzzle)
  } catch {
    return progressIn(emptySave, puzzle)
  }
}

function update(change: (save: Save) => Save): void {
  try {
    const { save, keep } = readSave(localStorage.getItem(KEY))
    if (!keep) localStorage.setItem(KEY, writeSave(change(save)))
  } catch {
    // Nothing to do: progress lasts until the page closes.
  }
}

export function storeProgress(puzzle: Saved, value: Progress): void {
  update((save) => withProgress(save, puzzle, value))
}

export function loadRead(): readonly string[] {
  try {
    return readSave(localStorage.getItem(KEY)).save.read
  } catch {
    return []
  }
}

export function markRead(page: string): void {
  update((save) => (save.read.includes(page) ? save : { ...save, read: [...save.read, page] }))
}
