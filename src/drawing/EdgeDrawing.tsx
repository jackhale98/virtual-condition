import { useId, useMemo } from 'react'
import type { Vec2 } from '../engine'
import { layoutEdge } from './edge-layout'
import { formatMm } from './format'
import type { DrawingProps } from './props'
import { Arrow, BasicDimension, DatumSymbol, FramePick, Leader, line, Pick, SizeAcross } from './shapes'
import { RedRing } from './symbols'

/** The two views of a plate with a rounded corner, with every callout. */
export function EdgeDrawing(props: DrawingProps) {
  const { part, width, height, own, placing = false, selected, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutEdge(part, width, height), [part, width, height])
  const { front, side, edge, text, round, frames, lead, note, boxes, dimensions, long, end, flatness } = at
  const title = useId()
  const yours = own === edge.id
  const [across, up] = [edge.stations[0]?.[0] ?? 0, edge.stations.at(-1)?.[1] ?? 0]
  const [from, to] = edge.between ?? []
  const floor = front.y + front.height
  const [corner, top] = [at.own[0] as Vec2, at.own.at(-1) as Vec2]
  const roundText = `R${formatMm(round.radius)}`
  const roundWidth = roundText.length * text * 0.62 + 12
  const name = `Edge from ${from ?? 'one end'} to ${to ?? 'the other'}`

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${part.id.replaceAll('-', ' ')}: ${formatMm(across)} by ${formatMm(up)}, with one corner rounded to ${roundText}`}</title>
      <path d={`${line(at.outline)}Z`} className="view" />
      <rect {...side} className="view" />
      <path d={`M${side.x},${front.y + round.radius * at.scale}h${side.width}`} className="faint" />

      <BasicDimension from={[front.x, floor]} to={[front.x + front.width, floor]} at={dimensions.below} text={formatMm(across)} size={text} />
      <BasicDimension upright from={[(at.own.at(-2)?.[0] ?? 0) + 4, front.y]} to={[front.x + front.width, floor]} at={dimensions.beside} text={formatMm(up)} size={text} />
      {at.sizes.map((s) => <SizeAcross key={s.name} {...s} top={side.y} size={text} />)}
      <path d={line([round.box, round.tip])} className="thin" />
      <Arrow from={round.box} to={round.tip} />
      <rect x={round.box[0] - roundWidth / 2} y={round.box[1] - 13} width={roundWidth} height={26} className="basic" />
      <text x={round.box[0]} y={round.box[1] + text * 0.35} fontSize={text} textAnchor="middle">{roundText}</text>

      {long && (
        <g>
          <FramePick placed={long} to="look" onPick={onLook} selected={selected} />
          <Leader points={[[long.x + 22, long.y], [long.x + 22, floor]]} />
        </g>
      )}
      {end && (
        <g>
          <FramePick placed={end} to="look" onPick={onLook} selected={selected} />
          <Leader points={[[end.x + 13, end.y + end.shape.height], [end.x + 13, front.y + front.height * 0.27], [front.x, front.y + front.height * 0.27]]} />
        </g>
      )}
      {flatness && (
        <g>
          <FramePick placed={flatness} to="look" onPick={onLook} selected={selected} />
          <Leader points={[[flatness.x + flatness.shape.width - 10, flatness.y], [flatness.x + flatness.shape.width - 10, floor + 8], [side.x + side.width, floor - 14]]} />
        </g>
      )}
      {at.datums.map((d) => <DatumSymbol key={d.letter} {...d} size={text} />)}

      <g className={yours ? 'yours' : undefined}>
        {yours && onAttach && (
          <Pick label={name} on={() => { onAttach('surface') }}>
            <path d={line(at.own)} className="reach-line target" />
          </Pick>
        )}
        {yours && <path d={line(at.own)} className="own-edge" />}
        {frames.length > 0 && (
          <>
            {frames.map((placed) => <FramePick key={placed.control.id} placed={placed} to="edit" onPick={yours ? onSelect : undefined} selected={selected} stacked={frames.length > 1} />)}
            {from && to && (
              <g transform={`translate(${note[0]},${note[1]})`} fontSize={text}>
                <text>{from}</text>
                <path d={`M17,${-text * 0.35}h18`} className="thin" />
                <Arrow from={[30, -text * 0.35]} to={[16, -text * 0.35]} />
                <Arrow from={[20, -text * 0.35]} to={[36, -text * 0.35]} />
                <text x={41}>{to}</text>
              </g>
            )}
            <Leader points={[lead.from, lead.to]} />
          </>
        )}
      </g>
      {from && to && (
        <g fontSize={text - 1}>
          <circle cx={corner[0]} cy={corner[1]} r={3} fill="currentColor" />
          <circle cx={top[0]} cy={top[1]} r={3} fill="currentColor" />
          <text x={corner[0] + 7} y={corner[1] + text}>{from}</text>
          <text x={top[0] - 8} y={top[1] + 5} textAnchor="end">{to}</text>
        </g>
      )}
      {rings.flatMap((ring) => { const box = boxes[ring]; return box ? [<RedRing key={ring} {...box} />] : [] })}
    </svg>
  )
}
