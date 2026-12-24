import type { Features, Owned } from '../engine'
import type { Answer, Drawn } from './schema'

/*
 * What is on a drawing, for each feature that is the player's. Where there is only one, puzzle files, saved progress and
 * reports leave its name out and write its answer by itself. Everything else keeps it by its name, so that no part of the
 * game has to know how many there are.
 */

/** All the features that are the player's, on whichever part. */
export function featuresOf({ player, also = [] }: { player: Owned; also?: readonly Owned[] }): Features {
  const [first, ...others] = player.features
  return [first, ...others, ...also.flatMap((o) => o.features)]
}

/** An answer in either form, by feature. Whatever it leaves out is blank. */
export function drawnOn(features: Features, answer: Answer | Drawn): Drawn {
  const names = Object.keys(answer)
  const strange = names.find((name) => !features.includes(name))
  if (strange === undefined) return { ...Object.fromEntries(features.map((f) => [f, {}])), ...(answer as Drawn) }
  if (features.length > 1) throw new Error(`"${strange}" is not one of the player's features, which are ${features.join(' or ')}`)
  return { [features[0]]: answer as Answer }
}

/** The form that is written down: by itself where there is only one feature. */
export const asWritten = (features: Features, drawn: Drawn): Answer | Drawn => (features.length > 1 ? drawn : drawn[features[0]] ?? {})
