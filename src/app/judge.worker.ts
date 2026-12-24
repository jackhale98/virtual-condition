import { createJudge, type Part, type Problem, type Verdict } from '../engine'

/** The first message carries the puzzle. Every later one carries drawings to judge: one of each part that is the player's. */
export type Ask = { problem: Problem } | { id: number; drawings: readonly [Part, ...Part[]] }
export type Reply = { id: number; verdict: Verdict } | { id: number; problem: string }

let judge: ReturnType<typeof createJudge> | undefined

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  if ('problem' in data) {
    judge = createJudge(data.problem)
    return
  }
  const { id, drawings } = data
  const reply = (message: Reply) => { self.postMessage(message) }
  try {
    if (!judge) throw new Error('No puzzle was loaded')
    reply({ id, verdict: judge(...drawings) })
  } catch (error) {
    reply({ id, problem: error instanceof Error ? error.message : String(error) })
  }
}
