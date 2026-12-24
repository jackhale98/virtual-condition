import { useId, useMemo } from 'react'
import type { Vec2 } from '../engine'
import { textWidth } from './glyphs'
import type { DrawingProps } from './props'
import { layoutShaft, type PlacedJournal } from './shaft-layout'
import { Arrow, DatumSymbol, FramePick, Leader, line, Pick, reach, SizeAcross } from './shapes'
import { RedRing } from './symbols'

/** A shaft seen from the side, with every callout. One view is enough for a part that is round all the way along. */
export function ShaftDrawing(props: DrawingProps) {
  const { part, width, height, own: ownId, placing = false, selected, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutShaft(part, width, height), [part, width, height])
  const { own: { box, id }, journals, callout, text, lines, axis, boxes } = at
  const title = useId()
  const yours = ownId?.includes(id)
  const target = yours && onAttach
  const [first, last] = journals as [PlacedJournal, PlacedJournal]
  const foot = box.y + box.height
  const sizeText = <text x={callout.x} y={callout.y} fontSize={text + 1}>{callout.limits}</text>
  const sizeX = lines.size.at(-1)?.[0] ?? box.x

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${part.id.replaceAll('-', ' ')}: diameter ${callout.limits.slice(1)} between two journals of diameter ${first.limits.slice(1)}`}</title>
      {[first.box, box, last.box].map((b, i) => <rect key={i} {...b} className="view" />)}
      <path d={`M${first.box.x - 14},${axis}H${last.box.x + last.box.width + 14}`} className="center" />

      {at.lengths.map((s, i) => <SizeAcross key={s.name} {...s} top={[i ? foot : first.box.y + first.box.height, i < 2 ? foot : last.box.y + last.box.height]} size={text} />)}
      {journals.map((j, side) => <JournalShapes key={j.id} journal={j} out={side ? 1 : -1} text={text} leader={lines[j.frame?.control.id ?? '']} onLook={onLook} selected={selected} />)}

      <g className={yours ? 'yours' : undefined}>
        {target && (
          <Pick label="Surface of the shaft, between the journals" on={() => { onAttach('surface') }}>
            <rect {...reach(box)} className="reach target" />
          </Pick>
        )}
        {yours && <path d={`M${box.x},${box.y}h${box.width}M${box.x},${foot}h${box.width}`} className="own-edge" />}
        <g className="ink">
          <path d={line(lines.size)} className="thin" />
          <Arrow from={[sizeX, axis]} to={[sizeX, box.y]} />
          <Arrow from={[sizeX, axis]} to={[sizeX, foot]} />
        </g>
        {target ? (
          <Pick label={`Size dimension, ${callout.limits}`} on={() => { onAttach('size') }}>
            <rect {...reach(boxes.callout as NonNullable<typeof boxes.callout>)} className="reach target" />
            <g className="ink">{sizeText}</g>
          </Pick>
        ) : <g className="ink">{sizeText}</g>}
        {lines.surface && <Leader points={lines.surface} />}
        {[at.onSize, at.onSurface].map((list) => list.map((placed) => (
          <FramePick key={placed.control.id} placed={placed} to="edit" onPick={yours ? onSelect : undefined} selected={selected} stacked={list.length > 1} />
        )))}
      </g>
      {rings.flatMap((name) => { const ring = boxes[name]; return ring ? [<RedRing key={name} {...ring} />] : [] })}
    </svg>
  )
}

/** The size of a journal beside the end of the shaft, with the datum symbol in line with it, and its locked frame. */
function JournalShapes({ journal, out, text, leader, onLook, selected }: { journal: PlacedJournal; out: 1 | -1; text: number; leader: readonly Vec2[] | undefined; onLook: DrawingProps['onLook']; selected: string | undefined }) {
  const { box, beside, limits, words: [x, y], frame, datum } = journal
  const end = out > 0 ? box.x + box.width : box.x
  const [top, foot] = [box.y, box.y + box.height]
  const middle = y - text * 0.35
  const near = out > 0 ? x + textWidth(limits, text) + 4 : x - 4
  return (
    <g>
      <path d={`M${end + 3 * out},${top}H${beside + 6 * out}M${end + 3 * out},${foot}H${beside + 13 * out}M${beside},${foot}V${middle}H${near}`} className="thin" />
      <Arrow from={[beside, top + 20]} to={[beside, top]} />
      <Arrow from={[beside, foot - 20]} to={[beside, foot]} />
      <text x={x} y={y} fontSize={text}>{limits}</text>
      {leader && <Leader points={leader} />}
      {frame && <FramePick placed={frame} to="look" onPick={onLook} selected={selected} />}
      {datum && <DatumSymbol {...datum} size={text} />}
    </g>
  )
}
