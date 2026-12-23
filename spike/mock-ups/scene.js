import * as T from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
const BLUE = 0x2f57d8, RED = 0xd8402f
const std = (color, rough = .34, metal = .92, extra = {}) => new T.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra })
function ground() { const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 512, 512); let q = 9; const r = () => (q = (q * 48271) % 2147483647) / 2147483647; for (let i = 0; i < 2600; i++) { const v = 105 + r() * 110 | 0; g.strokeStyle = `rgba(${v},${v},${v},.5)`; g.lineWidth = .5 + r(); const y = r() * 512, x = r() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 60 + r() * 260, y); g.stroke() } const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; return t }
const glass = (color, opacity) => new T.MeshBasicMaterial({ color, transparent: true, opacity, side: T.DoubleSide, depthWrite: false })
function granite() {
  const c = document.createElement('canvas'); c.width = c.height = 2048; const g = c.getContext('2d'); g.fillStyle = '#30383a'; g.fillRect(0, 0, 2048, 2048)
  let s = 5; const r = () => (s = (s * 48271) % 2147483647) / 2147483647
  for (let i = 0; i < 90000; i++) { const v = r(); g.fillStyle = v < .45 ? 'rgba(12,16,17,.55)' : v < .85 ? 'rgba(98,110,112,.35)' : 'rgba(178,190,190,.32)'; const d = .8 + r() * 3.2; g.beginPath(); g.ellipse(r() * 2048, r() * 2048, d, d * (.5 + r() * .6), r() * 3, 0, 7); g.fill() }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(7, 7); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t
}
let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647
const H = Array.from({ length: 65536 }, rnd), hash = (x, y) => H[((x & 255) << 8) | (y & 255)], sm = t => t * t * (3 - 2 * t)
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = sm(x - i), v = sm(y - j); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v }
/** Oak boards: growth rings stretched along each board, with fine pores. */
function oak(W = 2048, tone = [[112, 68, 36], [188, 131, 80]]) {
  const c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d'), im = g.createImageData(W, W), n = 5, bw = W / n
  for (let y = 0; y < W; y++) { const b = Math.floor(y / bw), v = (y % bw) / bw, ox = hash(b, 7) * 90, cy = hash(b, 3) * 1.6 - .3, shade = .86 + hash(b, 9) * .22
    for (let x = 0; x < W; x++) { const u = x / W * 6 + ox, d = Math.hypot((v - cy) * 9, (noise(u * .35, b) - .5) * 5) + noise(u * .9, v * 5 + b * 9) * 1.6, ring = Math.pow(.5 + .5 * Math.sin(d * 7.5), 1.7), fine = noise(u * 9, v * 190 + b * 31), pore = noise(u * 26, v * 330 + b * 17) > .8 ? .84 : 1
      const t = Math.min(1, .2 + ring * .2 + fine * .34 + noise(u * .8, b * 5 + v * 2) * .26), seam = Math.min(1, .45 + Math.min(v, 1 - v) * bw / 3), k = shade * pore * seam, i = (y * W + x) * 4
      for (let q = 0; q < 3; q++) im.data[i + q] = (tone[0][q] + (tone[1][q] - tone[0][q]) * t) * k; im.data[i + 3] = 255 } }
  g.putImageData(im, 0, 0); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.MirroredRepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 16; return t
}
window.wood = (W, dark) => oak(W, dark ? [[48, 29, 18], [88, 55, 33]] : undefined).image.toDataURL('image/jpeg', .86)
function felt() { const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.fillStyle = '#4c6b50'; g.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 60000; i++) { const v = rnd(); g.strokeStyle = v < .5 ? 'rgba(30,50,36,.3)' : 'rgba(150,180,140,.2)'; g.lineWidth = 1 + rnd(); const x = rnd() * 1024, y = rnd() * 1024, a = rnd() * 6.3, l = 3 + rnd() * 9; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + .7) * l * 1.6, y + Math.sin(a + .7) * l * 1.6); g.stroke() } const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(.009, .009); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t }
function room() { const s = new T.Scene(), glow = (col, k, w, h, x, y, z) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(col).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m) }
  s.add(new T.Mesh(new T.SphereGeometry(50, 32, 16), new T.MeshBasicMaterial({ color: 0xa08a70, side: T.BackSide }))); glow(0xffd49a, 9, 16, 12, -18, -10, 24); glow(0xfff1dc, 5.5, 26, 30, 26, 4, 12); glow(0xfff4e4, 4.5, 30, 24, 4, -30, 14); glow(0xfff4e4, 4, 24, 24, 30, 24, 16); glow(0xffc987, 2.4, 40, 7, 0, 30, 8); glow(0xbfd0d8, 1.6, 12, 20, -8, -30, 9); glow(0x8a6440, 1, 100, 100, 0, 0, -30); return s }
function mug() { const g = new T.Group(), en = new T.MeshStandardMaterial({ color: 0xf1e6cf, roughness: .28 }), rim = new T.MeshStandardMaterial({ color: 0x3b2a20, roughness: .4 }), tea = new T.MeshStandardMaterial({ color: 0x7a3a12, roughness: .08 }), o = (geo, m) => { const x = new T.Mesh(geo, m); x.castShadow = x.receiveShadow = true; g.add(x); return x }
  const body = new T.LatheGeometry([[0, 0], [19, 0], [21, 1.5], [21.5, 46], [20.3, 46], [19.8, 3], [0, 3]].map(p => new T.Vector2(...p)), 96).rotateX(Math.PI / 2); o(body, en); o(new T.TorusGeometry(20.9, .95, 16, 96).translate(0, 0, 46), rim); o(new T.CircleGeometry(20, 72).translate(0, 0, 38), tea); const h = o(new T.TorusGeometry(12, 2.5, 20, 48, Math.PI * 1.1).rotateZ(-Math.PI * .55).rotateX(Math.PI / 2).translate(21, 0, 24), en); return g }
function pencil() { const g = new T.Group(), o = (geo, col, r = .5) => { const x = new T.Mesh(geo, new T.MeshStandardMaterial({ color: col, roughness: r, flatShading: geo.type === 'CylinderGeometry' && geo.parameters.radialSegments === 6 })); x.castShadow = true; x.receiveShadow = true; g.add(x) }
  const c = (a, b, h, n, y) => new T.CylinderGeometry(a, b, h, n).translate(0, y, 0); o(c(3.6, 3.6, 92, 6, 0), 0xc2452f, .42); o(c(.9, 3.6, 13, 24, 52.5), 0xe3bd86, .8); o(c(.1, .9, 3.4, 16, 60.6), 0x2b2522); o(c(3.7, 3.7, 7, 24, -49.5), 0xd2a553, .3); o(c(3.5, 3.5, 7, 24, -56), 0xd98f86, .9); return g }
const extrude = (shape, depth, bevel) => new T.ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 72 }).translate(0, 0, bevel)
const box = (w, d, h, x, y, z) => new T.BoxGeometry(w, d, h).translate(x, y, z)
const cyl = (r, h, x, y, z) => new T.CylinderGeometry(r, r, h, 72).rotateX(Math.PI / 2).translate(x, y, z)
const alongX = (pts, seg = 128) => new T.LatheGeometry(pts.map(([x, r]) => new T.Vector2(r, x)), seg).rotateZ(-Math.PI / 2)
const plate = (w, h, holes, r) => { const s = new T.Shape(); s.moveTo(-w / 2, -h / 2); s.lineTo(w / 2, -h / 2); s.lineTo(w / 2, h / 2); s.lineTo(-w / 2, h / 2); s.closePath(); for (const [x, y] of holes) { const p = new T.Path(); p.absarc(x, y, r, 0, 2 * Math.PI, true); s.holes.push(p) } return s }
const wave = t => Math.sin(t * 9) * 2.1 + Math.sin(t * 23 + 1) * 1.1 + .6
function edge(off) { // curved outline from D (100,0) round to E (0,80), offset along the normal
  const pts = [], L = 30, A = 50 * Math.PI / 2, N = 180, tot = L + A + 50
  for (let i = 0; i <= N; i++) { const s = i / N * tot, o = typeof off === 'function' ? off(i / N) : off; if (s < L) pts.push([100 + o, s]); else if (s < L + A) { const a = (s - L) / 50; pts.push([50 + (50 + o) * Math.cos(a), 30 + (50 + o) * Math.sin(a)]) } else pts.push([50 - (s - L - A), 80 + o]) }
  return pts
}
const curved = off => { const s = new T.Shape(); s.moveTo(0, 0); for (const [x, y] of edge(off)) s.lineTo(x, y); s.closePath(); return s }
function band(a, b) { const s = new T.Shape(); const o = edge(b), i = edge(a).reverse(); s.moveTo(...o[0]); for (const p of [...o.slice(1), ...i]) s.lineTo(...p); s.closePath(); return s }
function dial() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.translate(256, 256); g.fillStyle = '#f2f5f3'; g.beginPath(); g.arc(0, 0, 256, 0, 7); g.fill()
  for (let i = 0; i < 100; i++) { g.save(); g.rotate(i * Math.PI / 50); g.fillStyle = '#1c2224'; g.fillRect(-2, -236, i % 10 ? 3 : 7, i % 10 ? 22 : 44); g.restore() }
  g.save(); g.rotate(2.5); g.fillStyle = '#b3261e'; g.fillRect(-6, -200, 12, 240); g.beginPath(); g.arc(0, 0, 22, 0, 7); g.fill(); g.restore()
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t
}
const H4 = [[40, 40], [-40, 40], [-40, -40], [40, -40]]
function build(id, ink) {
  const gt = ink ? null : ground(); if (gt) gt.repeat.set(.016, .016); const b = ink ? 0 : .9, m = [], add = (geo, mat, o = {}) => { const x = new T.Mesh(geo, mat); Object.assign(x.userData, o); x.castShadow = !o.zone; x.receiveShadow = !o.zone; m.push(x); return x }
  const light = std(0xdfe7ea, .43, .9, { roughnessMap: gt }), brass = std(0xe6b65c, .4, .82), iron = std(0x6f7a62, .62, .25), dark = brass, mid = iron, anchors = {}; [light, brass, iron].forEach((x, i) => x.userData = { wash: [[219, 227, 228], [231, 190, 112], [167, 176, 148]][i] })
  if (id === 'p08') {
    const z = 58; add(extrude(plate(120, 120, [], 0), 16, b), dark); H4.forEach(([x, y]) => add(cyl(5, 26, x, y, 16 + 13), light))
    add(extrude(plate(120, 120, H4, 10), 14, b).translate(0, 0, z), light)
    H4.forEach(([x, y], i) => { add(cyl(3.75, 62, x, y, z + 7), glass(BLUE, i === 3 ? .8 : .5), { zone: 1 }); add(new T.TorusGeometry(6.25, .42, 10, 80).translate(x, y, z + 14.6), glass(BLUE, .95), { zone: 1 }) })
    Object.assign(anchors, { zone: [40, -40, z + 36], vc: [40 + 6.2, -40, z + 14.6], cover: [60, 20, z + 7], base: [60, 30, 8] })
    return { m, anchors, cam: [250, -345, 268], at: [0, 0, 40], zoom: 3.5, mat: [0, 0, 176, 176], mug: [74, 118], pencil: [92, -78, .35] }
  }
  if (id === 'p13') {
    add(extrude(curved(0), 24, b), dark); add(extrude(curved(wave), 11, b).translate(0, 0, 24.2), light)
    add(box(150, 16, 48, 55, -8.2, 24), mid); add(box(16, 74, 48, -8.2, 45, 24), mid)
    add(new T.ExtrudeGeometry(band(-5, 5), { depth: 14, bevelEnabled: false }).translate(0, 0, 23.6), glass(BLUE, .3), { zone: 1 }); add(new T.ShapeGeometry(band(-5, 5)).translate(0, 0, 37.8), glass(BLUE, .42), { zone: 1 })
    const p = edge(5); Object.assign(anchors, { zone: [...p[86], 37.8], edge: [...edge(0)[128], 35], stopB: [120, -8, 48], stopC: [-8, 78, 48], housing: [...edge(0)[60], 10] })
    return { m, anchors, cam: [330, 215, 245], at: [46, 30, 16], zoom: 4, mat: [48, 32, 200, 176], mug: [72, 104], pencil: [70, -74, .3] }
  }
  // The engine's worst legal roller for circular runout 0.05: 29.9 at one end and 30.0 at the other,
  // each end 0.025 off centre in opposite directions. Shown x100 about a 14.975 radius.
  const zc = 50, lift = g => g.translate(0, 0, zc), rad = x => 15 + x / 16, off = x => x / 16, top = x => rad(x) + off(x)
  add(lift(alongX([[-55, 0], [-55, 9.4], [-54.4, 10], [-40, 10]])), light); add(lift(alongX([[40, 10], [54.4, 10], [55, 9.4], [55, 0]])), light)
  const roller = alongX([[-40, 0], [-40, 12.5], [40, 17.5], [40, 0]]), p = roller.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + off(p.getX(i))); roller.computeVertexNormals(); add(lift(roller), light)
  for (const x of [-49, 49]) { const q = new T.Shape(); q.moveTo(-22, 0); q.lineTo(22, 0); q.lineTo(22, zc - 2); q.lineTo(12.2, zc - 2); q.lineTo(0, zc - 14.15); q.lineTo(-12.2, zc - 2); q.lineTo(-22, zc - 2); q.closePath(); add(new T.ExtrudeGeometry(q, { depth: 9, bevelEnabled: !ink, bevelSize: .4, bevelThickness: .4 }).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(x - 4.5, 0, 0), dark) }
  add(box(92, 1.6, 20, 0, 0, zc + 20 + 10.2), mid)
  const flat = pts => { const q = new T.Shape(); pts.forEach(([x, y], i) => i ? q.lineTo(x, y) : q.moveTo(x, y)); q.closePath(); return new T.ExtrudeGeometry(q, { depth: 1.2, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, .6, zc) }
  add(flat([[-40, 20], [40, 20], [0, 15], [-40, 15]]), glass(BLUE, .75), { zone: 1 }); add(flat([[-40, 15], [0, 15], [-40, 10]]), glass(RED, .92), { zone: 1, red: 1 })
  Object.assign(anchors, { big: [40, 0, zc + 20], small: [-40, 0, zc + 10], mid: [-40, 0, zc + 15], blade: [-46, 0, zc + 40], bladeEdge: [-40, 0, zc + 20], a: [-49, -22, 20], b: [49, -22, 20] })
  return { m, anchors, cam: [-110, -350, 150], at: [0, 0, 41], zoom: 4.8, mat: [0, 0, 168, 112], mug: [60, 140], pencil: [20, -66, 1.5] }
}
const project = (cam, p, w, h) => { const v = new T.Vector3(...p).project(cam); return [Math.round((v.x + 1) / 2 * w), Math.round((1 - v.y) / 2 * h)] }
function furnish(s, { cam, at, mat, mug: mg, pencil: pc, m }) {
  const len = Math.hypot(cam[0] - at[0], cam[1] - at[1]), f = [-(cam[0] - at[0]) / len, -(cam[1] - at[1]) / len], rt = [f[1] * -1 * -1, -f[0]], spot = (x, y) => [at[0] + rt[0] * x + f[0] * y, at[1] + rt[1] * x + f[1] * y]
  const map = oak(); map.repeat.set(3.1, 3.1); map.rotation = Math.atan2(rt[1], rt[0]) + .12; const bench = new T.Mesh(new T.PlaneGeometry(1400, 1400), new T.MeshStandardMaterial({ map, roughness: .62, envMapIntensity: .5 })); bench.receiveShadow = true; bench.position.z = -2.2; s.add(bench, ...m)
  const [mx, my, mw, mh] = mat, rr = 9, ms = new T.Shape(), X = mw / 2, Y = mh / 2; ms.moveTo(-X + rr, -Y); ms.lineTo(X - rr, -Y); ms.absarc(X - rr, -Y + rr, rr, -Math.PI / 2, 0); ms.lineTo(X, Y - rr); ms.absarc(X - rr, Y - rr, rr, 0, Math.PI / 2); ms.lineTo(-X + rr, Y); ms.absarc(-X + rr, Y - rr, rr, Math.PI / 2, Math.PI); ms.lineTo(-X, -Y + rr); ms.absarc(-X + rr, -Y + rr, rr, Math.PI, Math.PI * 1.5)
  const pad = new T.Mesh(new T.ExtrudeGeometry(ms, { depth: 2, bevelEnabled: true, bevelSize: .5, bevelThickness: .5, curveSegments: 16 }), new T.MeshStandardMaterial({ map: felt(), roughness: 1, envMapIntensity: .5 })); pad.position.set(mx, my, -2.6); pad.castShadow = pad.receiveShadow = true; s.add(pad)
  const thread = new T.MeshStandardMaterial({ color: 0xe9d5a4, roughness: .8 }), st = new T.CapsuleGeometry(.42, 3.4, 4, 8); for (const [n, L, vert] of [[Y - 6, X - 9, 0], [-Y + 6, X - 9, 0], [X - 6, Y - 9, 1], [-X + 6, Y - 9, 1]]) for (let q = -L; q <= L; q += 6.6) { const k = new T.Mesh(st, thread); k.position.set(mx + (vert ? n : q), my + (vert ? q : n), .1); if (!vert) k.rotation.z = Math.PI / 2; s.add(k) }
  const M = mug(); M.position.set(...spot(...mg), -2.2); M.rotation.z = Math.atan2(rt[1], rt[0]) - .5; s.add(M); const P = pencil(); P.position.set(...spot(pc[0], pc[1]), 1); P.rotation.z = Math.atan2(rt[1], rt[0]) - pc[2]; s.add(P)
  bench.userData.kind = 'bench'; pad.userData.kind = 'pad'; return { spot, rt, bench }
}
/** Boards drawn the way an illustrator would: flat wash, a few grain lines, inked joints. */
function drawnOak() {
  const W = 3072, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d'), n = 4, bw = W / n, tone = ['#dca96e', '#d59f62', '#e0b077', '#d8a468', '#dfad72', '#d39c5f']; g.lineCap = 'round'
  for (let b = 0; b < n; b++) { const y0 = b * bw; g.save(); g.beginPath(); g.rect(0, y0, W, bw); g.clip(); g.fillStyle = tone[b]; g.fillRect(0, y0, W, bw)
    const kx = (.2 + hash(b, 5) * .6) * W, ky = y0 + bw * (.3 + hash(b, 6) * .4), knot = b % 2 === 0
    for (let i = 0; i < 21; i++) { const y = y0 + (i + .5 + (hash(b, i + 20) - .5) * .7) * bw / 21; let on = false; g.strokeStyle = i % 4 ? 'rgba(158,100,52,.42)' : 'rgba(140,84,40,.62)'; g.lineWidth = 2 + hash(b, i + 50) * 3.5; g.beginPath()
      for (let x = 0; x <= W; x += 16) { const d = (x - kx) / 190, push = knot ? Math.sign(y - ky || 1) * 46 * Math.exp(-d * d) * Math.exp(-Math.abs(y - ky) / 90) : 0, yy = y + push + (noise(x / 420 + i, b * 9 + i * .4) - .5) * 26, gap = noise(x / 260 + i * 7, b * 3 + i) < .3; if (gap) on = false; else if (on) g.lineTo(x, yy); else { g.moveTo(x, yy); on = true } } g.stroke() }
    if (knot) for (const [r, o] of [[30, .7], [17, .8]]) { g.strokeStyle = `rgba(130,76,36,${o})`; g.lineWidth = 4; g.beginPath(); g.ellipse(kx, ky, r * 1.7, r, .06, 0, 7); g.stroke() }
    g.restore(); g.strokeStyle = 'rgba(74,44,24,.9)'; g.lineWidth = 6; g.beginPath(); for (let x = 0; x <= W; x += 32) g[x ? 'lineTo' : 'moveTo'](x, y0 + (noise(x / 200, b) - .5) * 5); g.stroke() }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.MirroredRepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 16; return t
}
window.plank = () => drawnOak().image.toDataURL('image/jpeg', .85)
window.illus = (id, w, h, shift) => {
  const k = 3, W = w * k, Hh = h * k, cfg = build(id, true), { m, anchors, cam, at, zoom } = cfg, r = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(W, Hh); r.toneMapping = T.NoToneMapping
  const s = new T.Scene(), { spot, rt, bench } = furnish(s, { ...cfg, m: [] }); const map = drawnOak(); map.repeat.set(2.9, 2.9); map.rotation = bench.material.map.rotation; bench.material = new T.MeshBasicMaterial({ map })
  const c = new T.OrthographicCamera(-w / 2 / zoom, w / 2 / zoom, h / 2 / zoom, -h / 2 / zoom, -1500, 3000); c.up.set(0, 0, 1); c.position.set(...cam); c.lookAt(...at); c.setViewOffset(w, h, shift[0], shift[1], w, h); c.updateProjectionMatrix(); c.updateMatrixWorld()
  const solid = m.filter(x => !x.userData.zone), zone = m.filter(x => x.userData.zone); s.add(...solid); const all = []; s.traverse(x => { if (x.isMesh) all.push(x) }); const own = all.map(x => x.material)
  const srgb = a => new T.Color(`rgb(${a.map(Math.round).join(',')})`), fill = all.map((x, i) => x === bench ? bench.material : new T.MeshBasicMaterial({ side: T.DoubleSide, color: x.userData.kind === 'pad' ? srgb([133, 163, 118]) : own[i].userData.wash ? srgb(own[i].userData.wash) : own[i].color }))
  const grab = (mats, space, extra = []) => { all.forEach((x, i) => { x.material = mats(x, i); x.castShadow = x !== bench; x.receiveShadow = true }); s.add(...extra); s.background = new T.Color(0); r.outputColorSpace = space; r.render(s, c); s.remove(...extra); const g = r.getContext(), a = new Uint8Array(W * Hh * 4); g.readPixels(0, 0, W, Hh, g.RGBA, g.UNSIGNED_BYTE, a); return a }
  const colr = grab((x, i) => fill[i], T.SRGBColorSpace), same = new Map(), key = (x, i) => { const q = x.parent !== s && x.parent ? x.parent.uuid + own[i].uuid : x.uuid; if (!same.has(q)) same.set(q, same.size + 1); return same.get(q) }
  const stitch = x => x.geometry.type === 'CapsuleGeometry', ids = grab((x, i) => { const n = stitch(x) ? 200 : key(x, i); return new T.MeshBasicMaterial({ side: T.DoubleSide, color: new T.Color(n % 256 / 255, x === bench ? 1 : stitch(x) ? .5 : 0, 0) }) }, T.LinearSRGBColorSpace), nor = grab(() => new T.MeshNormalMaterial({ side: T.DoubleSide }), T.LinearSRGBColorSpace)
  const sun = new T.DirectionalLight(0xffffff, Math.PI), p = spot(-190, -120), q = spot(0, 0); sun.position.set(p[0], p[1], 300); sun.target.position.set(q[0], q[1], 0); sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192); Object.assign(sun.shadow.camera, { left: -240, right: 240, top: 240, bottom: -240, near: 20, far: 900 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .35; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap
  const lit = grab(() => new T.MeshLambertMaterial({ color: 0xffffff }), T.LinearSRGBColorSpace, [sun, sun.target]); r.shadowMap.enabled = false
  zone.forEach(x => { x.material = new T.MeshBasicMaterial({ color: x.userData.red ? 0x00ff00 : 0x0000ff, side: T.DoubleSide }); s.add(x) }); all.forEach(x => { x.material = new T.MeshBasicMaterial({ color: 0, side: T.DoubleSide }) }); r.outputColorSpace = T.LinearSRGBColorSpace; r.render(s, c); const gl = r.getContext(), zi = new Uint8Array(W * Hh * 4); gl.readPixels(0, 0, W, Hh, gl.RGBA, gl.UNSIGNED_BYTE, zi)
  const E = new Uint8Array(W * Hh), Z = new Uint8Array(W * Hh), splat = (A, i, v, rad) => { for (let a = -rad; a <= rad; a++) for (let b = -rad; b <= rad; b++) if (a * a + b * b <= rad * rad + .5) { const j = i + a * W + b; if (j >= 0 && j < A.length && A[j] < v) A[j] = v } }, raw = []
  for (let y = 5; y < Hh - 5; y++) for (let x = 5; x < W - 5; x++) { const i = y * W + x; for (const j of [i + 1, i + W]) { const A = i * 4, B = j * 4; if (ids[A] !== ids[B] || ids[A + 1] !== ids[B + 1]) raw.push([i, (ids[A] === 200 && ids[A + 1] === 128) || (ids[B] === 200 && ids[B + 1] === 128) ? 0 : 3]); else if (ids[A + 1] < 100 && Math.abs(nor[A] - nor[B]) + Math.abs(nor[A + 1] - nor[B + 1]) + Math.abs(nor[A + 2] - nor[B + 2]) > 46) raw.push([i, 2]); if (zi[A + 2] + 2 * zi[A + 1] !== zi[B + 2] + 2 * zi[B + 1]) splat(Z, i, 1, 2) } }
  const cnt = new Uint8Array(W * Hh); raw.forEach(([i, v]) => { if (v) cnt[i] = 1 }); for (const [i, v] of raw) { if (!v) continue; if (v === 2) { let n = 0; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) n += cnt[i + a * W + b]; if (n < 7) continue } splat(E, i, v, v === 3 ? 2 : 1) }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh; const g = cv.getContext('2d'), im = g.createImageData(W, Hh), d = im.data, INK = [43, 30, 22], step = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)))
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const i = y * W + x, A = i * 4, o = ((Hh - 1 - y) * W + x) * 4, L = lit[A] / 255, tone = .7 + .16 * step(L, .08, .14) + .14 * step(L, .5, .58), wash = .955 + .06 * noise(x / 210, y / 210) + .02 * noise(x / 27, y / 27)
    const vx = (x / W - (720 - shift[0]) / w) * 1.5, vy = (y / Hh - .5) * 1.15, lamp = 1.05 - .3 * step(Math.hypot(vx, vy), .25, 1.05); let col = [0, 1, 2].map(n => Math.min(255, colr[A + n] * wash * (1 - (1 - tone) * [.86, 1, .92][n]) * (1 - (1 - lamp) * [.8, 1, 1.2][n])))
    const z = zi[A + 1] ? [214, 60, 46] : zi[A + 2] ? [64, 104, 224] : null; if (E[i]) col = INK; if (z) { const a = E[i] ? .45 : .68; col = col.map((v, n) => v * (1 - a) + z[n] * a) } if (Z[i]) col = zi[A + 1] ? [150, 28, 20] : [24, 48, 140]
    d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255 }
  g.putImageData(im, 0, 0); const out = document.createElement('canvas'); out.width = w * 2; out.height = h * 2; const qx = out.getContext('2d'); qx.imageSmoothingQuality = 'high'; qx.drawImage(cv, 0, 0, w * 2, h * 2)
  return { url: out.toDataURL('image/jpeg', .9), at: Object.fromEntries(Object.entries(anchors).map(([n, p]) => [n, project(c, p, w, h)])) }
}
window.photo = (id, w, h, shift, dpr) => {
  const { m, anchors, cam, at, zoom, mat, mug: mg, pencil: pc } = build(id, false), r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(dpr); r.setSize(w, h); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.12
  const s = new T.Scene(); s.environment = new T.PMREMGenerator(r).fromScene(room(), .04).texture; s.environmentIntensity = .62; s.background = new T.Color(0x2a1c12)
  const { spot } = furnish(s, { cam, at, mat, mug: mg, pencil: pc, m })
  const u = spot(-230, -170), lamp = new T.SpotLight(0xffdcb0, 3.9, 0, .44, 1, 0); lamp.position.set(u[0], u[1], 400); const tg = spot(14, 4); lamp.target.position.set(...tg, 10); lamp.castShadow = true; lamp.shadow.mapSize.set(4096, 4096); lamp.shadow.radius = 6; lamp.shadow.bias = -.0003; lamp.shadow.camera.near = 100; lamp.shadow.camera.far = 900; s.add(lamp, lamp.target); s.add(new T.HemisphereLight(0xffe6c4, 0x5a3b22, .55))
  const c = new T.OrthographicCamera(-w / 2 / zoom, w / 2 / zoom, h / 2 / zoom, -h / 2 / zoom, -1500, 3000); c.up.set(0, 0, 1); c.position.set(...cam); c.lookAt(...at); c.setViewOffset(w, h, shift[0], shift[1], w, h); c.updateProjectionMatrix(); c.updateMatrixWorld(); r.render(s, c)
  return { url: r.domElement.toDataURL('image/jpeg', .9), at: Object.fromEntries(Object.entries(anchors).map(([k, p]) => [k, project(c, p, w, h)])) }
}
window.ink = (id, w, h, zoom) => {
  const k = 3, W = w * k, Hh = h * k, { m, anchors, cam, at } = build(id, true), r = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(W, Hh); r.outputColorSpace = T.LinearSRGBColorSpace
  const c = new T.OrthographicCamera(-w / 2 / zoom, w / 2 / zoom, h / 2 / zoom, -h / 2 / zoom, -2000, 3000); c.up.set(0, 0, 1); c.position.set(...cam); c.lookAt(...at); c.updateMatrixWorld()
  const grab = (list, mat) => { const s = new T.Scene(); s.background = new T.Color(0); list.forEach((x, i) => { const y = x.clone(); y.material = mat(x, i); s.add(y) }); r.render(s, c); const g = r.getContext(), a = new Uint8Array(W * Hh * 4); g.readPixels(0, 0, W, Hh, g.RGBA, g.UNSIGNED_BYTE, a); return a }
  const solid = m.filter(x => !x.userData.zone), zone = m.filter(x => x.userData.zone)
  const ids = grab(solid, (x, i) => new T.MeshBasicMaterial({ color: new T.Color((i + 1) * 20 / 255, 0, 0), side: T.DoubleSide })), nor = grab(solid, () => new T.MeshNormalMaterial({ side: T.DoubleSide }))
  const zi = grab([...solid, ...zone], (x) => x.userData.zone ? new T.MeshBasicMaterial({ color: x.userData.red ? 0x00ff00 : 0x0000ff, side: T.DoubleSide }) : new T.MeshBasicMaterial({ color: 0x000000 }))
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh; const g = cv.getContext('2d'), im = g.createImageData(W, Hh), d = im.data, up = new T.Vector3(0, 0, 1).transformDirection(c.matrixWorldInverse)
  const E = new Uint8Array(W * Hh), Z = new Uint8Array(W * Hh)
  for (let y = 1; y < Hh - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; for (const j of [i + 1, i + W]) { if (ids[i * 4] !== ids[j * 4]) E[i] = 3; else if (ids[i * 4]) { const q = Math.abs(nor[i * 4] - nor[j * 4]) + Math.abs(nor[i * 4 + 1] - nor[j * 4 + 1]) + Math.abs(nor[i * 4 + 2] - nor[j * 4 + 2]); if (q > 46) E[i] = Math.max(E[i], 2) } const a = zi[i * 4 + 2] + 2 * zi[i * 4 + 1], b = zi[j * 4 + 2] + 2 * zi[j * 4 + 1]; if (a !== b) Z[i] = 1 } }
  for (let i = 4 * W; i < E.length - 4 * W; i++) if (E[i] === 2) { let n = 0; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) if (E[i + a * W + b]) n++; if (n < 7) E[i] = 0 }
  const near = (A, i, rad) => { let v = 0; for (let a = -rad; a <= rad; a++) for (let b = -rad; b <= rad; b++) if (a * a + b * b <= rad * rad + 1) v = Math.max(v, A[i + a * W + b] || 0); return v }
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const i = y * W + x, o = ((Hh - 1 - y) * W + x) * 4; let col = [0, 0, 0, 0]
    if (ids[i * 4]) { const n = new T.Vector3(nor[i * 4] / 127.5 - 1, nor[i * 4 + 1] / 127.5 - 1, nor[i * 4 + 2] / 127.5 - 1), t = n.dot(up), sh = t > .6 ? 255 : 226 + 18 * n.x; const ws = solid[Math.round(ids[i * 4] / 20) - 1].material.userData.wash, pool = .93 + .1 * noise(x / 70, y / 70) + .03 * noise(x / 9, y / 9); col = ws.map(v => Math.min(255, v * sh / 255 * pool)).concat(255) }
        const e = near(E, i, 1), e3 = near(E, i, 2); if (near(Z, i, 1)) col = zi[i * 4 + 1] ? [179, 38, 30, 255] : [31, 63, 168, 255]; if (!zi[i * 4 + 2] && !zi[i * 4 + 1] && (e3 === 3 || e >= 2)) col = [43, 33, 26, 255]; else if ((zi[i * 4 + 2] || zi[i * 4 + 1]) && !near(Z, i, 1)) { const t = zi[i * 4 + 1] ? [214, 74, 62] : [104, 137, 232], a = e >= 2 ? .5 : .66, base = e >= 2 ? [43, 33, 26] : col[3] ? col : [243, 234, 214]; col = [0, 1, 2].map(n => base[n] * (1 - a) + t[n] * a).concat(255) }
    d.set(col, o) }
  g.putImageData(im, 0, 0); const out = document.createElement('canvas'); out.width = w * 2; out.height = h * 2; const q = out.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(cv, 0, 0, w * 2, h * 2)
  return { url: out.toDataURL('image/png'), at: Object.fromEntries(Object.entries(anchors).map(([n, p]) => [n, project(c, p, w, h)])) }
}
