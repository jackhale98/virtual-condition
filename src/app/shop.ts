import type { Part, Problem, Verdict } from '../engine'
import type { Ask, Reply } from './judge.worker'

/** The shop judges drawings away from the page, so that sliders and pictures stay smooth. */
export function openShop(problem: Problem): { judge: (...drawings: readonly [Part, ...Part[]]) => Promise<Verdict>; close: () => void } {
  const worker = new Worker(new URL('./judge.worker.ts', import.meta.url), { type: 'module' })
  const send = (message: Ask) => { worker.postMessage(message) }
  const waiting = new Map<number, { resolve: (verdict: Verdict) => void; reject: (error: Error) => void }>()
  let count = 0
  let broken: Error | undefined

  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    const ask = waiting.get(data.id)
    waiting.delete(data.id)
    if ('verdict' in data) ask?.resolve(data.verdict)
    else ask?.reject(new Error(data.problem))
  }
  worker.onerror = (event) => {
    broken = new Error(event.message || 'The judge could not start')
    for (const { reject } of waiting.values()) reject(broken)
    waiting.clear()
  }
  send({ problem })

  return {
    judge: (...drawings) => new Promise((resolve, reject) => {
      if (broken) {
        reject(broken)
        return
      }
      const id = ++count
      waiting.set(id, { resolve, reject })
      send({ id, drawings })
    }),
    close: () => { worker.terminate() },
  }
}
