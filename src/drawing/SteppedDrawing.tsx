import { useId, useMemo } from 'react'
import { LEFT, RIGHT } from '../parts/shafts'
import type { DrawingProps } from './props'
import { Arrow, DatumSymbol, FramePick, Leader, line, NoteShapes, Pick, reach } from './shapes'
import { layoutStepped, type SteppedSize } from './stepped-layout'
import { RedRing } from './symbols'

/** A shaft with any number of lengths, seen from the side. The player can have several of its surfaces. */
export function SteppedDrawing(props: DrawingProps) {
  const { part, width, height, own = [], active, placing = false, selected, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutStepped(part, width, height), [part, width, height])
  const { text, axis, steps, sizes, boxes, datums, note } = at
  const title = useId()
  const [first, last] = [steps[0], steps.at(-1)]
  const said = sizes.filter((s) => s.name).map((s) => `${s.name?.text ?? ''} ${s.words}`).join(', ')

  const size = (s: SteppedSize) => {
    const [x, foot] = s.line.at(-1) ?? [0, 0]
    const ends = [s.box.y, s.box.y + s.box.height] as const
    return (
      <>
        <path d={line(s.line)} className="thin" />
        {ends.map((y) => <Arrow key={y} from={[x, axis]} to={[x, y]} />)}
        {foot > axis ? null : <path d={line([[x, axis], [x, ends[1]]])} className="thin" />}
      </>
    )
  }
  const words = (s: SteppedSize) => <text x={s.at[0]} y={s.at[1]} fontSize={text + 1}>{s.words}</text>

  return (
    <svg width={width} height={height} viewBox={`0 0 ${at.width} ${at.height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${part.id.replaceAll('-', ' ')}, seen from the side: ${said}, ${at.wheels.length ? 'on a shaft with' : 'between'} two journals ${sizes.at(-1)?.words ?? ''}`}</title>
      {at.solid.map((s, i) => <path key={i} d={`${line(s)}Z`} className="view" />)}
      {at.wheels.map(({ outline, blades }, i) => <g key={i}><path d={`${line(outline)}Z`} className="view" /><path d={blades.map(line).join('')} className="view-line" /></g>)}
      {first && last && <path d={`M${first.x - 10},${axis}H${last.x + last.width + 10}`} className="center" />}

      {sizes.filter((s) => s.feature === LEFT || s.feature === RIGHT).map((s) => (
        <g key={s.feature}>
          {size(s)}{words(s)}
          {s.onSize.map((placed) => <FramePick key={placed.control.id} placed={placed} to="look" onPick={onLook} selected={selected} stacked={s.onSize.length > 1} />)}
        </g>
      ))}
      <NoteShapes note={note} onPick={onLook} selected={selected} />
      {datums.map((d) => <DatumSymbol key={d.letter} {...d} size={text} />)}

      {sizes.flatMap((s) => {
        const { feature, box, name } = s
        if (!name) return []
        const yours = own.includes(feature)
        const callout = boxes[`callout ${feature}`]
        const label = <text x={name.at[0]} y={name.at[1]} className="step-name" fontSize={13}>{name.text.toUpperCase()}</text>
        return [
          <g key={feature} className={yours ? 'yours' : undefined}>
            {yours && active === feature && <rect {...box} className="working-on" />}
            {yours && onAttach && (
              <Pick label={`Surface of the ${name.text}`} on={() => { onAttach('surface', feature) }}>
                <rect {...reach(box)} className="reach target" />
              </Pick>
            )}
            {yours && <path d={`M${box.x},${box.y}h${box.width}M${box.x},${box.y + box.height}h${box.width}`} className="own-edge" />}
            <g className="ink">{size(s)}</g>
            {label}
            {yours && onAttach && callout ? (
              <Pick label={`Size of the ${name.text}, ${s.words}`} on={() => { onAttach('size', feature) }}>
                <rect {...reach(callout)} className="reach target" />
                <g className="ink">{words(s)}</g>
              </Pick>
            ) : <g className="ink">{words(s)}</g>}
            {s.leader && <Leader points={s.leader} />}
            {[s.onSize, s.onSurface].map((list) => list.map((placed) => (
              <FramePick key={placed.control.id} placed={placed} to="edit" onPick={yours ? onSelect : undefined} selected={selected} stacked={list.length > 1} />
            )))}
          </g>,
        ]
      })}
      {rings.flatMap((name) => { const ring = boxes[name]; return ring ? [<RedRing key={name} {...ring} />] : [] })}
    </svg>
  )
}
