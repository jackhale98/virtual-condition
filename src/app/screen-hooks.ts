import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Part, Problem, Verdict } from '../engine'
import { type Puzzle, topicsOf } from '../puzzle/load'
import type { Act, Desk } from './acts/types'
import { pageFor } from './handbook'
import { usePlayer } from './Release'
import { loadRead } from './save'
import { openShop } from './shop'
import type { ShopNote } from './words'

/** What the two puzzle screens have in common: the handbook, the shop that judges, and the show that follows. */

/** A drawing of each part that is the player's, the first part first. */
export type Drawings = readonly [Part, ...Part[]]
export type Shop =
  | { at: 'desk' }
  | { at: 'judging' }
  | { at: 'back'; drawings: Drawings; verdict: Verdict }
  | { at: 'broken'; message: string }
export const DESK: Shop = { at: 'desk' }

/** The pages that belong to a puzzle, which of them are still unread, and the page the book is open at. */
export function useHandbook(puzzle: Puzzle) {
  const pages = useMemo(() => topicsOf(puzzle).flatMap((id) => pageFor(id) ?? []), [puzzle])
  const [read, setRead] = useState(loadRead)
  /** Without an `id` the book is open at its list of pages. */
  const [book, setBook] = useState<{ id?: string | undefined }>()
  return {
    pages, read, book, fresh: pages.filter(({ page }) => !read.includes(page.id)).length,
    open: (id?: string) => { setBook({ id }) },
    close: () => { setBook(undefined); setRead(loadRead()) },
  }
}

export type Slip = 'hint' | 'tries' | 'book' | undefined
/** Which note hangs under the header. The list of pages opens by itself, so it also puts itself away once the player starts on something else. */
export function useSlip(first: Slip) {
  const [slip, setSlip] = useState<Slip>(first)
  useEffect(() => {
    if (slip !== 'book') return
    const away = (e: Event) => { if (e.target instanceof Element && !e.target.closest('.rail.top')) setSlip(undefined) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
    }
  }, [slip])
  return [slip, setSlip] as const
}

/** The judge works away from the page for as long as the puzzle is open. */
export function useJudge(problem: Problem) {
  const worker = useRef<ReturnType<typeof openShop>>(undefined)
  useEffect(() => {
    const opened = openShop(problem)
    worker.current = opened
    return () => { opened.close() }
  }, [problem])
  return useCallback((drawings: Drawings, then: (verdict: Verdict) => void, fail: (message: string) => void) => {
    worker.current?.judge(...drawings).then(then, (error: unknown) => { fail(error instanceof Error ? error.message : String(error)) })
  }, [])
}

/** What plays once a verdict is back, what is on the bench at this moment, and the shop's note once the picture has shown what it says. */
export function useShow(act: Act, shop: Shop, desk: Desk, calm: boolean, noteOf: (back: { drawings: Drawings; verdict: Verdict }) => ShopNote) {
  const result = shop.at === 'back' ? shop : undefined
  const film = useMemo(() => {
    if (!result) return undefined
    const [first, ...also] = result.drawings
    return act.film(first, result.verdict, ...also)
  }, [result, act])
  const play = usePlayer(film, calm)
  const note: ShopNote | undefined = useMemo(() => {
    if (shop.at === 'broken') return { title: 'The game made a mistake', tone: 'fair', lines: ['This is our fault, not yours. Your drawing is safe.', shop.message] }
    return result && noteOf(result)
  }, [shop, result, noteOf])
  const [told, setTold] = useState<Shop>()
  const reached = !film || (film.tells !== undefined && play.time >= film.tells.at - 0.6)
  useEffect(() => { if (reached) setTold(shop) }, [reached, shop])
  const step = film?.stops.find((s) => play.time <= s.at + 1e-6) ?? film?.stops.at(-1)
  const scrapping = step?.step.kind === 'scrap'
  const scene = useMemo(() => film?.sceneAt(play.time, play.playing, scrapping) ?? desk.scene, [film, desk, play.time, play.playing, scrapping])
  const notes = useMemo(() => (shop.at === 'desk' || shop.at === 'judging' ? desk.notes : []), [shop.at, desk])
  return { result, film, play, note: reached || told === shop ? note : undefined, scene, notes, left: scrapping ? undefined : film?.leftAt(play.time) }
}
