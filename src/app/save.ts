import { z } from 'zod'
import type { Puzzle } from '../puzzle/load'
import { answer as answerInFile } from '../puzzle/schema'

/** A puzzle file writes a size as [min, max], but an answer in play holds it by name. */
const answer = answerInFile.extend({ size: z.object({ min: z.number(), max: z.number() }).optional() })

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

/** One drawing the player released, and what came of it. */
export type Order = z.output<typeof order>
export type Try = z.output<typeof attempt>
export type Progress = z.output<typeof progress>
/** `read` lists the handbook pages the player has opened. */
export type Save = { version: 1; puzzles: Record<string, Progress>; read: string[] }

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
export const progressIn = (save: Save, { id, startsFrom = {} }: Pick<Puzzle, 'id' | 'startsFrom'>): Progress =>
  save.puzzles[id] ?? { draft: startsFrom, tries: [], solved: false }

/** Browser storage can be missing or full. The game still works then, without saving. */
export function loadProgress(puzzle: Pick<Puzzle, 'id' | 'startsFrom'>): Progress {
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

export function storeProgress(id: string, value: Progress): void {
  update((save) => ({ ...save, puzzles: { ...save.puzzles, [id]: value } }))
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
