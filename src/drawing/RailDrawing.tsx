import { useId, useMemo } from 'react'
import { BORE, OUTSIDE } from '../parts/rails'
import type { DrawingProps } from './props'
import { layoutRail } from './rail-layout'
import { BasicDimension, DatumSymbol, FramePick, grow, Leader, line, NoteShapes, Pick, reach, SectionEnds, SizeAcross } from './shapes'
import { RedRing } from './symbols'

/** A pressure rail: the view from one end, and a section along its bore, with every callout. */
export function RailDrawing(props: DrawingProps) {
  const { part, width, height, own, placing = false, selected, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutRail(part, width, height), [part, width, height])
  const { text, boxes, leads, side, center: [cx, cy], sizes } = at
  const title = useId()
  const lead = (name: string) => { const points = leads[name]; return points && <Leader points={points} /> }
  const frames = (of: keyof typeof sizes, yours: boolean) => sizes[of].frames.map((placed) => (
    <FramePick key={placed.control.id} placed={placed} to={yours && onSelect ? 'edit' : 'look'} onPick={yours && onSelect ? onSelect : onLook} selected={selected} stacked={sizes[of].frames.length > 1} />
  ))
  const words = (of: keyof typeof sizes) => <text x={sizes[of].x} y={sizes[of].y} fontSize={text + 1}>{sizes[of].words}</text>
  const yours = own?.includes(BORE) ?? false
  return (
    <svg width={width} height={height} viewBox={`0 0 ${at.width} ${at.height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${part.id.replaceAll('-', ' ')}: ${sizes.outside.words} outside, ${at.long.text} long, with a bore of ${sizes.bore.words} through all of it`}</title>
      {at.behind.map((b, i) => <path key={i} d={`${line(b)}Z`} className="view" />)}
      <path d={at.hidden.map(line).join('')} className="hidden" />
      <circle cx={cx} cy={cy} r={at.outside} className="view" />
      <circle cx={cx} cy={cy} r={at.bore} className="hole" />
      {at.cut.map((c, i) => <path key={i} d={`${line(c)}Z`} className="view" />)}
      <path d={at.hatch.map(line).join('')} className="hatch" />
      <path d={at.edges.map(line).join('')} className="view-line" />
      <SectionEnds ends={at.section} />
      <path d={at.centers.map(line).join('')} className="center" />

      <BasicDimension {...at.basic} size={text} upright />
      <SizeAcross {...at.long} top={side.y + side.height} size={text} />
      <g>{words(OUTSIDE)}{lead(OUTSIDE)}{frames(OUTSIDE, false)}</g>
      {at.flats.map(({ id, placed, count }) => (
        <g key={id}>
          {lead(id)}
          {count && <text x={count.x} y={count.y} fontSize={text}>{count.text}</text>}
          <FramePick placed={placed} to="look" onPick={onLook} selected={selected} />
        </g>
      ))}
      <NoteShapes note={at.note} onPick={onLook} selected={selected} />
      {at.datums.map((d) => <DatumSymbol key={d.letter} {...d} size={text} />)}

      <g className={yours ? 'yours' : undefined}>
        {yours && <circle cx={cx} cy={cy} r={at.bore} className="own-edge" />}
        {yours && onAttach ? (
          <Pick label={`Size of the bore, ${sizes.bore.words}`} on={() => { onAttach('size') }}>
            <rect {...reach(sizes.bore.box)} className="reach target" />
            {selected === 'size' && <rect {...grow(sizes.bore.box, 5)} className="chosen" />}
            <g className="ink">{words(BORE)}</g>
          </Pick>
        ) : <g className="ink">{words(BORE)}</g>}
        <g className="ink">{lead(BORE)}</g>
        {frames(BORE, yours)}
      </g>
      {rings.flatMap((ring) => { const box = boxes[ring]; return box ? [<RedRing key={ring} {...box} />] : [] })}
    </svg>
  )
}
