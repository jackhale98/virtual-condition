import * as THREE from 'three'
import { wash } from './ink'

/** Repeatable values, so the bench looks the same every time. */
function makeNoise(seed: number) {
  const values = Array.from({ length: 4096 }, () => (seed = (seed * 48271) % 2147483647) / 2147483647)
  const hash = (x: number, y: number) => values[((x & 63) << 6) | (y & 63)] ?? 0
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const noise = (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)]
    const [u, v] = [smooth(x - i), smooth(y - j)]
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
  }
  return { hash, noise }
}

/** Oak boards the way an illustrator draws them: a flat wash, a few grain lines and inked joints. */
function boards(size: number): THREE.CanvasTexture {
  const { hash, noise } = makeNoise(11)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')
  if (!g) throw new Error('This browser cannot draw the bench')
  const unit = size / 3072
  g.scale(unit, unit)
  g.lineCap = 'round'
  const [full, board] = [3072, 768]
  for (const [b, tone] of ['#dca96e', '#d59f62', '#e0b077', '#d8a468'].entries()) {
    const top = b * board
    g.save()
    g.beginPath()
    g.rect(0, top, full, board)
    g.clip()
    g.fillStyle = tone
    g.fillRect(0, top, full, board)
    const [kx, ky] = [(0.2 + hash(b, 5) * 0.6) * full, top + board * (0.3 + hash(b, 6) * 0.4)]
    for (let i = 0; i < 21; i++) {
      const y = top + ((i + 0.5 + (hash(b, i + 20) - 0.5) * 0.7) * board) / 21
      g.strokeStyle = i % 4 ? 'rgba(158,100,52,.42)' : 'rgba(140,84,40,.62)'
      g.lineWidth = 2 + hash(b, i + 50) * 3.5
      g.beginPath()
      let down = false
      for (let x = 0; x <= full; x += 16) {
        // The grain parts around a knot in every other board.
        const push = b % 2 ? 0 : Math.sign(y - ky || 1) * 46 * Math.exp(-(((x - kx) / 190) ** 2)) * Math.exp(-Math.abs(y - ky) / 90)
        const at = y + push + (noise(x / 420 + i, b * 9 + i * 0.4) - 0.5) * 26
        if (noise(x / 260 + i * 7, b * 3 + i) < 0.3) down = false
        else if (down) g.lineTo(x, at)
        else {
          g.moveTo(x, at)
          down = true
        }
      }
      g.stroke()
    }
    if (b % 2 === 0) {
      for (const r of [30, 17]) {
        g.strokeStyle = 'rgba(130,76,36,.75)'
        g.lineWidth = 4
        g.beginPath()
        g.ellipse(kx, ky, r * 1.7, r, 0.06, 0, 7)
        g.stroke()
      }
    }
    g.restore()
    g.strokeStyle = 'rgba(74,44,24,.9)'
    g.lineWidth = 6
    g.beginPath()
    for (let x = 0; x <= full; x += 32) g[x ? 'lineTo' : 'moveTo'](x, top + (noise(x / 200, b) - 0.5) * 5)
    g.stroke()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping
  texture.anisotropy = 8
  return texture
}

function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const [x, y] = [w / 2, h / 2]
  const s = new THREE.Shape()
  s.moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0, false)
  s.lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2, false)
  s.lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false)
  s.lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false)
  return s
}

function pencil(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'pencil'
  const piece = (from: number, to: number, height: number, sides: number, y: number, color: string) =>
    group.add(new THREE.Mesh(new THREE.CylinderGeometry(from, to, height, sides).translate(0, y, 0), wash(color)))
  piece(3.6, 3.6, 92, 6, 0, '#c2452f')
  piece(0.9, 3.6, 13, 24, 52.5, '#e3bd86')
  piece(0.1, 0.9, 3.4, 16, 60.6, '#2b2522')
  piece(3.7, 3.7, 7, 24, -49.5, '#d2a553')
  piece(3.5, 3.5, 7, 24, -56, '#d98f86')
  return group
}

/** The oak bench, the felt mat and a pencil. `angle` is the direction that points right in the usual view. */
export function makeBench(angle: number, mat: { width: number; depth: number }): THREE.Group {
  const group = new THREE.Group()
  const map = boards(Math.min(2048, window.innerWidth * 2))
  // Wide enough that a machine seen from low down has wood behind all of it.
  const bench = 2200
  map.repeat.setScalar((2.9 * bench) / 1400)
  map.rotation = angle + 0.12
  map.updateMatrix()
  const top = new THREE.Mesh(new THREE.PlaneGeometry(bench, bench), wash('#d59f62', { map }))
  top.position.z = -2.2
  group.add(top)

  const felt = new THREE.Mesh(
    new THREE.ExtrudeGeometry(roundedRect(mat.width, mat.depth, 9), { depth: 2.6, bevelEnabled: false, curveSegments: 16 }),
    wash('#85a376'))
  felt.position.z = -2.6
  group.add(felt)

  const [x, y] = [mat.width / 2 - 6, mat.depth / 2 - 6]
  const places: [number, number, boolean][] = []
  for (let q = -x + 3; q <= x - 3; q += 6.6) places.push([q, y, true], [q, -y, true])
  for (let q = -y + 3; q <= y - 3; q += 6.6) places.push([x, q, false], [-x, q, false])
  const thread = new THREE.CapsuleGeometry(0.42, 3.4, 4, 8)
  const stitch = wash('#e9d5a4', { finish: 'soft' })
  for (const [px, py, along] of places) {
    const mesh = new THREE.Mesh(thread, stitch)
    mesh.position.set(px, py, 0.1)
    if (along) mesh.rotation.z = Math.PI / 2
    group.add(mesh)
  }

  const right = [Math.cos(angle), Math.sin(angle)] as const
  const back = [-right[1], right[0]] as const
  const p = pencil()
  p.position.set(right[0] * 92 + back[0] * 166, right[1] * 92 + back[1] * 166, 1)
  p.rotation.z = angle + 1.15
  group.add(p)

  group.traverse((o) => { if (o instanceof THREE.Mesh) { o.receiveShadow = true; o.castShadow = o !== top } })
  return group
}

/** An open wooden box for parts that inspection rejects. Its floor is at the height of the mat. */
export function makeCrate(): THREE.Group {
  const group = new THREE.Group()
  const [half, high, thick] = [76, 34, 5]
  const board = (w: number, d: number, h: number, x: number, y: number, z: number, color: string) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, d, h).translate(x, y, z), wash(color))
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  board(2 * half, 2 * half, 3, 0, 0, 1.5, '#b98a55')
  for (const [i, color] of ['#cf9c62', '#d9a86e'].entries()) {
    const z = (high / 2) * (i + 0.5) + 1
    for (const s of [-1, 1]) {
      board(2 * half + thick, thick, high / 2 - 1.5, 0, s * half, z, color)
      board(thick, 2 * half - thick, high / 2 - 1.5, s * half, 0, z, color)
    }
  }
  return group
}
