import { useId, useMemo } from 'react'
import type { Vec2 } from '../engine'
import { type Box, layoutPlate, type PlacedFrame } from './layout'
import type { DrawingProps } from './props'
import { formatMm } from './format'
import { BasicDimension, DatumSymbol, FramePick, grow, Leader, Pick, reach, SizeAcross } from './shapes'
import { RedRing } from './symbols'

/** The two views of a plate with holes or pins, with every callout. */
export function PlateDrawing(props: DrawingProps) {
  const { part, width, height, own, placing = false, selected, sizable = false, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutPlate(part, width, height), [part, width, height])
  const { front, side, holes, radius, callout, text, pattern, boxes } = at
  const title = useId()
  const profileY = at.profile ? at.profile.y + at.profile.shape.height / 2 : 0
  const pins = pattern.material === 'external'
  const yours = own?.includes(pattern.id)
  const [first, , , last] = holes as [Vec2, Vec2, Vec2, Vec2]
  const xs = [...new Set(holes.map(([x]) => x))].sort((a, b) => a - b)
  const ys = [...new Set(holes.map(([, y]) => y))].sort((a, b) => a - b)
  const faceX = at.faceRight ? side.x + side.width : boxes[`datum ${at.datums.find((d) => d.toward !== 'down')?.letter ?? ''}`]?.x ?? side.x
  // The pins stand out to the left of the plate.
  const plateX = at.sizes.find((s) => s.name === 'thickness')?.from ?? side.x
  const edgeOf = ([x, y]: Vec2, toward: Vec2): Vec2 => {
    const d = Math.hypot(toward[0] - x, toward[1] - y) || 1
    return [x + ((toward[0] - x) / d) * radius, y + ((toward[1] - y) / d) * radius]
  }
  const bend: Vec2 = [Math.min(callout.x - 18, first[0] - 2), callout.y - text * 0.35]
  const holeWord = pins ? 'pin' : 'hole'

  const frames = (list: readonly PlacedFrame[]) => list.map((placed) => (
    <FramePick key={placed.control.id} placed={placed} to="edit" onPick={yours ? onSelect : undefined} selected={selected} stacked={list.length > 1} />
  ))
  const locked = (placed: PlacedFrame) => <FramePick placed={placed} to="look" onPick={onLook} selected={selected} />

  const sizeText = (
    <text x={callout.x} y={callout.y} fontSize={text + 1}>
      {callout.count && <tspan className={yours ? 'blue' : ''}>{callout.count} </tspan>}<tspan className={yours && sizable ? 'blue' : ''}>{callout.limits}</tspan>
    </text>
  )
  const target = yours && onAttach

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${part.id.replaceAll('-', ' ')}: ${holes.length} ${holeWord}s, ${callout.count || 'no count'}, diameter ${callout.limits.slice(1)}`}</title>
      <rect {...front} className="view" />
      {pins && <path d={ys.map((y) => `M${plateX},${y - radius}H${side.x}V${y + radius}H${plateX}`).join('')} className="view" />}
      <rect x={plateX} y={side.y} width={side.x + side.width - plateX} height={side.height} className="view" />
      {!pins && <path d={ys.map((y) => `M${side.x},${y - radius}h${side.width}M${side.x},${y + radius}h${side.width}`).join('')} className="hidden" />}
      <path d={ys.map((y) => `M${side.x - 9},${y}H${side.x + side.width + 9}`).join('')} className="center" />
      {holes.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={radius} className={pins ? 'view' : 'hole'} />
          <path d={`M${x - radius - 10},${y}H${x + radius + 10}M${x},${y - radius - 10}V${y + radius + 10}`} className="center" />
        </g>
      ))}

      <BasicDimension from={[xs[0] ?? 0, front.y + front.height - 10]} to={[xs.at(-1) ?? 0, front.y + front.height - 10]} at={front.y + front.height + 20} text={formatMm((pattern.centers[0]?.[0] ?? 0) * 2)} size={text} />
      <BasicDimension from={[front.x + 10, ys[0] ?? 0]} to={[front.x + 10, ys.at(-1) ?? 0]} at={26} text={formatMm((pattern.centers[0]?.[1] ?? 0) * 2)} size={text} />
      <BasicDimension from={[front.x, front.y + front.height]} to={[front.x + front.width, front.y + front.height]} at={at.outer.below} text={formatMm(at.outer.across)} size={text} />
      <BasicDimension from={[front.x + front.width, front.y]} to={[front.x + front.width, front.y + front.height]} at={at.outer.beside} text={formatMm(at.outer.up)} size={text} />
      {at.sizes.map((s) => <SizeAcross key={s.name} {...s} top={side.y} size={text} />)}

      {at.profile && (
        <g>
          {locked(at.profile)}
          <Leader points={[[at.profile.x + at.profile.shape.width, profileY], [at.profile.lead, profileY], [at.profile.lead, front.y]]} />
          <circle cx={at.profile.lead} cy={profileY} r={5.5} className="around" />
        </g>
      )}
      {at.flatness && (
        <g>
          {locked(at.flatness)}
          <Leader points={pins
            ? [[at.flatness.x + 20, at.flatness.y], [at.flatness.x + 20, front.y + front.height + 8], [plateX, front.y + front.height - 12]]
            : [[at.flatness.x + at.flatness.shape.width - 10, at.flatness.y], [at.flatness.x + at.flatness.shape.width - 10, front.y + front.height + 8], [faceX, front.y + front.height - 12]]} />
        </g>
      )}

      <g className={yours ? 'yours' : undefined}>
        {target ? (
          <Pick label={`Size dimension, ${callout.count} ${callout.limits}`} on={() => { onAttach('size') }}>
            <rect {...reach(boxes.callout as Box)} className="reach target" />
            {selected === 'size' && <rect {...grow(boxes.callout as Box, 5)} className="chosen" />}
            <g className="ink">{sizeText}</g>
          </Pick>
        ) : <g className="ink">{sizeText}</g>}
        <g className="ink"><Leader points={[[callout.x - 5, bend[1]], bend, edgeOf(first, bend)]} /></g>
        {target && (
          <Pick label={`Surface of a ${holeWord}`} on={() => { onAttach('surface') }}>
            <circle cx={last[0]} cy={last[1]} r={Math.max(22, radius + 8)} className="reach target round" />
          </Pick>
        )}
        {frames(at.onSize)}
        {at.onSurface[0] && (
          <Leader points={[[at.onSurface[0].x + at.onSurface[0].shape.width / 2, at.onSurface[0].y + at.onSurface.length * at.onSurface[0].shape.height], edgeOf(last, [at.onSurface[0].x, at.onSurface[0].y])]} />
        )}
        {frames(at.onSurface)}
      </g>
      {at.datums.map((d) => <DatumSymbol key={d.letter} {...d} size={text} />)}
      {rings.flatMap((name) => { const box = boxes[name]; return box ? [<RedRing key={name} {...box} />] : [] })}
    </svg>
  )
}
