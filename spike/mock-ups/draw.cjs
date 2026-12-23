const adv = require('./adv.json'), INK = '#2B1E16', BLUE = '#1F3FA8', RED = '#B3261E', FILM = '#F3EAD6'
const tw = (s, f) => [...s].reduce((a, c) => a + (adv[c] ?? .6), 0) * f
const T = (x, y, s, { f = 17, c = INK, a = 'start' } = {}) => `<text x="${x}" y="${y}" font-size="${f}" fill="${c}" text-anchor="${a}">${s}</text>`
const P = (d, c = INK, w = 1.2, x = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${x}></path>`
const R = (x, y, w, h, c = INK, sw = 1.2, fill = 'none', x2 = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${c}" stroke-width="${sw}" ${x2}></rect>`
const head = (x, y, ang, c = INK, L = 11) => { const p = (l, o) => [x - l * Math.cos(ang) - o * Math.sin(ang), y - l * Math.sin(ang) + o * Math.cos(ang)].map(n => n.toFixed(1)); return `<path d="M${x},${y} L${p(L, 2.9)} L${p(L, -2.9)} Z" fill="${c}"></path>` }
const lead = (pts, c = INK) => { const [a, b] = pts.slice(-2); return P('M' + pts.map(p => p.join(',')).join(' L'), c) + head(...b, Math.atan2(b[1] - a[1], b[0] - a[0]), c) }
const SYM = {
  pos: '<circle r="6"></circle><path d="M-10,0H10M0,-10V10"></path>', prof: '<path d="M-9.5,5.5 A9.5,9.5 0 0 1 9.5,5.5 Z"></path>', flat: '<path d="M-10,5 L-5,-5 H10 L5,5 Z"></path>', perp: '<path d="M-9,8 H9 M0,8 V-8"></path>',
  circ: '<path d="M-6,8 L5.4,-7.2"></path><path class="h" d="M7,-9.4 L4.9,-1.8 L.6,-5 Z"></path>', tot: '<path d="M-10,8 L-.4,-6 M0,8 L9.6,-6 M-10,8 H0"></path><path class="h" d="M1,-8.4 L-1,-1 L-5.2,-4 Z M11,-8.4 L9,-1 L4.8,-4 Z"></path>',
  conc: '<circle r="8.5"></circle><circle r="4.5"></circle>',
}
const sym = (k, c = INK, w = 1.6) => `<g fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round">${SYM[k].replace(/class="h"/g, `fill="${c}" stroke="none"`)}</g>`
const icon = (k, c = 'currentColor', s = 26, label) => `<svg width="${s}" height="${s}" viewBox="-13 -13 26 26" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${sym(k, c, 1.7)}</svg>`
const mod = (x, y, m, c, f) => `<circle cx="${x}" cy="${y}" r="${f * .62}" fill="none" stroke="${c}" stroke-width="1.3"></circle>` + T(x, y + f * .33, m, { f: f * .92, c, a: 'middle' })
/** A feature control frame. Cells are symbol names or text; "(M)" at the end draws a modifier. */
function frame(x, y, cells, { c = INK, h = 28, f = 17, on } = {}) {
  let cx = x, out = ''
  for (const cell of cells) {
    if (SYM[cell]) { out += `<g transform="translate(${cx + 16},${y + h / 2}) scale(${h / 30})">${sym(cell, c)}</g>`; cx += 32 }
    else { const m = cell.match(/\((\w)\)$/), t = cell.replace(/\(\w\)$/, ''), w = tw(t, f), W = w + (m ? f * 1.5 : 0) + 15; out += T((cx + 7.5).toFixed(1), y + h / 2 + f * .35, t, { f, c }); if (m) out += mod(cx + 7.5 + w + f * .84, y + h / 2, m[1], c, f); cx += W }
    out += P(`M${cx.toFixed(1)},${y} V${y + h}`, c)
  }
  const w = cx - x
  return { w, s: (on ? R(x - 6, y - 6, w + 12, h + 12, c, 1.2, 'rgba(31,63,168,.09)', 'stroke-dasharray="4 3"') : '') + R(x, y, w.toFixed(1), h, c, 1.2, 'rgba(255,252,243,.6)') + out }
}
/** A datum feature symbol: a filled triangle on (x, y), then a boxed letter in the direction given. */
function datum(x, y, dir, l, c = INK, gap = 10) {
  const [dx, dy] = { d: [0, 1], u: [0, -1], r: [1, 0], l: [-1, 0] }[dir], q = 13, bx = x + dx * (11 + gap + q), by = y + dy * (11 + gap + q)
  return `<path d="M${x - dy * 7},${y - dx * 7} L${x + dy * 7},${y + dx * 7} L${x + dx * 11},${y + dy * 11} Z" fill="${c}"></path>` + P(`M${x + dx * 11},${y + dy * 11} L${x + dx * (11 + gap)},${y + dy * (11 + gap)}`, c) + R(bx - q, by - q, 26, 26, c, 1.2, 'rgba(255,252,243,.6)') + T(bx, by + 6, l, { a: 'middle', c })
}
const dimText = (x, y, s, box) => { const w = tw(s, 17) + 12; return R(x - w / 2 - (box ? 0 : 2), y - 13, w, 26, box ? INK : 'none', 1.2, FILM) + T(x, y + 6, s, { a: 'middle' }) }
const dimH = (a, b, y, s, box, from) => P(`M${a},${from[0]} V${y + 7} M${b},${from[1]} V${y + 7}`) + P(`M${a},${y} H${b}`) + head(a, y, Math.PI) + head(b, y, 0) + dimText((a + b) / 2, y, s, box)
const dimV = (a, b, x, s, box, from) => { const e = x > from[0] ? 7 : -7; return P(`M${from[0]},${a} H${x + e} M${from[1]},${b} H${x + e}`) + P(`M${x},${a} V${b}`) + head(x, a, -Math.PI / 2) + head(x, b, Math.PI / 2) + dimText(x, (a + b) / 2, s, box) }
const CL = 'stroke-dasharray="16 4 4 4"', HID = 'stroke-dasharray="7 4"', FACE = 'rgba(221,229,228,.75)'
const svg = (w, body, label, vb = '0 0 560 540') => { const [, , a, b] = vb.split(' ').map(Number); return `<svg width="${w}" height="${Math.round(w * b / a)}" viewBox="${vb}" role="img" aria-label="${label}" style="display: block; font-family: 'Routed Gothic', 'B612', sans-serif">${body}</svg>` }
const drawings = {
  p08(w, { cells = ['pos', '⌀0.2(M)', 'A'] } = {}) {
    let s = R(60, 170, 300, 300, INK, 2.2, FACE)
    for (const x of [110, 310]) for (const y of [220, 420]) s += `<circle cx="${x}" cy="${y}" r="13" fill="${FILM}" stroke="${INK}" stroke-width="2.2"></circle>` + P(`M${x - 24},${y} H${x + 24} M${x},${y - 24} V${y + 24}`, INK, 1, CL)
    s += R(452, 170, 35, 300, INK, 2.2, FACE); for (const y of [220, 420]) s += P(`M452,${y - 13} H487 M452,${y + 13} H487`, INK, 1.2, HID) + P(`M443,${y} H496`, INK, 1, CL)
    s += dimH(110, 310, 505, '80', 1, [446, 446]) + dimV(220, 420, 26, '80', 1, [84, 84])
    s += datum(487, 320, 'r', 'A') + frame(446, 500, ['flat', '0.05']).s + lead([[510, 500], [510, 452], [488, 440]])
    const o = frame(14, 66, ['prof', '1', 'A', 'B']); s += o.s + lead([[14 + o.w, 80], [160, 80], [160, 169]]) + `<circle cx="160" cy="80" r="6" fill="${FILM}" stroke="${INK}" stroke-width="1.2"></circle>`
    s += T(330, 44, '4X', { c: BLUE, f: 19 }) + T(330 + tw('4X ', 19), 44, '⌀10.3–10.5', { f: 19 }) + lead([[324, 38], [306, 38], [309, 206]]) + frame(330, 60, cells, { c: BLUE, on: 1 }).s + datum(352, 88, 'd', 'B')
    return svg(w, s, 'Drawing of the cover: front view with four holes 80 by 80 apart, 4X diameter 10.3 to 10.5, position diameter 0.2 at MMC to A, and a side view with datum A on the seating face')
  },
  p13(w, { cells = ['prof', '0.4', 'A', 'B', 'C'] } = {}) {
    let s = P('M160,416 H430 V335 A135,135 0 0 0 295,200 H160 Z', INK, 2.2, `style="fill: ${FACE}"`)
    s += P('M295,322 V348 M282,335 H308', INK, 1) + lead([[295, 335], [421.9, 288.8]]); s += R(326, 304, tw('R50', 17) + 12, 26, INK, 1.2, '#E3E7E2') + T(332, 323, 'R50')
    s += dimH(160, 430, 518, '100', 1, [424, 424]) + dimV(200, 416, 462, '80', 1, [303, 438])
    s += frame(204, 436, ['perp', '0.05', 'A']).s + lead([[204, 450], [186, 450], [186, 417]]) + datum(226, 464, 'd', 'B', INK, 0)
    const c = frame(6, 262, ['perp', '0.05', 'A', 'B']); s += c.s + lead([[6 + c.w, 276], [159, 276]]) + datum(28, 290, 'd', 'C')
    s += R(494, 200, 22, 216, INK, 2.2, FACE) + datum(516, 300, 'r', 'A', INK, 2) + frame(470, 462, ['flat', '0.05']).s + lead([[528, 462], [528, 400], [517, 390]])
    s += T(440, 436, 'D', { f: 18 }) + T(143, 196, 'E', { f: 18 })
    s += frame(330, 54, cells, { c: BLUE, on: 1 }).s + lead([[330, 68], [306, 68], [388, 238]], BLUE) + T(330, 112, 'D ↔ E', { f: 18 })
    return svg(w, s, 'Drawing of the cover: a 100 by 80 plate with one R50 corner, profile of a surface 0.4 to A, B, C between points D and E')
  },
  p15(w, { cells = ['circ', '0.05', 'A-B'] } = {}) {
    let s = R(60, 250, 60, 80, INK, 2.2, FACE) + R(440, 250, 60, 80, INK, 2.2, FACE) + R(120, 230, 320, 120, INK, 2.2, FACE) + P('M40,290 H520', INK, 1, CL)
    for (const [x, tx, l] of [[90, 14, 'A'], [470, 396, 'B']]) { s += lead([[x, 204], [x, 249]]) + lead([[x, 404], [x, 331]]) + T(tx, 422, '⌀19.98–20'); s += frame(tx, 432, ['tot', '0.01', 'A-B']).s + datum(tx + 24, 460, 'd', l) }
    s += lead([[200, 186], [200, 229]]) + lead([[200, 392], [200, 351]]) + P('M200,186 H188') + T(182, 192, '⌀29.9–30', { a: 'end' })
    s += frame(312, 92, cells, { c: BLUE, on: 1 }).s + lead([[312, 106], [290, 106], [330, 229]], BLUE)
    return svg(w, s, 'Drawing of the shaft: a roller of diameter 29.9 to 30 between two journals of diameter 19.98 to 20, datums A and B, with circular runout 0.05 to A-B on the roller')
  },
}
module.exports = { tw, T, P, R, head, lead, frame, datum, icon, mod, svg, drawings, INK, BLUE, RED, FILM }
