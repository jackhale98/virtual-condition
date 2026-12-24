import type { Vec2 } from '../../engine'
import { between, blow, box, circle, hull, type Kit, type Moves, type Now, type Piece, walls } from './kit'

/** The bushing in the end of the stick, and the pin that goes through it and both ears of the bucket. */
export type BucketFit = {
  pin: { size: number; length: number }
  /** The bushing as it stands in the stick: half its outside, its flange, and how long it is. */
  bushing: { radius: number; collar: number; length: number }
  play: number
}

const [YELLOW, DARK, STEEL, WOOD, RUBBER] = ['#eab54a', '#d79a3a', '#a9b3ae', '#c08a54', '#57443a']
/** How thick each ear is, and the room beside the stick. */
const [EAR, ROOM] = [16, 2]
/** The side of the bucket, from its top plate round the back to the lip. The mouth is open toward the viewer. */
const BACK: Vec2[] = [[170, -44], [178, -22], [172, 18], [148, 46], [104, 58], [58, 50], [50, -36]]
const TOOTH: Vec2[] = [[170, -44], [171, -68], [175, -68], [181, -40]]

/** How high the bushing stands on the bench, on the lower ear. */
const BUSHING_AT = EAR + ROOM
/** The head of the pin rests on the upper ear. */
const HEAD = { radius: 28, height: 9 }

/** An excavator's bucket, on its side on the bench, on the end of the stick that carries it. */
export function bucketKit({ pin, bushing, play }: BucketFit): Kit {
  const top = BUSHING_AT + bushing.length
  const upper = top + ROOM
  const [low, high] = [10, upper + EAR - 10]
  const eye = pin.size / 2 + 2
  const ear = hull([...circle([0, 0], pin.size / 2 + 13), [56, -34], [56, 46]])
  const bucket = (shape: Piece['shape'], from: number, to: number, color = YELLOW): Piece => ({ moves: 'bucket', shape, from, to, color })
  const wide = high - low
  const teeth = [0.02, 0.29, 0.56, 0.83].map((k) => bucket(TOOTH, low + k * wide, low + (k + 0.15) * wide, STEEL))
  const pieces: Piece[] = [
    { moves: 'stick', shape: { at: [0, 0], radius: bushing.radius + 15 }, from: BUSHING_AT + bushing.collar, to: top, holes: [{ at: [0, 0], radius: bushing.radius }], color: YELLOW },
    { moves: 'stick', shape: [[-330, -32], [-bushing.radius - 9, -22], [-bushing.radius - 9, 22], [-330, 32]], from: BUSHING_AT + 10, to: top - 6, color: YELLOW },
    { moves: 'stick', shape: box([-330, -bushing.radius - 26], [-15, 15]), from: top - 6, to: top - 3, color: DARK },
    ...[[0, EAR], [upper, upper + EAR]].map(([from = 0, to = 0]): Piece => ({ ...bucket(ear, from, to, DARK), holes: [{ at: [0, 0], radius: eye }] })),
    bucket(hull(BACK), low, low + 5), bucket(hull(BACK), high - 5, high),
    ...walls(BACK, 5).map((wall) => bucket(wall, low + 5, high - 5)),
    ...teeth,
    { moves: 'mallet', shape: { at: [0, 0], radius: 17 }, from: 0, to: 34, color: RUBBER },
    { moves: 'mallet', shape: box([10, 118], [-4, 4]), from: 13, to: 21, color: WOOD },
  ]

  const moves = ({ run, fate, top: head = top + pin.length }: Now): Moves => {
    if (fate === 'tight') {
      // Three blows on the head of the pin, which is still sticking out of the bushing.
      const blows = [0.24, 0.5, 0.76]
      const [near] = blows.filter((at) => run <= at + 0.14)
      const up = near === undefined ? between(run, 0.9, 1) : Math.min(1, Math.abs(run - near) / 0.12)
      return {
        groups: { mallet: { shift: [0, 0, head + 34 * up + (run <= 0 || run >= 1 ? 400 : 0)], turn: 0.35, gone: run <= 0 || run >= 1 } },
        bangs: blows.map((at) => ({ at: [0, -8, head + 2], hard: blow(run, at, 0.16) })),
      }
    }
    const digging = Math.sin(between(run, 0.02, 0.98) * 4 * Math.PI)
    if (fate !== 'loose') return { groups: { bucket: { turn: -0.34 * digging }, mallet: { gone: true } }, turn: -0.34 * digging }
    // It hangs back until the play is taken up, and lands with a knock at the end of every swing.
    const knocks = [0.1, 0.24, 0.38, 0.52, 0.66, 0.8]
    const count = knocks.filter((at) => run >= at).length
    const last = knocks[count - 1]
    const [now, then] = [count % 2 ? 1 : -1, count > 1 ? (count % 2 ? -1 : 1) : 0]
    const shaken = last === undefined || run >= 1 ? 0 : 0.05 * Math.sin((run - last) * 140) * Math.exp(-(run - last) * 22)
    const slid = last === undefined ? 0 : then + (now - then) * between(run, last, last + 0.02)
    const turn = -0.26 * digging + shaken
    return {
      groups: { bucket: { turn, shift: [2.6 * slid * (run < 1 ? 1 : 0), 0, 0] }, mallet: { gone: true } },
      bangs: knocks.map((at, i) => ({ at: [i % 2 ? -30 : 34, -30, upper + EAR + 3], hard: blow(run, at, 0.12) })),
      slide: run < 1 ? slid : 0, turn,
    }
  }

  const half = pin.size / 2
  return {
    name: 'bucket', pieces, holds: { foot: 0, low: BUSHING_AT, waits: 12, long: pin.length }, room: { wide: 250, deep: 54 }, fromLeft: ['stick'], runs: 'after', moves,
    says: {
      works: { title: 'The bucket digs without a rattle', line: 'The bucket curls on the pin, smooth and quiet.' },
      loose: { title: 'The bucket rattles', line: 'The bucket knocks from side to side on the pin with every swing.' },
      tight: { title: 'The pin will not go in', line: 'Not even with a mallet.' },
    },
    sheet: {
      about: 'an excavator bucket on the end of the stick, cut open through its pin',
      front: { u: [-92, 74], z: [-4, upper + EAR + HEAD.height + 4] }, above: { v: [-70, 62], z: high - 1 },
      also: [[bushing.radius + 6, BUSHING_AT, BUSHING_AT + bushing.collar], [bushing.radius, BUSHING_AT, top]].map(([radius = 0, from = 0, to = 0]) => ({ moves: 'bushing', shape: { at: [0, 0], radius }, from, to, holes: [{ at: [0, 0], radius: half + 0.6 }], color: STEEL })),
      mine: [{ u: [-half, half], z: [0, pin.length - HEAD.height] }, { u: [-HEAD.radius, HEAD.radius], z: [pin.length - HEAD.height, pin.length] }],
      names: [{ text: 'Pin', at: [0, pin.length - 3], mine: true }, { text: 'Bucket ear', at: [half + 8, upper + EAR / 2] }, { text: 'Bushing', at: [half + 3, top - 14] }, { text: 'Stick', at: [-bushing.radius - 9, BUSHING_AT + bushing.length / 2] }],
      notes: [`Never more than ${play} of play in the bushing, or the bucket rattles.`, 'Every pin has to go into every bushing by hand, out in the field.', 'The pin is bolted to the ears, so it only turns in the bushing.'],
    },
  }
}
