import { useId, useMemo } from 'react'
import { type FlangeSize, layoutFlange } from './flange-layout'
import type { DrawingProps } from './props'
import { Arrow, DatumSymbol, FramePick, grow, Leader, line, NoteShapes, Pick, reach, SectionEnds, SizeAcross } from './shapes'
import { RedRing } from './symbols'

/** The sign for how deep something goes, on the line that the words after it stand on. */
const Depth = ({ x, y, size }: { x: number; y: number; size: number }) => {
  const [top, middle] = [y - size * 0.72, x + 6]
  return <><path d={`M${x},${top}h12M${middle},${top}V${y - 5}`} className="view-line" /><path d={`M${middle},${y}l-3,-6h6Z`} fill="currentColor" /></>
}

/** A round flange with holes on a circle: the view onto its face, and a section through its middle, with every callout. */
export function FlangeDrawing(props: DrawingProps) {
  const { part, width, height, own, placing = false, selected, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutFlange(part, width, height), [part, width, height])
  const { text, boxes, leads, center: [cx, cy], sizes, angle } = at
  const title = useId()
  const lead = (name: string) => { const points = leads[name]; return points && <Leader points={points} /> }
  const words = ({ x, y, words: size, deep }: FlangeSize) => (
    <>
      <text x={x} y={y} fontSize={text + 1}>{size}</text>
      {deep && <><Depth x={deep.x} y={y} size={text + 1} /><text x={deep.x + 17} y={y} fontSize={text + 1}>{deep.words}</text></>}
    </>
  )
  const spoken = ({ words: size, deep }: FlangeSize) => (deep ? `${size}, ${deep.words} deep` : size)
  const [pattern] = sizes
  return (
    <svg width={width} height={height} viewBox={`0 0 ${at.width} ${at.height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${part.id.replaceAll('-', ' ')}: a round flange, ${sizes.map(spoken).join('; ')}`}</title>
      <circle cx={cx} cy={cy} r={at.outside} className="view" />
      <circle cx={cx} cy={cy} r={at.middle} className={at.hollow === undefined ? 'hole' : 'view'} />
      {at.hollow !== undefined && <circle cx={cx} cy={cy} r={at.hollow} className="hole" />}
      {at.circles.map((r) => <circle key={r} cx={cx} cy={cy} r={r} className="center" />)}
      {at.holes.map((h, i) => <circle key={i} cx={h.at[0]} cy={h.at[1]} r={h.radius} className="hole" />)}
      <circle cx={at.index.at[0]} cy={at.index.at[1]} r={at.index.radius} className="hole" />
      {at.cut.map((c, i) => <path key={i} d={`${line(c)}Z`} className="view" />)}
      <path d={at.hatch.map(line).join('')} className="hatch" />
      <path d={at.edges.map(line).join('')} className="view-line" />
      {at.breaks.map((b, i) => <path key={i} d={line(b)} className="thin" />)}
      <SectionEnds ends={at.section} />
      <path d={at.centers.map(line).join('')} className="center" />
      {at.chains.map((c, i) => <path key={i} d={line(c)} className="chain" />)}

      {at.basics.map((b) => (
        <g key={b.name}>
          {lead(b.name)}
          <rect x={b.at[0]} y={b.at[1]} width={b.width} height={26} className="basic" />
          <text x={b.at[0] + b.width / 2} y={b.at[1] + 13 + text * 0.35} fontSize={text} textAnchor="middle">{b.text}</text>
        </g>
      ))}
      <path d={[angle.from, angle.to, angle.arc].map(line).join('')} className="thin" />
      <Arrow from={angle.arc.at(-3) ?? [0, 0]} to={angle.arc.at(-1) ?? [0, 0]} />
      <Arrow from={angle.arc[2] ?? [0, 0]} to={angle.arc[0] ?? [0, 0]} />
      <rect x={angle.at[0] - angle.width / 2} y={angle.at[1] - 13} width={angle.width} height={26} className="basic" />
      <text x={angle.at[0]} y={angle.at[1] + text * 0.35} fontSize={text} textAnchor="middle">{angle.text}</text>
      {at.across.map(({ edge, ...size }) => <SizeAcross key={size.name} {...size} top={edge} size={text} />)}
      {at.flat && <g>{lead('flat')}<FramePick placed={at.flat} to="look" onPick={onLook} selected={selected} /></g>}
      <NoteShapes note={at.note} onPick={onLook} selected={selected} />
      {at.datums.map((d) => <DatumSymbol key={d.letter} {...d} size={text} />)}

      {sizes.map((size) => {
        const yours = own?.includes(size.id) ?? false
        return (
          <g key={size.id} className={yours ? 'yours' : undefined}>
            {yours && size.id === pattern?.id && at.holes.map((h, i) => <circle key={i} cx={h.at[0]} cy={h.at[1]} r={h.radius} className="own-edge" />)}
            {yours && onAttach ? (
              <Pick label={`Size dimension, ${spoken(size)}`} on={() => { onAttach('size') }}>
                <rect {...reach(size.box)} className="reach target" />
                {selected === 'size' && <rect {...grow(size.box, 5)} className="chosen" />}
                <g className="ink">{words(size)}</g>
              </Pick>
            ) : <g className="ink">{words(size)}</g>}
            <g className="ink">{lead(size.id)}</g>
            {size.frames.map((placed) => <FramePick key={placed.control.id} placed={placed} to={yours && onSelect ? 'edit' : 'look'} onPick={yours && onSelect ? onSelect : onLook} selected={selected} stacked={size.frames.length > 1} />)}
          </g>
        )
      })}
      {rings.flatMap((ring) => { const box = boxes[ring]; return box ? [<RedRing key={ring} {...box} />] : [] })}
    </svg>
  )
}
