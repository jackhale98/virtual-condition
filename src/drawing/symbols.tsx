import type { Characteristic } from '../engine'

/** Our own GD&T symbols, drawn about (0, 0) in a box 26 units across. Fonts do not reliably have them. */
const SYMBOLS: Record<Characteristic, { lines: string; solid?: string }> = {
  straightness: { lines: 'M-10,0H10' },
  flatness: { lines: 'M-10,5L-5,-5H10L5,5Z' },
  circularity: { lines: 'M-7,0A7,7 0 1 0 7,0A7,7 0 1 0 -7,0' },
  cylindricity: { lines: 'M-5,0A5,5 0 1 0 5,0A5,5 0 1 0 -5,0M-11,8L-2.5,-9M2.5,9L11,-8' },
  perpendicularity: { lines: 'M-9,8H9M0,8V-8' },
  parallelism: { lines: 'M-8,8L0,-8M0,8L8,-8' },
  angularity: { lines: 'M9,7H-9L7,-7' },
  position: { lines: 'M-6,0A6,6 0 1 0 6,0A6,6 0 1 0 -6,0M-10,0H10M0,-10V10' },
  'profile-of-a-line': { lines: 'M-9.5,5.5A9.5,9.5 0 0 1 9.5,5.5' },
  'profile-of-a-surface': { lines: 'M-9.5,5.5A9.5,9.5 0 0 1 9.5,5.5Z' },
  'circular-runout': { lines: 'M-6,8L5.4,-7.2', solid: 'M7,-9.4L4.9,-1.8L.6,-5Z' },
  'total-runout': { lines: 'M-10,8L-.4,-6M0,8L9.6,-6M-10,8H0', solid: 'M1,-8.4L-1,-1L-5.2,-4ZM11,-8.4L9,-1L4.8,-4Z' },
  concentricity: { lines: 'M-8.5,0A8.5,8.5 0 1 0 8.5,0A8.5,8.5 0 1 0 -8.5,0M-4.5,0A4.5,4.5 0 1 0 4.5,0A4.5,4.5 0 1 0 -4.5,0' },
  symmetry: { lines: 'M-10,0H10M-6,-6H6M-6,6H6' },
}

export function SymbolShape({ of, weight = 1.6 }: { of: Characteristic; weight?: number }) {
  const { lines, solid } = SYMBOLS[of]
  return (
    <>
      <path d={lines} fill="none" stroke="currentColor" strokeWidth={weight} strokeLinejoin="round" strokeLinecap="round" />
      {solid && <path d={solid} fill="currentColor" />}
    </>
  )
}

export function SymbolIcon({ of, size = 26 }: { of: Characteristic; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-13 -13 26 26" aria-hidden="true">
      <SymbolShape of={of} weight={1.7} />
    </svg>
  )
}

export type Circled = 'M' | 'L' | 'U' | 'P'
const LETTERS: Record<Circled, string> = { M: 'M-3.9,4.4V-4.4L0,.9L3.9,-4.4V4.4', L: 'M-2.6,-4.4V4.4H3', U: 'M-3.2,-4.4V1.2A3.2,3.2 0 0 0 3.2,1.2V-4.4', P: 'M-2.6,4.4V-4.4H.6A2.6,2.6 0 0 1 .6,.8H-2.6' }

/** A circled M, L, U or P. The letter is drawn, so it is right in any font. */
export function ModifierShape({ letter, radius }: { letter: Circled; radius: number }) {
  const s = radius / 9
  return (
    <>
      <circle r={radius} fill="none" stroke="currentColor" strokeWidth={1.3} />
      <path d={LETTERS[letter]} transform={`scale(${s})`} fill="none" stroke="currentColor" strokeWidth={1.4 / s} strokeLinejoin="round" strokeLinecap="round" />
    </>
  )
}

export function ModifierIcon({ letter, size = 27 }: { letter: Circled; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-11 -11 22 22" aria-hidden="true">
      <ModifierShape letter={letter} radius={9.5} />
    </svg>
  )
}

/** A red pencil ring, drawn round more than once and not quite closed. */
export function RedRing({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  const [cx, cy, rx, ry] = [x + width / 2, y + height / 2, width / 2 + 12, height / 2 + 9]
  const points = Array.from({ length: 72 }, (_, i) => {
    const a = -2.5 + (i / 71) * 2 * Math.PI * 1.13
    const drift = 1 + 0.05 * Math.sin(a * 1.7) + (i / 71) * 0.05
    return `${(cx + rx * drift * Math.cos(a)).toFixed(1)},${(cy + ry * drift * Math.sin(a)).toFixed(1)}`
  })
  return <path className="red-ring" d={`M${points.join('L')}`} pathLength={1} />
}
