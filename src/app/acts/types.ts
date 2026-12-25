import type { Control, Fault, FeatureState, Lowered, Part, ReleaseStep, SectionLine, SizeLimits, Trial, Vec2, Verdict, WorstAim, WorstDistance, WorstEntry, WorstFim, WorstGap, WorstLowering, WorstOffset, WorstPlay, WorstRoom, WorstRow, WorstScrews, WorstShells, WorstSlab, WorstThickness, WorstStep, WorstWall } from '../../engine'
import type { AimPose } from '../../stage/aim-film'
import type { BorePose, BoreSeat } from '../../stage/bore-film'
import type { BoreBody, BoreShape } from '../../stage/bore-shape'
import type { GearPair, Kit } from '../../parts/machines'
import type { BuiltPose } from '../../stage/built-film'
import type { BuiltZone } from '../../stage/built-scenery'
import type { BuiltBody, BuiltShape } from '../../stage/built-shape'
import type { EdgeLines, EdgePose } from '../../stage/edge-film'
import type { EdgeShape } from '../../stage/edge-shape'
import type { Exaggeration } from '../../stage/exaggerate'
import type { MountPose } from '../../stage/mount-film'
import type { MountShape } from '../../stage/mount-shape'
import type { HalfBody } from '../../parts/halves'
import type { RailBody } from '../../parts/rails'
import type { RailPose, RailSeat } from '../../stage/rail-film'
import type { LowerPose } from '../../stage/lower-film'
import type { LowerBody, LowerShape } from '../../stage/lower-shape'
import type { RowPose } from '../../stage/row-film'
import type { RowMade, RowPlan, RowShape } from '../../stage/row-shape'
import type { RotorPose } from '../../stage/rotor-film'
import type { RotorPlan, RotorShape } from '../../stage/rotor-shape'
import type { RailShape } from '../../stage/rail-shape'
import type { TurboFit } from '../../parts/turbo'
import type { TurboPose } from '../../stage/turbo-film'
import type { ShellsPose } from '../../stage/shells-film'
import type { ShellsShape } from '../../stage/shells-shape'
import type { PlugPose } from '../../stage/plug-film'
import type { PlugShape } from '../../stage/plug-shape'
import type { ShaftPose } from '../../stage/shaft-film'
import type { ScrewPose } from '../../stage/screw-film'
import type { ScrewBody, ScrewShape } from '../../stage/screw-shape'
import type { SkinPose } from '../../stage/skin-film'
import type { SkinPlan, Skins } from '../../stage/skin-shape'
import type { SlabPose } from '../../stage/slab-film'
import type { SlabShape } from '../../stage/slab-shape'
import type { ShaftPlan, ShaftShape } from '../../stage/shaft-shape'
import type { Pose, Stop, Timeline } from '../../stage/timeline'
import type { FrameName } from '../attempt'
import type { Note, ShopNote } from '../words'
import type { PlateLetters } from './plate-body'
import type { PlugPlan } from './plug-words'
import type { SlabPlan } from './slab-words'

/*
 * An act is everything the puzzle screen needs for one kind of feature that the player controls. The
 * screen and the bench know nothing about holes or edges themselves. A new kind brings four files: its
 * act, its words, what it looks like while the drawing is edited, and its bench half, which alone loads
 * the 3D. `index.ts` picks the act for a puzzle and `Bench.tsx` picks the bench half for a scene.
 */

/** Where the player has set the as-made rules. Each act names its own, and whatever is left out takes its usual place. */
export type Chosen = Readonly<Record<string, number>>

/** One as-made rule. */
export type Slider = {
  key: string
  label: string
  value: number
  min: number
  max: number
  step: number
  /** Words for the two ends, in place of numbers. */
  ends?: readonly [string, string]
  spoken: string
  readout: string
}

export type ActView = {
  id: string
  label: string
  /** Shows what the player's own frames do. The other views show the locked ones. */
  own: boolean
  /** The feature that it is about, where the player controls several and each has a view of its own. */
  on?: string
}

/** What the screen shows while the drawing is being edited. */
export type Desk = { sliders: readonly Slider[]; notes: readonly Note[]; scene: Scene; /** How much larger errors are drawn. */ scale: string }

/** What plays after the shop has made the worst part. */
export type Film = {
  duration: number
  stops: readonly Stop[]
  leftAt: (time: number) => number | undefined
  /** The step that shows what the shop's note says, so the note can wait for it. */
  tells: Stop | undefined
  sceneAt: (time: number, playing: boolean, scrapping: boolean) => Scene
  scale: string
}

/** Where the player's features are on several parts, `part` and `drawing` are the first of those, and `also` the others. */
export type Act = {
  /** The first view is where the screen starts, and where it goes back to. */
  views: readonly ActView[]
  /** The view that shows what a frame does. `on` is the feature that a locked frame is about, or the player's own on that part where they have several parts. */
  viewOf: (frame: FrameName | Control['characteristic'], locked: boolean, on?: string) => string
  /** Whether callouts on this feature say how many of it there are. */
  counted: boolean
  /** What to do once a control has been picked, or a place for it. */
  whereTo: string
  /** `on` is the feature it is on, where the player controls several. */
  placeName: (attach: 'size' | 'surface', on?: string) => string
  desk: (part: Part, view: string, chosen: Chosen, small: boolean, ...also: readonly Part[]) => Desk
  film: (drawing: Part, verdict: Verdict, ...also: readonly Part[]) => Film | undefined
  verdict: (verdict: Verdict, drawing: Part, ...also: readonly Part[]) => ShopNote
  step: (step: ReleaseStep) => string
  /** For puzzles where the player chooses between finished drawings, and shows what is wrong with one by making a part. */
  proves?: {
    /** The part that the sliders describe, as the judge knows it, and in a few words. */
    made: (chosen: Chosen) => { state: FeatureState; words: string }
    /** Why such a part does not show that this shop's drawing has that fault. */
    not: (shop: string, fault: Fault, trial: Trial, chosen: Chosen) => string
  }
}

/** One part the drawing allows, held above what it goes on. `alone` leaves everything else off the bench. */
type Live = { mode: 'live'; part: Part; feature: string; made: Chosen; view: string; alone?: boolean }
type Release<P> = { mode: 'release'; timeline: Timeline<P>; time: number; playing: boolean; focus: number; scrapping: boolean }

export type HolesPlan = { outline: readonly Vec2[]; centers: readonly Vec2[]; /** What one thing in a hole is called. */ mate: string; /** The part goes over a second one like itself, with loose bolts through both. */ bolted?: boolean }
export type HolesScene = { kind: 'holes'; plan: HolesPlan; show: Exaggeration } & (Live | (Release<Pose> & { section: SectionLine }))

/** The shape at true size, for the stops, and the letters that stand on them. */
export type EdgePlan = { shape: EdgeShape; letters: Readonly<Record<'x' | 'y' | 'z', string>>; ends: readonly [string, string] }
export type EdgeScene = { kind: 'edge'; plan: EdgePlan; shape: EdgeShape } & (Live | (Release<EdgePose> & { lines: EdgeLines; worst: WorstStep }))

export type ShaftScenePlan = ShaftPlan & { letters: readonly [string, string] }
export type ShaftScene = { kind: 'shaft'; plan: ShaftScenePlan; shape: ShaftShape } & ((Live & { /** The only space to draw, on a page that is about that one. */ only?: 'form' }) | (Release<ShaftPose> & { worst: WorstFim }))

/** The letters of the datums, by what each one is on this part. */
export type BorePlan = { body: BoreBody; letters: Readonly<Partial<Record<BoreSeat, string>>> }
export type BoreScene = { kind: 'bore'; plan: BorePlan; shape: BoreShape } & (Live | (Release<BorePose> & { worst: WorstOffset | WorstWall }))

/** `inside` shows a pin already in its hole, cut open and against one side, as the page about size limits does. */
export type PlugScene = { kind: 'plug'; plan: PlugPlan; shape: PlugShape } & ((Live & { inside?: boolean }) | (Release<PlugPose> & { worst: WorstEntry | WorstPlay }))

export type SlabScene = { kind: 'slab'; plan: SlabPlan; shape: SlabShape } & (Live | (Release<SlabPose> & { worst: WorstSlab | WorstThickness }))

/** What the screws go through: what it is called, the size of its holes, and the least that any of them leaves open. */
export type ScrewPlan = { feature: string; body: ScrewBody; letters: PlateLetters; cover: string; hole?: SizeLimits; opening?: number }
export type ScrewScene = { kind: 'screws'; plan: ScrewPlan; shape: ScrewShape } & (Live | (Release<ScrewPose> & { worst: WorstScrews; drawing: Part; line: { through: Vec2; direction: Vec2 } }))

/**
 * `own` is the bore that the player controls, and `from` the one it can be measured from, both by their place in the body.
 * `pair` is there when a pair of gears runs in two of them.
 */
export type BuiltPlan = {
  body: BuiltBody
  own: number
  from: number | undefined
  letters: PlateLetters & { readonly axis?: string }
  pair: { machine: GearPair; from: number; to: number } | undefined
}
export type BuiltScene = { kind: 'built'; plan: BuiltPlan; shape: BuiltShape } & (Live | (Release<BuiltPose> & { worst: WorstDistance; /** The player's own zone, around the axis in it. */ zone: BuiltZone | undefined }))

/** A part made from pieces with a beam along its one bore, how deep that is at least, how high the mark is, and how far from the middle of it the beam may land. */
export type AimPlan = BuiltPlan & { machine: Kit & { beam: NonNullable<Kit['beam']> }; depth: number; distance: number; limit: number }
export type AimScene = { kind: 'aim'; plan: AimPlan; shape: BuiltShape } & (Live | (Release<AimPose> & { worst: WorstAim; zone: BuiltZone | undefined }))

/** One bracket of a row, the hole that one pin goes through in all of them, and what they are on. */
export type MountPlan = { shape: MountShape; letters: PlateLetters & { readonly /** The side across from the long one, where that is a datum too. */ behind?: string }; /** Left out in the handbook, where nothing is made. */ machine?: Kit | undefined }
export type MountScene = { kind: 'mount'; plan: MountPlan; shape: MountShape } & (Live | (Release<MountPose> & { worst: WorstRow; zone: number }))

/**
 * One half of a housing, and what lies between it and its mirror image. `rejects` are halves that were turned down before:
 * how far the groove of each is outside its true profile. `letters` are those of its face and its two holes.
 */
export type ShellsPlan = { body: HalfBody; letters: Readonly<Record<'face' | 'first' | 'second', string>>; motor?: SizeLimits | undefined; play?: number | undefined; rejects?: readonly number[] | undefined }
export type ShellsScene = { kind: 'shells'; plan: ShellsPlan; shape: ShellsShape } & (Live | (Release<ShellsPose> & { worst: WorstShells; zone: { outside: number; inside: number }; passes: readonly boolean[] }))

/** A rail with a bore along it, the letters of what it is measured from, the thinnest wall that holds, and what it feeds. */
export type RailPlan = { body: RailBody; letters: Readonly<Record<RailSeat, string>>; limit: number; machine: Kit }
/** `zone` is how wide the zone of the bore on the bench is, as drawn, by its size. */
export type RailScene = { kind: 'rail'; plan: RailPlan; shape: RailShape } & ((Live & { /** Whether inspection passes it, where the drawing holds the bore at all. */ passes: boolean | undefined }) | (Release<RailPose> & { worst: WorstWall; drawing: Part }))

/** A shaft with several lengths. In the live view, `view` and `feature` name the surface that the rules are about, or one of the other views. */
export type RotorScene = { kind: 'rotor'; plan: RotorPlan } & (Live | (Release<RotorPose> & { shape: RotorShape; needs: Extract<ReleaseStep, { kind: 'turn-each' }>['needs'] }))

/** A row of parts between two others in one machine. Where the player has both, `cell` is one part of the row by itself, and `plate` what stands at its ends. */
export type RowBenchPlan = { row: RowPlan; cell?: SlabPlan; plate?: MountPlan; /** The two sides of a plate that it can be measured from. */ letters?: { near: string; behind?: string | undefined } }
/** `solo` is one of the parts by itself, as its own act shows it. `loose` is there when nothing holds the plates. */
export type RowScene = { kind: 'row'; plan: RowBenchPlan } & (
  | (Live & { solo: Extract<SlabScene | MountScene, { mode: 'live' }> } )
  | (Live & { solo?: undefined; shape: RowShape; row: RowMade; loose: boolean })
  | (Release<RowPose> & { shape: RowShape; worst: WorstRoom }))

/**
 * A vessel with studs in its flange, and the head that comes down over them. `lowered` is what the judge knows about the two
 * of them, where the player's part is made to the reference. `opening` is the least that any hole in the head leaves open.
 */
export type LowerPlan = { feature: string; body: LowerBody; letters: Readonly<Record<'face' | 'middle' | 'index', string>> & { readonly outside?: string | undefined }; lowered: Lowered; opening: number; machine?: Kit | undefined }
export type LowerScene = { kind: 'lower'; plan: LowerPlan; shape: LowerShape } & (Live | (Release<LowerPose> & { worst: WorstLowering; drawing: Part; lowered: Lowered; line: Vec2 }))

/**
 * A rotor, the housing that it turns in and the cover around its wheel, with the letters of what is round on each housing.
 * Without a machine there is only what the drawings say, as in the handbook.
 */
export type TurboPlan = { fit: TurboFit; letters: { journals: readonly [string, string]; housing: TurboLetters; cover: TurboLetters }; /** What else is round on each housing, and can be a datum. */ others: { housing: string; cover: string }; machine?: Kit | undefined; /** Only the cover, with the wheel in it, as in the handbook. */ alone?: true }
export type TurboLetters = { face: string; middle: string; other: string }
/** `parts` are the drawings of all three. In the live view, `view` names one of the player's surfaces, all of them together, or one of the other views. */
export type TurboScene = { kind: 'turbo'; plan: TurboPlan; parts: readonly Part[] } & ((Live & { /** How much larger errors are drawn. */ factor: number }) | (Release<TurboPose> & { by: number; worst: WorstGap }))

/**
 * A panel of a wing whose skin the player controls in two stretches. In the live view, `view` names one of the two, or one of
 * the other views. `made` and `scrap` are how far the skin of a panel is off, and `around` how far that of the wing is.
 */
export type SkinScene = { kind: 'skin'; plan: SkinPlan } & (Live | (Release<SkinPose> & { factor: number; made: Skins; scrap?: Skins | undefined; around: Skins; needs: Extract<ReleaseStep, { kind: 'step-each' }>['needs'] }))

export type Scene = SkinScene | TurboScene | LowerScene | RowScene | RotorScene | RailScene | ShellsScene | AimScene | HolesScene | EdgeScene | ShaftScene | BoreScene | PlugScene | SlabScene | ScrewScene | BuiltScene | MountScene

/** A pin by itself, for the handbook. No puzzle has one. */
export type PinScene = { kind: 'pin'; plan: { largest: number; factor: number }; mode: 'live'; part: Part; size: number }
