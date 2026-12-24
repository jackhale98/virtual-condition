import { useId, useMemo } from 'react'
import type { Vec2 } from '../engine'
import { Between } from './Between'
import { layoutBore } from './bore-layout'
import type { Box } from './layout'
import type { DrawingProps } from './props'
import { BasicDimension, DatumSymbol, FramePick, grow, Leader, line, Pick, reach, SizeAcross } from './shapes'
import { RedRing } from './symbols'

/** The two views of a part with one bore, one boss, or holes measured from two sides, with every callout. */
export function BoreDrawing(props: DrawingProps) {
  const { part, width, height, own, placing = false, selected, sizable = false, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutBore(part, width, height), [part, width, height])
  const { text, bore, callout, boxes, leads, onSize, onSurface } = at
  const title = useId()
  const called = bore.thread ? 'thread' : at.others.length ? 'hole' : bore.material === 'internal' ? 'bore' : 'boss'
  const all = [bore.at, ...at.others]
  const words = `${callout.count && `${callout.count} `}${callout.limits}`
  const yours = own?.includes(bore.id)
  const target = yours && onAttach
  const paths = (list: readonly Vec2[][]) => list.map(line).join('')
  const lead = (name: string) => { const points = leads[name]; return points && <Leader points={points} /> }
  const frames = (list: typeof onSize) => list.map((placed) => (
    <FramePick key={placed.control.id} placed={placed} to="edit" onPick={yours ? onSelect : undefined} selected={selected} stacked={list.length > 1} />
  ))
  const sizeText = (
    <text x={callout.x} y={callout.y} fontSize={text + 1} className={yours && sizable ? 'blue' : undefined}>
      {callout.count && <tspan className={yours ? 'blue' : ''}>{callout.count} </tspan>}{callout.limits}
    </text>
  )

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${part.id.replaceAll('-', ' ')} with ${all.length > 1 ? `${all.length} ${called}s, ${callout.count || 'no count'}` : `one ${called}`}, ${bore.thread ? callout.limits : `diameter ${callout.limits.slice(1)}`}`}</title>
      {at.circles.map((c, i) => <circle key={i} cx={c.at[0]} cy={c.at[1]} r={c.radius} className="view" />)}
      <path d={paths(at.seen)} className="view" />
      <path d={paths(at.hidden)} className="hidden" />
      {at.chains.map((c, i) => <path key={i} d={line(c)} className="chain" />)}
      {all.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={bore.radius * (bore.thread ? 0.76 : 1)} className={called === 'boss' ? 'view' : 'hole'} />
          {/* A thread is drawn as a thin line three quarters of the way round. */}
          {bore.thread && <path d={`M${x},${y - bore.radius}A${bore.radius},${bore.radius} 0 1 0 ${x + bore.radius},${y}`} className="faint" />}
        </g>
      ))}
      <path d={paths(at.centers)} className="center" />

      {at.basics.map((b) => <BasicDimension key={b.name} from={b.from} to={b.to} at={b.at} text={b.text} size={text} upright={b.upright} aside={b.aside} />)}
      {at.sizes.map((s) => <SizeAcross key={s.name} {...s} top={at.side.y} size={text} />)}
      {at.locked.map((placed) => (
        <g key={placed.control.id}>
          <FramePick placed={placed} to="look" onPick={onLook} selected={selected} />
          {lead(placed.control.id)}
        </g>
      ))}
      {at.notes.map((n) => <g key={n.name}><text x={n.x} y={n.y} fontSize={text + 1}>{n.words}</text>{lead(n.name)}</g>)}
      {at.between && <Between {...at.between} size={text} />}
      <g fontSize={text - 1}>
        {at.ends.map((e) => (
          <g key={e.letter}>
            <circle cx={e.at[0]} cy={e.at[1]} r={3} fill="currentColor" />
            <text x={e.words[0]} y={e.words[1]} textAnchor={e.end ? 'end' : 'start'}>{e.letter}</text>
          </g>
        ))}
      </g>
      {at.datums.map((d) => <DatumSymbol key={d.letter} {...d} size={text} />)}

      <g className={yours ? 'yours' : undefined}>
        {target ? (
          <Pick label={`Size dimension, ${words}`} on={() => { onAttach('size') }}>
            <rect {...reach(boxes.callout as Box)} className="reach target" />
            {selected === 'size' && <rect {...grow(boxes.callout as Box, 5)} className="chosen" />}
            <g className="ink">{sizeText}</g>
          </Pick>
        ) : <g className="ink">{sizeText}</g>}
        <g className="ink">{lead('callout')}</g>
        {target && (
          <Pick label={`Surface of ${all.length > 1 ? 'a' : 'the'} ${called}`} on={() => { onAttach('surface') }}>
            <circle cx={bore.at[0]} cy={bore.at[1]} r={Math.max(22, bore.radius + 8)} className="reach target round" />
          </Pick>
        )}
        {frames(onSize)}
        {onSurface[0] && lead(onSurface[0].control.id)}
        {frames(onSurface)}
      </g>
      {rings.flatMap((name) => { const box = boxes[name]; return box ? [<RedRing key={name} {...box} />] : [] })}
    </svg>
  )
}
