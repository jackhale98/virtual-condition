import { Fragment, lazy, type ReactNode, Suspense, useEffect, useRef } from 'react'
import { ModifierIcon, SymbolIcon } from '../drawing/symbols'
import type { Page } from '../handbook/schema'
import { pageFor, pages } from './handbook'
import { useCalm } from './hooks'
import { markRead } from './save'

const BookExample = lazy(() => import('./BookExample'))

const CIRCLED = { 'Ⓜ': 'M', 'Ⓛ': 'L', 'Ⓤ': 'U', 'Ⓟ': 'P' } as const

/** Writes circled letters with our own drawings of them, since most fonts do not have them. */
export function Words({ children }: { children: string }) {
  return children.split(/([ⓂⓁⓊⓅ])/).map((bit, i) => {
    const letter = CIRCLED[bit as keyof typeof CIRCLED] as (typeof CIRCLED)[keyof typeof CIRCLED] | undefined
    return <Fragment key={i}>{letter ? <span className="inline-symbol" role="img" aria-label={`${letter} in a circle`}><ModifierIcon letter={letter} size={21} /></span> : bit}</Fragment>
  })
}

export function PageSymbol({ symbol, size = 30 }: { symbol: Page['symbol']; size?: number }) {
  if ('characteristic' in symbol) return <SymbolIcon of={symbol.characteristic} size={size} />
  if ('modifier' in symbol) return <ModifierIcon letter={symbol.modifier} size={size} />
  return <span className="text-symbol" style={{ fontSize: size * 0.8 }} aria-hidden="true">{symbol.text}</span>
}

type Props = {
  /** The page to show. Without one, the book is open at its list of pages. */
  id: string | undefined
  onOpen: (id: string | undefined) => void
  /** Closes the book, or leads out of it. */
  leave: ReactNode
}

export function Book({ id, onOpen, leave }: Props) {
  const found = pageFor(id)
  const calm = useCalm()
  const top = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (found) markRead(found.page.id)
    top.current?.focus()
  }, [found])

  const at = found ? pages.indexOf(found) : -1
  const [before, after] = [pages[at - 1], pages[at + 1]]
  const turn = (to: typeof before, words: string) => to && <button type="button" className="turn" onClick={() => { onOpen(to.page.id) }}>{words} <b>{to.page.title}</b></button>

  return (
    <article className="book">
      <header className="book-bar">
        {found ? <button type="button" onClick={() => { onOpen(undefined) }}>All pages</button> : <span />}
        <b>Handbook</b>
        {leave}
      </header>
      {found ? (
        <>
          <section className="leaf">
            <div className="leaf-title"><PageSymbol symbol={found.page.symbol} size={46} /><h2 ref={top} tabIndex={-1}>{found.page.title}</h2></div>
            <p className="says"><Words>{found.page.says}</Words></p>
            <h3>When to use it</h3>
            <ul>{found.page.use.map((line) => <li key={line}><Words>{line}</Words></li>)}</ul>
            <h3>Often mixed up with</h3>
            <dl>{found.page.mixed_up.map((m) => <div key={m.with}><dt><Words>{m.with}</Words></dt><dd><Words>{m.but}</Words></dd></div>)}</dl>
            {found.page.see.length > 0 && (
              <p className="see">See also {found.page.see.map((to) => { const other = pageFor(to); return other && <button key={to} type="button" onClick={() => { onOpen(to) }}>{other.page.title}</button> })}</p>
            )}
          </section>
          <section className="leaf right" aria-label="Try it">
            <p className="try"><Words>{found.page.example.try}</Words></p>
            <Suspense fallback={<div className="example" />}><BookExample key={found.page.id} page={found.page} calm={calm} /></Suspense>
          </section>
          <footer className="book-foot">
            {turn(before, 'Back:') ?? <span />}
            <small>{found.approved ? '' : 'Draft page, not yet reviewed.'}</small>
            {turn(after, 'Next:') ?? <span />}
          </footer>
        </>
      ) : (
        <section className="leaf list">
          <h2 ref={top} tabIndex={-1}>What would you like to look up?</h2>
          <ul>
            {pages.map(({ page }) => (
              <li key={page.id}><button type="button" onClick={() => { onOpen(page.id) }}><PageSymbol symbol={page.symbol} size={34} /><span><b>{page.title}</b><small><Words>{page.short}</Words></small></span></button></li>
            ))}
          </ul>
          <p className="more">New puzzles bring their own pages.</p>
        </section>
      )}
    </article>
  )
}

/** The book lying open over a puzzle, which stays as it was. */
export function BookDialog({ id, onOpen, onClose }: { id: string | undefined; onOpen: Props['onOpen']; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return (
    <dialog className="book-dialog" ref={dialog} aria-label="Handbook" onClose={onClose} onKeyDown={(e) => { e.stopPropagation() }}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close() }}>
      <Book id={id} onOpen={onOpen} leave={<button type="button" onClick={() => { dialog.current?.close() }}>Back to the bench</button>} />
    </dialog>
  )
}
