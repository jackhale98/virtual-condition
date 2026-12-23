import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react'

type Props = {
  /** What the button is for, and what it holds now. */
  label: string
  face: ReactNode
  className?: string
  /** Gets a function that closes the slip. */
  children: (close: () => void) => ReactNode
}

/** A button that opens a small paper slip of choices above it. */
export function Choice({ label, face, className = '', children }: Props) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const options = () => [...(box.current?.querySelectorAll<HTMLButtonElement>('.slip button') ?? [])]
    const list = options()
    ;(list.find((b) => b.getAttribute('aria-checked') === 'true') ?? list[0])?.focus()
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    addEventListener('pointerdown', outside)
    return () => { removeEventListener('pointerdown', outside) }
  }, [open])

  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  const keys = (e: KeyboardEvent) => {
    if (!open) return
    if (e.key === 'Escape') {
      e.stopPropagation()
      close()
      return
    }
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
    if (!by) return
    e.preventDefault()
    const list = [...(box.current?.querySelectorAll<HTMLButtonElement>('.slip button') ?? [])]
    list[(list.indexOf(document.activeElement as HTMLButtonElement) + by + list.length) % list.length]?.focus()
  }

  return (
    <span className="choice" ref={box} onKeyDown={keys} onBlur={(e) => { if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) setOpen(false) }}>
      <button type="button" ref={button} className={className} aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => { setOpen(!open) }}>{face}</button>
      {open && <span className="slip" role="menu" aria-label={label}>{children(close)}</span>}
    </span>
  )
}

export function Option({ on, onPick, children }: { on?: boolean; onPick: () => void; children: ReactNode }) {
  return <button type="button" role={on === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={on} className="option" onClick={onPick}>{children}</button>
}
