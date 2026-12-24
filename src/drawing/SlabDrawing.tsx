import { useId, useMemo } from 'react'
import type { Box } from './layout'
import type { DrawingProps } from './props'
import { Arrow, DatumSymbol, FramePick, grow, Leader, line, NoteShapes, Pick, reach, SizeAcross } from './shapes'
import { layoutSlab } from './slab-layout'
import { RedRing } from './symbols'

/** A round cover or spacer seen from the side, with every callout. One view is enough for a round part. */
export function SlabDrawing(props: DrawingProps) {
  const { part, width, height, own: ownId, placing = false, selected, sizable = false, framed = true, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutSlab(part, width, height, sizable), [part, width, height, sizable])
  const { own: { box, id }, callout, text, leads, boxes, beside, past, datum } = at
  const title = useId()
  const name = part.id.replaceAll('-', ' ')
  const yours = ownId?.includes(id)
  const target = yours && onAttach
  const [right, foot] = [box.x + box.width, box.y + box.height]
  const [middle, level] = [box.x + box.width / 2, datum.at[1]]
  const sizeText = <text x={callout.x} y={callout.y} fontSize={text + 1} className={yours && sizable ? 'blue' : undefined}>{callout.limits}</text>

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${name}: ${callout.limits} thick, diameter ${at.across.text.slice(1)}`}</title>
      <rect {...box} className="view" />
      <path d={`M${middle},${box.y - 12}V${foot + 10}`} className="center" />
      <SizeAcross {...at.across} top={foot} size={text} />
      {at.note && <NoteShapes note={at.note} />}
      {at.face && (
        <g>
          <circle cx={at.face.at[0]} cy={at.face.at[1]} r={at.face.radius} className="view" />
          {at.face.holes.map((h, i) => <circle key={i} cx={h.at[0]} cy={h.at[1]} r={h.radius} className="hole small" />)}
          <path d={`M${at.face.at[0] - at.face.radius - 6},${at.face.at[1]}h${2 * at.face.radius + 12}M${at.face.at[0]},${at.face.at[1] - at.face.radius - 6}v${2 * at.face.radius + 12}`} className="center" />
          <text x={at.face.x} y={at.face.y + 6} fontSize={13} textAnchor="middle">{at.face.words}</text>
        </g>
      )}
      <path d={`M${right + 3},${level}H${past}`} className="thin" />
      <DatumSymbol {...datum} size={text} />
      {at.axial && <DatumSymbol {...at.axial} size={text} />}
      {at.locked.map((placed) => (
        <g key={placed.control.id}>
          {leads[placed.control.id] && <Leader points={leads[placed.control.id] ?? []} />}
          <FramePick placed={placed} to="look" onPick={onLook} selected={selected} />
        </g>
      ))}

      <g className={yours ? 'yours' : undefined}>
        {target && framed && (
          <Pick label={`Top face of the ${name}`} on={() => { onAttach('surface') }}>
            <rect {...reach({ ...box, height: Math.min(box.height, 12) })} className="reach target" />
          </Pick>
        )}
        {yours && <path d={`M${box.x},${box.y}H${right}`} className="own-edge" />}
        <g className="ink">
          <path d={`${line(leads.callout ?? [])}V${foot}M${box.x - 3},${box.y}H${beside - 7}M${box.x - 3},${foot}H${beside - 7}`} className="thin" />
          <Arrow from={box.height > 30 ? [beside, foot] : [beside, box.y - 20]} to={[beside, box.y]} />
          <Arrow from={box.height > 30 ? [beside, box.y] : [beside, foot + 20]} to={[beside, foot]} />
          {box.height <= 30 && <path d={`M${beside},${foot}v18`} className="thin" />}
        </g>
        {target ? (
          <Pick label={`Size dimension, ${callout.limits}`} on={() => { onAttach('size') }}>
            <rect {...reach(boxes.callout as Box)} className="reach target" />
            {selected === 'size' && <rect {...grow(boxes.callout as Box, 5)} className="chosen" />}
            <g className="ink">{sizeText}</g>
          </Pick>
        ) : <g className="ink">{sizeText}</g>}
        {leads.surface && <Leader points={leads.surface} />}
        {[at.onSize, at.onSurface].map((list) => list.map((placed) => (
          <FramePick key={placed.control.id} placed={placed} to="edit" onPick={yours ? onSelect : undefined} selected={selected} stacked={list.length > 1} />
        )))}
      </g>
      {at.breaks.map((edge, i) => {
        const other = at.breaks[i + 1]
        return i % 2 || !other ? null : <g key={i} pointerEvents="none"><path d={`${line(edge)}L${line([...other].reverse()).slice(1)}Z`} className="gap" /><path d={line(edge)} className="thin" /><path d={line(other)} className="thin" /></g>
      })}
      {rings.flatMap((ringed) => { const ring = boxes[ringed]; return ring ? [<RedRing key={ringed} {...ring} />] : [] })}
    </svg>
  )
}
