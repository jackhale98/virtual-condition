import { useId, useMemo } from 'react'
import { type HousingSize, layoutHousing } from './housing-layout'
import type { DrawingProps } from './props'
import { Arrow, DatumSymbol, FramePick, grow, Leader, line, NoteShapes, Pick, reach, SizeAcross } from './shapes'
import { RedRing } from './symbols'

/** A round housing, cut in half along its axis, with every callout. */
export function HousingDrawing(props: DrawingProps) {
  const { part, width, height, own = [], active, placing = false, selected, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutHousing(part, width, height, own), [part, width, height, own])
  const { text, boxes, leads, sizes } = at
  const title = useId()
  const closed = (points: Parameters<typeof line>[0]) => `${line(points)}Z`
  const across = ({ line: path, between: [top, foot], out }: HousingSize) => (
    <>
      <path d={[path, ...out].map(line).join('')} className="thin" />
      <Arrow from={foot} to={top} /><Arrow from={top} to={foot} />
    </>
  )
  const words = (s: HousingSize) => <text x={s.at[0]} y={s.at[1]} fontSize={text + 1}>{s.words}</text>
  const said = (id: string) => id.replaceAll('-', ' ')
  return (
    <svg width={width} height={height} viewBox={`0 0 ${at.width} ${at.height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${said(part.id)}, cut in half along its axis: ${sizes.map((s) => `${said(s.id)} ${s.words}`).join(', ')}`}</title>
      {/* The lines first and the fill over them, so that what is one piece has no line in it. */}
      {at.solid.map((s, i) => <path key={i} d={closed(s)} className="cut-edge" />)}
      {at.solid.map((s, i) => <path key={i} d={closed(s)} className="cut" />)}
      <path d={at.hatch.map(line).join('')} className="hatch" />
      {at.open.map((s, i) => <path key={i} d={closed(s)} className="cut-edge" />)}
      {at.open.map((s, i) => <path key={i} d={closed(s)} className="cut-open" />)}
      <path d={at.behind.map(line).join('')} className="view-line" />
      <path d={line(at.axis)} className="center" />

      <SizeAcross {...at.length} top={at.length.edge} size={text} />
      {at.flats.map(({ id, frame }) => <g key={id}>{leads[id] && <Leader points={leads[id]} />}<FramePick placed={frame} to="look" onPick={onLook} selected={selected} /></g>)}
      <NoteShapes note={at.note} onPick={onLook} selected={selected} />
      {at.datums.map((d) => <DatumSymbol key={d.letter} {...d} size={text} />)}

      {sizes.map((s) => {
        const yours = own.includes(s.id)
        return (
          <g key={s.id} className={yours ? 'yours' : undefined}>
            {yours && s.edges.map((e, i) => <path key={i} d={line(e)} className="own-edge" />)}
            <g className="ink">{across(s)}</g>
            {yours && onAttach ? (
              <Pick label={`Size of the ${said(s.id)}, ${s.words}`} on={() => { onAttach('size', s.id) }}>
                <rect {...reach(s.box)} className="reach target" />
                {selected === 'size' && active === s.id && <rect {...grow(s.box, 5)} className="chosen" />}
                <g className="ink">{words(s)}</g>
              </Pick>
            ) : <g className="ink">{words(s)}</g>}
            {s.frames.map((placed) => <FramePick key={placed.control.id} placed={placed} to={yours && onSelect ? 'edit' : 'look'} onPick={yours && onSelect ? onSelect : onLook} selected={selected} stacked={s.frames.length > 1} />)}
          </g>
        )
      })}
      {rings.flatMap((ring) => { const box = boxes[ring]; return box ? [<RedRing key={ring} {...box} />] : [] })}
    </svg>
  )
}
