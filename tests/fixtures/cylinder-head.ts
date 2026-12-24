import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** A finned head with two pockets, whose seating face and thickness are the player's. */
export const HEAD = readFileSync(join(import.meta.dirname, 'cylinder-head.yaml'), 'utf8')
