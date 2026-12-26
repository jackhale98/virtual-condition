import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react'
import type { ReleaseStep } from '../engine'
import type { Film } from './acts/types'
import { useSize } from './hooks'
import { stepScale } from './rule-scale'
import { useThumb } from './thumb'
import type { ShopNote } from './words'

type Reel = Pick<Film, 'duration' | 'stops'>

/** Runs the release from start to end. Without motion it stands still, and the player steps through it. */
export function usePlayer(timeline: Reel | undefined, calm: boolean) {
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    setTime(calm ? timeline?.duration ?? 0 : 0)
    setPlaying(!calm && timeline !== undefined)
  }, [timeline, calm])
  useEffect(() => {
    if (!playing || !timeline) return
    let last = performance.now()
    let id = requestAnimationFrame(function tick(now) {
      // A slow device skips frames and keeps time. Only a long pause, such as a hidden tab, is left out.
      const step = Math.min(400, Math.max(0, now - last)) / 1000
      last = now
      setTime((t) => Math.min(timeline.duration, t + step))
      id = requestAnimationFrame(tick)
    })
    return () => { cancelAnimationFrame(id) }
  }, [playing, timeline])
  const done = timeline !== undefined && time >= timeline.duration
  useEffect(() => { if (done) setPlaying(false) }, [done])
  return {
    time, playing,
    seek: (to: number) => { setPlaying(false); setTime(to) },
    /** Plays from the start of a step. Without motion, shows how it ends. */
    step: (index: number) => {
      const stops = timeline?.stops ?? []
      setTime((calm ? stops[index] : stops[index - 1])?.at ?? 0)
      setPlaying(!calm)
    },
    toggle: () => {
      if (!playing && done) setTime(0)
      setPlaying(!playing)
    },
  }
}

type BarProps = { words: (step: ReleaseStep) => string; timeline: Reel; time: number; playing: boolean; left: number | undefined; onSeek: (time: number) => void; onToggle: () => void; onStep: (index: number) => void }

const INSET = 24

/** The strip under the bench while a release plays: play, drag through it, or jump to a step. */
export function ReleaseBar({ words, timeline, time, playing, left, onSeek, onToggle, onStep }: BarProps) {
  const box = useRef<HTMLDivElement>(null)
  const pressed = useRef(0)
  const { width } = useSize(box)
  const { stops, duration } = timeline
  const scale = stepScale(stops, duration, width - 2 * INSET)
  const thumb = useThumb((place) => { onSeek(scale.time(place)) })
  const x = (t: number) => INSET + (scale.place(t) / duration) * (width - 2 * INSET)
  const now = stops.findIndex((s) => time <= s.at + 1e-6)
  const step = stops[now < 0 ? stops.length - 1 : now]
  return (
    <div className="release">
      <button type="button" className="play" aria-label={playing ? 'Pause' : 'Play'} onClick={onToggle}>
        <svg width="30" height="30" viewBox="-15 -15 30 30" aria-hidden="true">{playing ? <path d="M-8,-9h5.5v18h-5.5zM2.5,-9H8v18h-5.5z" /> : <path d="M-6.5,-10L10,0L-6.5,10Z" />}</svg>
      </button>
      <div className="release-steps">
        <p className="release-words">{step ? words(step.step) : ''}</p>
        <div className="rule by-part" ref={box}>
          <div className="rule-body">
            <input type="range" min={0} max={duration} step={0.05} value={scale.place(time)} aria-label="Move through the release" aria-valuetext={step?.label} onChange={thumb.onChange}
              onPointerDown={(e) => { thumb.onPointerDown(e); pressed.current = e.clientX }} onPointerMove={thumb.onPointerMove} onPointerCancel={thumb.onPointerCancel}
              onPointerUp={(e) => {
                thumb.onPointerUp()
                // A tap on a label plays that step. Anything that moves is a drag along the rule.
                const area = e.currentTarget.getBoundingClientRect()
                if (Math.abs(e.clientX - pressed.current) > 4 || e.clientY - area.top < 27) return
                const index = stops.findIndex((s) => e.clientX - area.left <= x(s.at))
                onStep(index < 0 ? stops.length - 1 : index)
              }} />
            {width > 0 && (
              <svg width={width} height={68} aria-hidden="true">
                <rect className="wood" x={1} y={27} width={width - 2} height={39} rx={4} />
                {stops.slice(0, -1).map((s) => <path key={s.at} className="tick" d={`M${x(s.at)},28v37`} strokeWidth={1.3} />)}
                <path className="pointer" d={`M${x(time) - 5},4h10v34h-10Z`} />
              </svg>
            )}
          </div>
          {width > 0 && stops.map((s, i) => {
            const from = stops[i - 1]?.at ?? 0
            return (
              <button key={s.at} type="button" className="step" aria-current={s === step ? 'step' : undefined}
                style={{ left: i ? x(from) : 2, width: (i === stops.length - 1 ? width - 2 : x(s.at)) - (i ? x(from) : 2) }} onClick={() => { onStep(i) }}>
                {/* Letters joined by a hyphen, such as A-B, stay on one line. */}
                {s.label.split(' ').map((word, at) => <Fragment key={at}>{at > 0 && ' '}{word.includes('-') ? <span className="whole">{word}</span> : word}</Fragment>)}
              </button>
            )
          })}
        </div>
      </div>
      <p className="freedom">{left !== undefined && <><b>{left}</b> of 6 movements free</>}</p>
    </div>
  )
}

export function ShopSlip({ note, small, left, children }: { note: ShopNote; small?: string | undefined; left: number; children?: ReactNode }) {
  return (
    <div className={`shop-slip ${note.tone}`} style={{ left }} role="status">
      <h2>{note.title}</h2>
      {note.lines.map((line) => <p key={line}>{line}</p>)}
      {small && <p className="small">{small}</p>}
      {children}
    </div>
  )
}
