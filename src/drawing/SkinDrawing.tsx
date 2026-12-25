import { useId, useMemo } from 'react'
import { skinOf } from '../parts/skins'
import { Between } from './Between'
import { formatLimits, formatMm } from './format'
import type { DrawingProps } from './props'
import { Arrow, BasicDimension, DatumSymbol, FramePick, Leader, line, NoteShapes, Pick } from './shapes'
import { layoutSkin } from './skin-layout'
import { RedRing } from './symbols'

/** A panel of a wing, or the skin around the opening for it: along the wing, and square to that. The player can have both stretches of the skin. */
export function SkinDrawing(props: DrawingProps) {
  const { part, width, height, own = [], active, placing = false, selected, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutSkin(part, width, height), [part, width, height])
  const { text, boxes, plan, round, wide } = at
  const title = useId()
  const body = skinOf(part)
  const long = at.basics.at(-1)?.text ?? ''
  const says = body && `${formatLimits(body.wide)} wide and ${long} long, with its skin curved to R${formatMm(body.shape.radius)} and ${body.shape.holes.at.length} holes`
  return (
    <svg width={width} height={height} viewBox={`0 0 ${at.width} ${at.height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${part.id.replaceAll('-', ' ')}${body?.kind === 'opening' ? ', with an opening' : ''}: ${says ?? ''}`}</title>
      {at.sides.map((s, i) => <path key={i} d={`${line(s)}Z`} className="view" strokeLinejoin="round" />)}
      {at.hatch.length > 0 && <path d={at.hatch.map(line).join('')} className="hatch" />}
      {at.seenFrom && (
        <g pointerEvents="none" fontSize={text} textAnchor="middle">
          {at.seenFrom.arrows.map(([from, to], i) => <g key={i}><path d={line([[from[0] - 7, from[1]], [from[0] + 7, from[1]]])} className="cutting" /><path d={line([from, to])} className="view-line" /><Arrow from={from} to={to} /></g>)}
          {at.seenFrom.letters.map(([x, y], i) => <text key={i} x={x} y={y}>M</text>)}
          <text x={at.seenFrom.title.at[0]} y={at.seenFrom.title.at[1]}>{at.seenFrom.title.text}</text>
        </g>
      )}
      {at.meet && <path d={line(at.meet)} className="faint" />}
      <path d={`${line(plan.outline)}Z`} className="view" />
      {plan.open && <rect {...plan.open} className="view" />}
      {plan.ledge && <rect {...plan.ledge} className="hole" />}
      {at.holes.map((h, i) => <circle key={i} cx={h.at[0]} cy={h.at[1]} r={h.radius} className="hole" />)}

      {at.basics.map(({ name, text: words, ...b }) => <BasicDimension key={name} {...b} text={words} size={text} />)}
      <g>
        <path d={[wide.line, ...wide.from].map(line).join('')} className="thin" />
        <Arrow from={wide.ends[1]} to={wide.ends[0]} />
        <Arrow from={wide.ends[0]} to={wide.ends[1]} />
        <text x={wide.at[0]} y={wide.at[1]} fontSize={text} textAnchor="middle">{wide.text}</text>
      </g>
      {at.faces.map(({ placed, lead }) => <g key={placed.control.id}><Leader points={lead} /><FramePick placed={placed} to="look" onPick={onLook} selected={selected} /></g>)}
      <NoteShapes note={at.note} onPick={onLook} selected={selected} />
      {at.datums.map((d) => <DatumSymbol key={d.letter} {...d} size={text} />)}

      {at.stretches.map(({ feature, line: skin, frames, lead, between }) => {
        const yours = own.includes(feature)
        const [from, to] = [at.letters[feature === own[0] ? 0 : 1]?.letter, at.letters[feature === own[0] ? 1 : 2]?.letter]
        return (
          <g key={feature} className={yours ? 'yours' : undefined}>
            {yours && active === feature && <path d={line(skin)} className="working-line" />}
            {yours && onAttach && (
              <Pick label={`Surface from ${from ?? 'one end'} to ${to ?? 'the other'}`} on={() => { onAttach('surface', feature) }}>
                <path d={line(skin)} className="reach-line target" />
              </Pick>
            )}
            {yours && <path d={line(skin)} className="own-edge" />}
            {frames.map((placed) => <FramePick key={placed.control.id} placed={placed} to={yours ? 'edit' : 'look'} onPick={yours ? onSelect : onLook} selected={selected} stacked={frames.length > 1} />)}
            {between && <Between {...between} size={text} />}
            {frames.length > 0 && <Leader points={lead} />}
          </g>
        )
      })}
      <Leader points={round.lead} />
      <rect {...round.box} className="basic" />
      <text x={round.box.x + round.box.width / 2} y={round.box.y + 13 + text * 0.35} fontSize={text} textAnchor="middle">{round.text}</text>
      {at.letters.map(({ letter, dot, at: [x, y], anchor }) => <g key={letter} fontSize={text - 1}><circle cx={dot[0]} cy={dot[1]} r={3} fill="currentColor" /><text x={x} y={y} textAnchor={anchor}>{letter}</text></g>)}
      {rings.flatMap((ring) => { const box = boxes[ring]; return box ? [<RedRing key={ring} {...box} />] : [] })}
    </svg>
  )
}
