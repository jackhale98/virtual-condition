import * as THREE from 'three'
import type { Vec2 } from '../engine'
import { makeBench } from './bench'
import { InkRenderer } from './ink'
import { HOME, RIGHT, type Scenery } from './scenery'

/** `view` runs from the usual view, 0, to looking straight at the cut, 1. */
export type Shot<T> = { moment: T; view: number; moving: boolean }
export type Frame = { x: number; y: number; width: number; height: number }
export type Point3 = readonly [number, number, number]
/** A square canvas that shows one place of the bench larger. `reach` is how much of it, in mm from the middle to a side. */
export type Glass = { canvas: HTMLCanvasElement; at: Point3; reach: number }

/** What is painted later covers what was painted before it. */
const ORDER = { zone: 0, line: 1, clash: 2 } as const
const LIMITS = { azimuth: 1.05, low: 0.2, high: 1.35 }
/** Pixels drawn for each CSS pixel on a device that struggles. */
const LEAST_SHARP = 0.75

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** The bench with the parts on it: camera, light and ink. It shows what the engine worked out and decides nothing itself. */
export class Stage<T> {
  private readonly ink: InkRenderer
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1500, 3000)
  private readonly bench: THREE.Group
  private readonly sun = new THREE.DirectionalLight(0xffffff, Math.PI)
  private readonly painted: THREE.Mesh[] = []
  private shot: Shot<T> | undefined
  private frame = { width: 1, height: 1, view: { x: 0, y: 0, width: 1, height: 1 } }
  private turn = { azimuth: 0, elevation: 0 }
  private glass: Glass | undefined
  private queued = 0
  private slow = 0
  private quality: number

  constructor(canvas: HTMLCanvasElement, private readonly scenery: Scenery<T>, private readonly drawn: () => void) {
    this.ink = new InkRenderer(canvas)
    this.quality = Math.max(1.5, Math.min(2, window.devicePixelRatio))
    this.bench = makeBench(Math.atan2(RIGHT[1], RIGHT[0]), { width: 176, depth: 176 })
    const { solids } = this.ink
    solids.add(this.bench, ...scenery.objects)

    const sun = this.sun
    const back: Vec2 = [-Math.cos(HOME.azimuth), -Math.sin(HOME.azimuth)]
    sun.position.set(RIGHT[0] * -190 - back[0] * 120, RIGHT[1] * -190 - back[1] * 120, 300)
    sun.castShadow = true
    sun.shadow.mapSize.set(4096, 4096)
    Object.assign(sun.shadow.camera, { left: -240, right: 240, top: 240, bottom: -240, near: 20, far: 900 })
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.35
    solids.add(sun, sun.target)
  }

  /** `view` is the part of the canvas that nothing covers. The parts are centered in it. */
  resize(width: number, height: number, view: Frame): void {
    this.frame = { width, height, view }
    this.ink.resize(width, height, this.quality, [(view.x + view.width * 0.52) / width, 1 - (view.y + view.height * 0.5) / height])
    this.redraw()
  }

  show(shot: Shot<T>): void {
    this.shot = shot
    this.redraw()
  }

  orbit(dx: number, dy: number): void {
    const { azimuth, elevation } = this.turn
    this.turn = {
      azimuth: Math.max(-LIMITS.azimuth, Math.min(LIMITS.azimuth, azimuth - dx * 0.006)),
      elevation: Math.max(LIMITS.low - HOME.elevation, Math.min(LIMITS.high - HOME.elevation, elevation + dy * 0.005)),
    }
    this.redraw()
  }

  resetView(): void {
    this.turn = { azimuth: 0, elevation: 0 }
    this.redraw()
  }

  /** Also draws one place larger, from the same side, for as long as it is given. */
  magnify(glass: Glass | undefined): void {
    this.glass = glass
    this.redraw()
  }

  /** The way across the bench that runs to the right on the screen, just now. */
  get right(): Vec2 {
    const [x = 1, y = 0] = this.camera.matrixWorld.elements
    const length = Math.hypot(x, y) || 1
    return [x / length, y / length]
  }

  get turned(): boolean { return this.turn.azimuth !== 0 || this.turn.elevation !== 0 }

  /** Where a point of the parts appears, in CSS pixels from the top left of the canvas. */
  project([x, y, z]: Point3): Vec2 {
    const v = new THREE.Vector3(x, y, z).project(this.camera)
    return [((v.x + 1) / 2) * this.frame.width, ((1 - v.y) / 2) * this.frame.height]
  }

  dispose(): void {
    cancelAnimationFrame(this.queued)
    this.queued = -1
    this.ink.dispose()
  }

  private redraw(): void {
    if (this.queued) return
    this.queued = requestAnimationFrame((now) => {
      this.queued = 0
      if (!this.shot) return
      this.build(this.shot)
      this.aim(this.shot)
      if (this.glass) this.enlarge(this.glass)
      this.ink.render(this.camera)
      this.drawn()
      this.watchSpeed(now)
    })
  }

  private last = 0
  /** Draws less sharply if this device cannot keep up while something is moving. */
  private watchSpeed(now: number): void {
    const moving = this.shot?.moving ?? false
    const gap = moving && this.last ? now - this.last : 0
    this.last = moving ? now : 0
    this.slow = gap > 100 ? this.slow + 4 : gap > 40 ? this.slow + 1 : Math.max(0, this.slow - 0.5)
    if (this.slow < 12 || this.quality <= LEAST_SHARP) return
    this.slow = 0
    this.quality = Math.max(LEAST_SHARP, this.quality - 0.25)
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
    this.resize(this.frame.width, this.frame.height, this.frame.view)
  }

  private aim({ moment, view: t }: Shot<T>): void {
    const { width, height, view } = this.frame
    const { room } = this.scenery
    const cut = this.scenery.cut(moment)
    const toward = cut?.toward ?? this.scenery.front?.(moment)
    const facing = toward ? Math.atan2(toward[1], toward[0]) : HOME.azimuth
    // The short way round, so the camera never swings behind the parts.
    const swing = Math.atan2(Math.sin(facing - HOME.azimuth), Math.cos(facing - HOME.azimuth))
    const azimuth = HOME.azimuth + swing * t + this.turn.azimuth
    const elevation = Math.max(0.06, mix(HOME.elevation, 0.24, t) + this.turn.elevation)
    const zoom = Math.min(view.width / room.width, view.height / room.height) * mix(1, 1.12, t)
    const [cx, cy] = [view.x + view.width / 2, view.y + view.height / 2]
    const c = this.camera
    Object.assign(c, { left: -cx / zoom, right: (width - cx) / zoom, top: cy / zoom, bottom: -(height - cy) / zoom })
    c.up.set(0, 0, 1)
    c.position.set(400 * Math.cos(azimuth) * Math.cos(elevation), 400 * Math.sin(azimuth) * Math.cos(elevation), 400 * Math.sin(elevation))
    const target = mix(room.middle, room.cutMiddle, t)
    c.position.z += target
    c.lookAt(0, 0, target)
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
  }

  /** Draws a picture that is closer in, and copies its middle before the real one takes its place. */
  private enlarge({ canvas, at, reach }: Glass): void {
    const c = this.camera
    const { left, right, top, bottom } = c
    const { ratio, canvas: page } = this.ink
    const side = Math.min(page.height, page.width, Math.round(canvas.clientWidth * ratio))
    if (side <= 0) return
    const { x, y } = new THREE.Vector3(...at).applyMatrix4(c.matrixWorldInverse)
    const mm = (2 * reach) / side
    // Under the lamp, where the page is brightest.
    const { view } = this.frame
    const middle = [(view.x + view.width / 2) * ratio, (view.y + view.height / 2) * ratio] as const
    const [px, py] = ([[middle[0], page.width], [middle[1], page.height]] as const).map(([m, size]) => Math.round(Math.max(side / 2, Math.min(size - side / 2, m)))) as [number, number]
    Object.assign(c, { left: x - px * mm, right: x + (page.width - px) * mm, top: y + py * mm, bottom: y - (page.height - py) * mm })
    c.updateProjectionMatrix()
    this.ink.render(c)
    if (canvas.width !== side) canvas.width = canvas.height = side
    canvas.getContext('2d')?.drawImage(page, px - Math.floor(side / 2), py - Math.floor(side / 2), side, side, 0, 0, side, side)
    Object.assign(c, { left, right, top, bottom })
    c.updateProjectionMatrix()
  }

  private build(shot: Shot<T>): void {
    // From low down, the pencil would seem to touch the parts.
    const pencil = this.bench.getObjectByName('pencil')
    if (pencil) pencil.visible = !this.scenery.cut(shot.moment) && !(this.scenery.front && shot.view > 0)
    for (const mesh of this.painted.splice(0)) {
      mesh.geometry.dispose()
      this.ink.zones.remove(mesh)
    }
    this.scenery.build(shot.moment, (geometry, kind = 'zone') => {
      if (!geometry) return
      const mesh = new THREE.Mesh(geometry, this.ink.tint(kind))
      mesh.renderOrder = ORDER[kind]
      this.painted.push(mesh)
      this.ink.zones.add(mesh)
    })
  }
}
