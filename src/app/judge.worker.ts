import { createJudge, type Part, type Problem, type Verdict } from '../engine'

/** The first message carries the puzzle. Every later one carries a drawing to judge. */
export type Ask = { problem: Problem } | { id: number; drawing: Part }
export type Reply = { id: number; verdict: Verdict } | { id: number; problem: string }

let judge: ((drawing: Part) => Verdict) | undefined

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  if ('problem' in data) {
    judge = createJudge(data.problem)
    return
  }
  const { id, drawing } = data
  const reply = (message: Reply) => { self.postMessage(message) }
  try {
    if (!judge) throw new Error('No puzzle was loaded')
    reply({ id, verdict: judge(drawing) })
  } catch (error) {
    reply({ id, problem: error instanceof Error ? error.message : String(error) })
  }
}
