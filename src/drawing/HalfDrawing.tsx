import { useId, useMemo } from 'react'
import { layoutHalf } from './half-layout'
import type { DrawingProps } from './props'
import { BasicDimension, DatumSymbol, FramePick, Leader, line, NoteShapes, Pick, SectionEnds, SizeAcross } from './shapes'
import { RedRing } from './symbols'

/** One half of a housing: its open face, and a section across the groove in it, with every callout. */
export function HalfDrawing(props: DrawingProps) {
  const { part, width, height, own, placing = false, selected, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutHalf(part, width, height), [part, width, height])
  const { text, boxes, leads, side, radius, groove, section, frames } = at
  const title = useId()
  const yours = part.features.some((f) => f.kind === 'cradle' && own?.includes(f.id))
  const lead = (name: string) => { const points = leads[name]; return points && <Leader points={points} /> }
  const thick = at.sizes[0]?.text ?? ''
  return (
    <svg width={width} height={height} viewBox={`0 0 ${at.width} ${at.height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${part.id.replaceAll('-', ' ')}, ${thick} thick, with a groove of ${radius.text} in its open face and two holes that hold it`}</title>
      <path d={`${line(at.outline)}Z`} className="view" />
      <rect {...groove} className="view" />
      {at.holes.map((h) => <circle key={h.id} cx={h.at[0]} cy={h.at[1]} r={h.radius} className="hole" />)}
      {at.behind.map((b, i) => <rect key={i} {...b} className="view" />)}
      {at.cut.map((c, i) => <path key={i} d={`${line(c)}Z`} className="view" />)}
      <path d={at.hatch.map(line).join('')} className="hatch" />
      <SectionEnds ends={section} />
      <path d={at.centers.map(line).join('')} className="center" />

      {at.basics.map(({ name, text: words, ...b }) => <BasicDimension key={name} {...b} text={words} size={text} />)}
      {at.sizes.map(({ name, ...s }) => <SizeAcross key={name} name={name} {...s} top={side.y + side.height} size={text} />)}
      {at.holes.map((h) => (
        <g key={h.id}>
          <text x={h.size.x} y={h.size.y} fontSize={text + 1}>{h.size.words}</text>
          {lead(h.id)}
          {h.frames.map((placed) => <FramePick key={placed.control.id} placed={placed} to="look" onPick={onLook} selected={selected} stacked={h.frames.length > 1} />)}
        </g>
      ))}
      {at.flat && <g>{lead(at.flat.control.id)}<FramePick placed={at.flat} to="look" onPick={onLook} selected={selected} /></g>}
      <NoteShapes note={at.note} onPick={onLook} selected={selected} />
      {at.datums.map((d) => <DatumSymbol key={d.letter} {...d} size={text} />)}

      <g className={yours ? 'yours' : undefined}>
        {yours && onAttach && (
          <Pick label="Surface of the groove" on={() => { onAttach('surface') }}>
            <path d={line(at.arc)} className="reach-line target" />
          </Pick>
        )}
        {yours && <path d={line(at.arc)} className="own-edge" />}
        <g className="ink">
          <rect {...radius.box} className="basic" />
          <text x={radius.box.x + radius.box.width / 2} y={radius.box.y + 13 + text * 0.35} fontSize={text} textAnchor="middle">{radius.text}</text>
          <Leader points={at.lead} />
        </g>
        {frames.map((placed) => <FramePick key={placed.control.id} placed={placed} to="edit" onPick={yours ? onSelect : undefined} selected={selected} stacked={frames.length > 1} />)}
      </g>
      {rings.flatMap((ring) => { const box = boxes[ring]; return box ? [<RedRing key={ring} {...box} />] : [] })}
    </svg>
  )
}
