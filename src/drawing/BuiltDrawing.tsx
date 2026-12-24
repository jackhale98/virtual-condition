import { useId, useMemo } from 'react'
import type { Vec2 } from '../engine'
import { layoutBuilt, thicknessWords } from './built-layout'
import type { Box } from './layout'
import type { DrawingProps } from './props'
import { BasicDimension, DatumSymbol, FramePick, grow, Leader, line, Pick, reach, SizeAcross } from './shapes'
import { RedRing } from './symbols'

const closed = (points: readonly Vec2[]) => `${line(points)}Z`

/** The two views of a part made from pieces. Its layout finds a place for every callout by itself. */
export function BuiltDrawing(props: DrawingProps) {
  const { part, width, height, own, placing = false, selected, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutBuilt(part, width, height, own), [part, width, height, own])
  const { text, boxes, leads, note } = at
  const title = useId()
  const lead = (name: string) => { const points = leads[name]; return points && <Leader points={points} /> }
  const paths = (list: readonly Vec2[][]) => list.map(line).join('')
  const letterOf = (id: string) => part.datumFeatures.find((d) => d.feature === id)?.letter

  return (
    <svg width={width} height={height} viewBox={`0 0 ${at.width} ${at.height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${part.id.replaceAll('-', ' ')}, ${thicknessWords(part)} thick, with ${at.holes.length} bores: ${at.holes.map((b) => `${b.id}${letterOf(b.id) ? `, datum ${letterOf(b.id) ?? ''},` : ''} ${b.size.words}`).join(' and ')}`}</title>
      {at.outlines.map((o, i) => <path key={i} d={closed(o)} className="view" />)}
      {at.steps.map((s, i) => <rect key={i} {...s} className="view" />)}
      <path d={paths(at.hidden)} className="hidden" />
      {at.holes.map((b) => <circle key={b.id} cx={b.at[0]} cy={b.at[1]} r={b.radius} className="hole" />)}
      <path d={paths(at.centers)} className="center" />

      {at.basics.map((b) => <BasicDimension key={b.name} from={b.from} to={b.to} at={b.at} text={b.text} size={text} upright={b.upright} />)}
      {at.sizes.map((s) => <SizeAcross key={s.name} {...s} top={at.side.y} size={text} />)}
      {at.locked.map((placed) => (
        <g key={placed.control.id}>
          {lead(placed.control.id)}
          <FramePick placed={placed} to="look" onPick={onLook} selected={selected} />
        </g>
      ))}
      <g>
        <text x={note.x} y={note.y} fontSize={note.size}>{note.lines[0]}</text>
        {note.frame && <FramePick placed={note.frame} to="look" onPick={onLook} selected={selected} />}
        <text x={note.x} y={note.y + (note.frame ? note.frame.shape.height : 0) + note.size + 11} fontSize={note.size}>{note.lines[1]}</text>
      </g>
      {at.datums.map((d) => <DatumSymbol key={d.letter} {...d} size={text} />)}

      {at.holes.map((b) => {
        const box = boxes.callout as Box
        const words = <text x={b.size.x} y={b.size.y} fontSize={text + 1}>{b.size.words}</text>
        const pick = b.locked ? onLook : onSelect
        const frames = (list: typeof b.onSize) => list.map((placed) => (
          <FramePick key={placed.control.id} placed={placed} to={b.locked ? 'look' : 'edit'} onPick={pick} selected={selected} stacked={list.length > 1} />
        ))
        const first = b.onSurface[0]
        return (
          <g key={b.id} className={b.locked ? undefined : 'yours'}>
            {!b.locked && onAttach ? (
              <Pick label={`Size dimension, ${b.size.words}`} on={() => { onAttach('size') }}>
                <rect {...reach(box)} className="reach target" />
                {selected === 'size' && <rect {...grow(box, 5)} className="chosen" />}
                <g className="ink">{words}</g>
              </Pick>
            ) : <g className="ink">{words}</g>}
            <g className="ink">{lead(b.id)}</g>
            {!b.locked && onAttach && (
              <Pick label="Surface of the bore" on={() => { onAttach('surface') }}>
                <circle cx={b.at[0]} cy={b.at[1]} r={Math.max(22, b.radius + 6)} className="reach target round" />
              </Pick>
            )}
            {frames(b.onSize)}
            {first && lead(first.control.id)}
            {frames(b.onSurface)}
          </g>
        )
      })}
      {rings.flatMap((name) => { const box = boxes[name]; return box ? [<RedRing key={name} {...box} />] : [] })}
    </svg>
  )
}
