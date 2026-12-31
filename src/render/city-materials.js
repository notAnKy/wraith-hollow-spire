import * as THREE from 'three/webgpu'
import {
  positionLocal, normalGeometry, texture, normalMap, vec2, vec3, float, select, abs, floor, fract,
  step, smoothstep, max, min, mix, sin, dot, pow, clamp, time, mx_noise_float, fwidth, exp, mod, length, cameraPosition, normalize, reflect,
} from 'three/tsl'
import { flatAttribute } from './flat.js'
import { MOON, moonlit } from './shade.js'

// Pseudo-random 0..1 from a vec2.
const h21 = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453))

// The neon colour a building wears on its crown and corners.
const accentOf = (seed) => {
  const a = h21(vec2(seed, 7.0))
  return select(a.lessThan(0.45), vec3(1.0, 0.1, 0.45),
    select(a.lessThan(0.68), vec3(0.15, 0.85, 1.0),
      select(a.lessThan(0.84), vec3(1.0, 0.28, 0.12), vec3(0.85, 0.75, 1.0))))
}

// Window and texture layout per surface. Sizes in metres.
export const LAYOUT = {
  metal: { colW: 1.25, floorH: 3.4, mx: 0.06, my: 0.16, lit: 0.36, scale: 3.0, arch: false, tone: 0.55, glassy: true }, // glass towers
  church: { colW: 2.0, floorH: 3.9, mx: 0.24, my: 0.14, lit: 0.26, scale: 2.4, arch: true, tone: 0.9 }, // gothic stone
  castle: { colW: 2.0, floorH: 3.9, mx: 0.24, my: 0.14, lit: 0.26, scale: 2.2, arch: true, tone: 0.8 },
  brick: { colW: 1.8, floorH: 3.9, mx: 0.2, my: 0.26, lit: 0.3, scale: 2.0, arch: false, tone: 0.8 },
  concrete: { colW: 2.0, floorH: 3.9, mx: 0.18, my: 0.26, lit: 0.3, scale: 3.0, arch: false, tone: 0.75 },
  chipped: { colW: 3.1, floorH: 3.9, mx: 0.16, my: 0.26, lit: 0.0, scale: 3.0, arch: false, tone: 0.7 }, // bridge
}

// Painted palettes (sRGB). Colour comes from here; the photo texture only supplies its pattern of
// bricks, mortar and stone, so the whole city keeps one painted family of colours.
const PALETTES = {
  // reds, terracotta, rust, a sooty brown, a London yellow stock, a painted cream, a green-glazed brick
  brick: [[0.56, 0.22, 0.16], [0.64, 0.33, 0.21], [0.46, 0.19, 0.21], [0.58, 0.38, 0.29], [0.72, 0.42, 0.24], [0.36, 0.22, 0.18], [0.7, 0.58, 0.38], [0.78, 0.72, 0.6], [0.3, 0.42, 0.34]],
  // render and concrete: cream, sage, slate blue, mauve, mustard, mint, salmon, sky, olive, off-white, teal
  concrete: [[0.7, 0.64, 0.54], [0.47, 0.53, 0.48], [0.42, 0.45, 0.58], [0.62, 0.52, 0.62], [0.74, 0.6, 0.28], [0.48, 0.66, 0.58], [0.76, 0.5, 0.44], [0.5, 0.62, 0.74], [0.5, 0.52, 0.32], [0.82, 0.8, 0.74], [0.24, 0.5, 0.52]],
  church: [[0.52, 0.47, 0.55], [0.6, 0.52, 0.43], [0.47, 0.44, 0.53], [0.66, 0.62, 0.54], [0.5, 0.36, 0.3], [0.4, 0.44, 0.42]],
  castle: [[0.48, 0.44, 0.5], [0.57, 0.49, 0.41], [0.62, 0.58, 0.5], [0.42, 0.4, 0.36]],
  // glass towers: midnight blue, violet, teal glass, bronze glass, emerald, steel, black glass
  metal: [[0.19, 0.23, 0.34], [0.24, 0.21, 0.32], [0.12, 0.3, 0.32], [0.34, 0.24, 0.16], [0.12, 0.28, 0.2], [0.3, 0.34, 0.4], [0.08, 0.08, 0.1]],
  chipped: [[0.47, 0.45, 0.5]],
}
const lin = (c) => vec3(...c.map((v) => Math.pow(v, 2.2)))
function paletteOf(key, seed) {
  const list = PALETTES[key]
  const h = h21(vec2(seed, 23.0))
  let col = lin(list[list.length - 1])
  for (let i = list.length - 2; i >= 0; i--) col = select(h.lessThan((i + 1) / list.length), lin(list[i]), col)
  return col
}

// A building surface drawn like a comic panel: flat painted colour with an artist's gradient,
// masonry and window frames in ink, flat lit windows with drawn blinds, a glint across dark glass,
// flat glowing shopfronts. No photo textures, no parallax, no noise: cheap on any GPU.
// The merged mesh is in world space, so positionLocal is the world position.
const INK = vec3(0.012, 0.006, 0.022)
const aaIn = (x, lo, hi, w) => smoothstep(float(lo).sub(w), float(lo).add(w), x).mul(float(1).sub(smoothstep(float(hi).sub(w), float(hi).add(w), x)))
// a thin inked line at every whole number of x (about one pixel wide), fading out where they crowd
const inkLines = (x) => {
  const w = fwidth(x).max(1e-4)
  const d = abs(fract(x.add(0.5)).sub(0.5))
  return float(1).sub(smoothstep(w.mul(0.6), w.mul(1.6), d)).mul(float(1).sub(smoothstep(0.12, 0.35, w)))
}

export function buildingMaterial(key) {
  const L = LAYOUT[key]
  const m = new THREE.MeshStandardNodeMaterial()
  const wp = positionLocal
  const n = normalGeometry
  const bmin = flatAttribute('bmin', 'vec3')
  const bmax = flatAttribute('bmax', 'vec3')
  const tint = flatAttribute('tint', 'vec3')
  const meta = flatAttribute('bmeta', 'vec2')
  const seed = meta.x

  const side = step(abs(n.y), 0.5)
  const roof = step(0.5, n.y)
  const xFace = step(0.5, abs(n.x))
  const u = mix(wp.x.sub(bmin.x), wp.z.sub(bmin.z), xFace)
  const faceW = mix(bmax.x.sub(bmin.x), bmax.z.sub(bmin.z), xFace)
  const fromTop = bmax.y.sub(wp.y)
  const faceId = floor(n.x.add(n.z.mul(3.0)).add(5.5)) // a whole number: it feeds the hashes
  const tall = step(10.0, bmax.y.sub(bmin.y))

  // ---- the painted wall ----
  const pal = paletteOf(key, seed).mul(tint)
  // lighter toward the top, as a painter would wash it; broad soft blotches of tone
  const grad = smoothstep(0.0, 1.0, wp.y.sub(bmin.y).div(bmax.y.sub(bmin.y).max(1.0))).mul(0.3).add(0.82)
  const blot = sin(wp.x.mul(0.19).add(wp.y.mul(0.11)).add(seed.mul(9.0))).mul(sin(wp.z.mul(0.16).sub(wp.y.mul(0.08)).add(seed))).mul(0.07).add(1.0)
  const wall0 = pal.mul(grad).mul(blot)
  // ---- this building's facade recipe (world/facade.js) ----
  const fac = flatAttribute('bfac', 'vec4')
  const fvar = flatAttribute('bvar', 'vec4')
  const colW = fac.x, floorH = fac.y, MX = fac.z, MY = fac.w
  const variant = fvar.x
  const isV = (v) => step(abs(variant.sub(v)), 0.5)
  const flag = (bit) => step(0.5, fract(fvar.y.div(bit * 2)))
  const groundBox = step(bmin.y, 1.0)
  // masonry in ink: brick courses, stone courses, concrete panel seams, curtain-wall floor lines
  const course = key === 'concrete' || key === 'metal' ? floorH : float({ brick: 0.62, church: 1.1, castle: 1.1, chipped: 1.4 }[key])
  const seam = inkLines(wp.y.div(course)).mul(side).mul(step(0.6, fromTop))
  const vseam = key === 'concrete' ? inkLines(u.div(3.0)).mul(side) : float(0)
  // roofs: tar-paper membrane laid in strips, its overlaps inked; a darker strip of flashing round the edge
  const roofSeam = inkLines(mix(wp.x, wp.z, step(0.5, fract(seed.mul(13.0)))).div(1.8)).mul(roof).mul(0.45)
  const flashing = float(1).sub(smoothstep(0.6, 1.1, min(min(wp.x.sub(bmin.x), bmax.x.sub(wp.x)), min(wp.z.sub(bmin.z), bmax.z.sub(wp.z))))).mul(roof)

  // ---- windows ----
  const cols = max(1.0, floor(faceW.div(colW)))
  const cw = faceW.div(cols)
  const g = vec2(u.div(cw), wp.y.div(floorH))
  const cell = floor(g)
  const f = fract(g)
  const pw = vec2(fwidth(g.x), fwidth(g.y)).mul(0.75).max(vec2(1e-4))
  const wf = vec2(f.x.sub(MX).div(float(1).sub(MX.mul(2))), f.y.sub(MY).div(float(1).sub(MY.mul(1.5))))
  let mask = aaIn(f.x, MX, float(1).sub(MX), pw.x).mul(aaIn(f.y, MY, float(1).sub(MY.mul(0.5)), pw.y))
  let outer = aaIn(f.x, MX.sub(0.045), float(1).sub(MX).add(0.045), pw.x).mul(aaIn(f.y, MY.sub(0.035), float(1).sub(MY.mul(0.5)).add(0.035), pw.y))
  if (L.arch) {
    const ay = wf.y.sub(1 - 0.38).div(0.38)
    const ax = abs(wf.x.sub(0.5)).mul(2.0)
    const archCut = select(ay.greaterThan(0.0), float(1).sub(smoothstep(float(1).sub(ay.mul(ay)).sub(0.04), float(1).sub(ay.mul(ay)).add(0.04), ax)), float(1))
    // pointed arches on the classic and tall-window stone facades
    const archOn = isV(0).add(isV(2))
    mask = mix(mask, mask.mul(archCut), archOn)
    outer = mix(outer, outer.mul(select(ay.greaterThan(-0.1), float(1).sub(smoothstep(float(1.12).sub(ay.mul(ay)).sub(0.04), float(1.12).sub(ay.mul(ay)).add(0.04), ax)), float(1))), archOn)
  }
  // crown band: the top storey is solid, lighter stone with an inked line under it
  const crownH = floorH.mul(0.9).add(0.3)
  const crownOn = flag(2).mul(side).mul(step(14.0, bmax.y.sub(bmin.y)))
  const crownBand = step(fromTop, crownH).mul(crownOn)
  // corner stones (quoins), long and short in turn, on brick and stone
  const cd = min(u, faceW.sub(u))
  const qw = select(fract(floor(wp.y.div(0.8)).mul(0.5)).lessThan(0.25), float(0.95), float(0.6))
  const quoin = step(cd, qw).mul(flag(4)).mul(side).mul(step(4.4, wp.y))
  const zone = step(4.5, wp.y).mul(step(1.3, fromTop)).mul(side).mul(float(1).sub(crownBand)).mul(float(1).sub(quoin))
  const has = L.lit === 0 ? 0 : 1
  const isWin = mask.mul(zone).mul(has)
  const ring = outer.sub(mask).max(0.0).mul(zone).mul(has)

  const floorLit = h21(vec2(cell.y.add(faceId.mul(31.0)), seed.mul(77.0)))
  // some buildings blaze, some have gone home: big dark shapes between the bright ones
  const awake = h21(vec2(seed, 71.0))
  const busy = select(awake.lessThan(0.34), float(0.22), select(awake.lessThan(0.78), float(0.85), float(1.75)))
  const litRate = select(floorLit.greaterThan(0.95), float(0.8), float(L.lit).mul(busy).min(0.75))
  const lit = step(float(1).sub(litRate), h21(cell.add(vec2(faceId.mul(17.3), seed.mul(101.0)))))
  const hc = h21(cell.yx.mul(1.31).add(seed))
  const lightCol = select(hc.lessThan(0.62), vec3(1.0, 0.62, 0.3),
    select(hc.lessThan(0.74), vec3(1.0, 0.25, 0.55), select(hc.lessThan(0.96), vec3(0.9, 0.84, 1.0), vec3(0.3, 0.9, 1.0))))
  const inten = mix(0.6, 1.5, h21(cell.mul(1.7).add(seed)))
  // flat two-tone room: the blind drawn down to blindTo, a figure's shadow in a few
  const blindTo = mix(0.45, 1.05, h21(cell.mul(2.3).add(seed).add(5.0)))
  const blind = step(blindTo, wf.y)
  const litPane = lightCol.mul(inten).mul(mix(float(1), float(0.45), blind))
  // dark glass: deep blue-violet with the comic glint, two diagonal strokes
  const s = wf.x.add(wf.y.mul(0.7))
  const glintOn = step(0.45, h21(cell.mul(4.1).add(seed)))
  const glint = aaIn(s, 0.5, 0.62, pw.x.mul(2.0)).add(aaIn(s, 0.7, 0.75, pw.x.mul(2.0))).mul(glintOn)
  const darkPane = mix(vec3(0.02, 0.025, 0.07), vec3(0.06, 0.09, 0.22), wf.y).add(vec3(0.5, 0.55, 0.8).mul(glint).mul(0.35))
  // window cross bar, in ink
  const bar = max(aaIn(wf.x, 0.48, 0.52, pw.x.mul(1.5)), aaIn(wf.y, 0.6, 0.63, pw.y.mul(1.5))).mul(isWin)
  // glass turned to the moon holds the ember sky, brighter up the pane; the towers' shadows cut across it
  const facing = smoothstep(0.05, 0.3, dot(n, vec3(MOON.x, MOON.y, MOON.z))).mul(moonlit())
  const ember = mix(vec3(0.3, 0.05, 0.14), vec3(0.95, 0.34, 0.17), smoothstep(0.0, 1.0, wf.y.mul(0.7).add(h21(cell.add(seed)).mul(0.3))))
  const pane = mix(mix(darkPane, ember.add(vec3(0.9, 0.6, 0.4).mul(glint).mul(0.4)), facing.mul(0.85)), litPane, lit)

  // far away the grid is smaller than a pixel: use its average instead of shimmering
  const far = smoothstep(0.25, 0.6, max(fwidth(g.x), fwidth(g.y)))
  const winFrac = float(1).sub(MX.mul(2)).mul(float(1).sub(MY.mul(1.5)))
  const avgEmit = vec3(1.0, 0.5, 0.4).mul(winFrac.mul(L.lit * 0.6).mul(busy)).mul(step(4.5, wp.y)).mul(side)
  const windowEmit = mix(pane.mul(isWin), avgEmit.add(vec3(0.5, 0.15, 0.13).mul(facing).mul(winFrac).mul(has).mul(step(4.5, wp.y)).mul(side)), far)
  const glassMask = mix(isWin, winFrac.mul(has).mul(step(4.5, wp.y)).mul(side), far)

  // ---- the facade variants, drawn on the wall ----
  const upper = step(4.4, wp.y).mul(side)
  // pilasters: raised strips between window columns, a shade lighter, edged in ink
  const pd = min(f.x, float(1).sub(f.x))
  const pilW = MX.mul(0.7)
  const pil = float(1).sub(smoothstep(pilW.sub(pw.x), pilW.add(pw.x), pd)).mul(isV(4)).mul(upper)
  const pilInk = step(abs(pd.sub(pilW)), pw.x.mul(1.3)).mul(isV(4)).mul(upper)
  // two-tone bands / spandrels: the strip between window rows in a second colour
  const between = float(1).sub(aaIn(f.y, MY.mul(0.55), float(1).sub(MY.mul(0.25)), pw.y))
  const bandOn = isV(5).add(isV(3)).mul(upper).mul(step(4.5, wp.y))
  const wall2 = paletteOf(key, seed.add(0.37)).mul(tint).mul(grad).mul(select(isV(3).greaterThan(0.5), float(0.5), float(1.18)))
  // a heavy base storey above the shops: darker, with deep horizontal joints
  const baseTop = floorH.mul(1.15).add(groundBox.mul(4.4))
  const rustic = step(wp.y.sub(bmin.y), baseTop).mul(step(groundBox.mul(4.4), wp.y.sub(bmin.y))).mul(flag(1)).mul(side).mul(groundBox)
  const rusticInk = inkLines(wp.y.div(0.65)).mul(rustic)
  const crownInk = step(abs(fromTop.sub(crownH)), fwidth(wp.y).mul(1.4).max(0.03)).mul(crownOn)
  const quoinInk = max(inkLines(wp.y.div(0.8)), step(abs(cd.sub(qw)), fwidth(u).mul(1.3).max(0.02))).mul(quoin)
  let wall = mix(wall0, wall0.mul(1.22), pil)
  wall = mix(wall, wall2, between.mul(bandOn))
  wall = mix(wall, wall.mul(0.74), rustic)
  wall = mix(wall, wall0.mul(1.28), max(crownBand, quoin))

  // ---- window dressing on wdPunched masonry: stone sills and lintels, painted shutters, flower boxes ----
  const wdPunched = isV(0).add(isV(2)).add(isV(4)).min(1.0).mul(zone).mul(key !== 'metal' && key !== 'chipped' ? 1 : 0)
  const wdWinX = aaIn(f.x, MX.sub(0.03), float(1).sub(MX).add(0.03), pw.x)
  const wdSill = wdWinX.mul(aaIn(f.y, MY.sub(0.055), MY, pw.y)).mul(wdPunched)
  const wdLintel = L.arch ? float(0) : wdWinX.mul(aaIn(f.y, float(1).sub(MY.mul(0.5)), float(1).sub(MY.mul(0.5)).add(0.045), pw.y)).mul(wdPunched)
  const wdSillInk = step(abs(f.y.sub(MY.sub(0.055))), pw.y.mul(1.3)).mul(wdWinX).mul(wdPunched)
  const wdShOn = step(fvar.z, 0.35).mul(wdPunched).mul(step(0.16, MX))
  const wdShW = MX.sub(0.02).min(0.15)
  const wdWinY = aaIn(f.y, MY, float(1).sub(MY.mul(0.5)), pw.y)
  const winShutter = max(aaIn(f.x, MX.sub(wdShW), MX.sub(0.012), pw.x), aaIn(f.x, float(1).sub(MX).add(0.012), float(1).sub(MX).add(wdShW), pw.x)).mul(wdWinY).mul(wdShOn)
  const wdSk = fract(fvar.z.mul(11.0))
  const wdShCol = select(wdSk.lessThan(0.25), vec3(0.12, 0.34, 0.2), select(wdSk.lessThan(0.5), vec3(0.15, 0.27, 0.48), select(wdSk.lessThan(0.75), vec3(0.55, 0.13, 0.1), vec3(0.66, 0.5, 0.16))))
  const wdSlats = inkLines(f.y.mul(16.0)).mul(winShutter)
  const wdBoxOn = step(h21(cell.add(vec2(seed.mul(3.7), 9.0))), 0.14).mul(wdPunched)
  const wdFlowerBox = wdWinX.mul(aaIn(f.y, MY.sub(0.13), MY.sub(0.055), pw.y)).mul(wdBoxOn)
  const wdBlooms = step(0.55, fract(f.x.mul(28.0))).mul(step(MY.sub(0.1), f.y))
  const wdBoxCol = mix(vec3(0.16, 0.42, 0.14), vec3(0.9, 0.22, 0.32), wdBlooms)
  wall = mix(wall, wall0.mul(1.5).add(0.04), max(wdSill, wdLintel))
  wall = mix(wall, wdShCol, winShutter)
  wall = mix(wall, wdBoxCol, wdFlowerBox)
  const dressInk = max(wdSillInk.mul(0.7), wdSlats.mul(0.5))
  const variantInk = max(max(pilInk, rusticInk.mul(0.7)), max(crownInk, quoinInk.mul(0.6)))

  // ---- neon: a crown strip under the cornice, and on some towers neon up the corners ----
  const acc = accentOf(seed)
  const crown = step(0.35, h21(vec2(seed, 3.0))).mul(tall)
  const strip = smoothstep(0.16, 0.04, abs(fromTop.sub(1.05))).mul(crown).mul(side)
  const flick = sin(time.mul(3.0).add(seed.mul(40.0))).mul(0.15).add(0.85)
  const edgeOn = step(0.78, h21(vec2(seed, 11.0))).mul(tall)
  const edge = smoothstep(0.18, 0.0, min(u, faceW.sub(u))).mul(edgeOn).mul(step(4.0, wp.y)).mul(side)
  const neon = acc.mul(strip.mul(flick).mul(5.0).add(edge.mul(3.5)))

  // ---- street level: flat glowing shopfronts ----
  const shopZone = step(bmin.y, 1.0).mul(step(wp.y, 4.4)).mul(side).mul(step(meta.y, 9.5))
  const bays = max(1.0, floor(faceW.div(4.2)))
  const sw = faceW.div(bays)
  const bu = fract(u.div(sw))
  const bi = floor(u.div(sw))
  const sh = h21(vec2(bi.add(faceId.mul(13.0)), seed.mul(51.0)))
  const open = step(0.22, sh)
  const bpw = fwidth(u.div(sw)).mul(0.75).max(1e-4)
  const ypw = fwidth(wp.y).mul(0.75).max(1e-4)
  const glassS = aaIn(bu, 0.07, 0.93, bpw).mul(aaIn(wp.y, 0.3, 3.05, ypw))
  const frameS = aaIn(bu, 0.045, 0.955, bpw).mul(aaIn(wp.y, 0.22, 3.12, ypw)).sub(glassS).max(0.0)
  const shopCol = select(sh.lessThan(0.45), vec3(1.0, 0.6, 0.3),
    select(sh.lessThan(0.65), vec3(1.0, 0.25, 0.55), select(sh.lessThan(0.82), vec3(0.35, 0.9, 1.0), vec3(0.95, 0.9, 1.0))))
  // shelves and goods as silhouettes against the lit back of the shop
  const shelfY = fract(wp.y.mul(0.8).add(0.1))
  const shelf = step(0.9, shelfY).mul(step(0.5, wp.y)).mul(step(wp.y, 2.4))
  const goods = step(0.45, h21(vec2(floor(bu.mul(11.0)), floor(wp.y.mul(0.8).add(0.1)).add(bi.mul(7.0)).add(seed)))).mul(step(0.55, shelfY)).mul(step(shelfY, 0.9)).mul(step(0.5, wp.y)).mul(step(wp.y, 2.4))
  const glow = mix(float(0.65), float(1.35), smoothstep(0.3, 3.0, wp.y))
  const sbar = max(aaIn(bu, 0.345, 0.358, bpw), aaIn(bu, 0.642, 0.655, bpw)).max(aaIn(wp.y, 2.45, 2.53, ypw))
  const door = aaIn(bu, 0.4, 0.6, bpw).mul(step(wp.y, 2.45))
  const shopLit = shopCol.mul(glow).mul(float(1).sub(max(shelf, goods).mul(0.8))).mul(float(1).sub(door.mul(0.55)))
  const shopEmit = shopLit.mul(float(1).sub(sbar)).mul(glassS).mul(open).mul(shopZone).mul(1.25)
  const shopGlass = glassS.mul(shopZone)
  // closed bays: a rolled-down shutter, slats in ink
  const shutter = glassS.mul(float(1).sub(open)).mul(shopZone)
  const slats = inkLines(wp.y.mul(3.0))
  const band = step(3.3, wp.y).mul(step(wp.y, 4.15)).mul(step(0.06, bu)).mul(step(bu, 0.94)).mul(shopZone)

  // ---- assemble ----
  // roofs in their own colours: gravel, tar, teal membrane, red coating, slate blue, sand. Full moonlight
  // multiplies these by about 1.6, and past 0.95 the bloom starts: a roof fills the screen, so its
  // glow washes everything out, Wraith included. Keep the brightness of each under 0.4.
  const rh = h21(vec2(seed, 61.0))
  const roofPal = select(rh.lessThan(0.22), vec3(0.31, 0.29, 0.37), select(rh.lessThan(0.4), vec3(0.17, 0.17, 0.23), select(rh.lessThan(0.55), vec3(0.1, 0.32, 0.34),
    select(rh.lessThan(0.7), vec3(0.44, 0.16, 0.11), select(rh.lessThan(0.85), vec3(0.17, 0.27, 0.46), vec3(0.46, 0.35, 0.23))))))
  const roofCol = roofPal.mul(blot).mul(float(1).sub(flashing.mul(0.35)))
  const painted = mix(wall, roofCol, roof)
  const glassBase = vec3(0.01, 0.01, 0.02)
  const allGlass = max(glassMask, shopGlass)
  const shutterCol = mix(vec3(0.16, 0.15, 0.19), INK, slats.mul(0.8))
  let col = mix(painted, glassBase, allGlass)
  col = mix(col, shutterCol, shutter)
  col = mix(col, col.mul(0.25), band)
  // every inked mark: masonry seams, window frames and bars, shop frames
  const ink = max(max(max(seam.mul(0.55), vseam.mul(0.5)), max(roofSeam, max(variantInk, dressInk))).mul(float(1).sub(allGlass)), max(ring, bar).mul(float(1).sub(far))).max(max(frameS, sbar.mul(glassS)).mul(shopZone))
  m.colorNode = mix(col, INK, clamp(ink, 0.0, 1.0))
  m.roughnessNode = float(0.85)
  m.metalnessNode = float(0)

  // a little light bounced up from the neon streets onto the lower walls
  const bounce = vec3(0.5, 0.05, 0.22).mul(exp(max(wp.y, 0.0).div(-18.0))).mul(pal).mul(0.18).mul(side)
  // thin warm rim lines on corners and rooflines, brighter on the faces turned to the light
  const sunDir = vec3(MOON.x, MOON.y, MOON.z)
  const lightFacing = max(dot(n, sunDir), 0.0)
  const ew = fwidth(u).mul(1.2).max(0.02)
  const corner = float(1).sub(smoothstep(ew, ew.mul(2.5), min(u, faceW.sub(u))))
  const topEdge = float(1).sub(smoothstep(ew, ew.mul(2.5), fromTop))
  const rim = max(corner, topEdge).mul(side).mul(step(2.0, wp.y))
  const rimLight = vec3(1.0, 0.25, 0.55).mul(rim).mul(lightFacing.mul(0.9).add(0.12)).mul(0.7)
  const notInk = float(1).sub(clamp(ink, 0.0, 1.0))
  m.emissiveNode = windowEmit.mul(notInk).add(neon).add(shopEmit).add(bounce).add(rimLight)
  m.envMapIntensity = 0.15
  return m
}

// Streets drawn flat: violet asphalt, rose paving slabs and lilac plaza setts with their joints in
// ink, a light kerb with an inked edge, the road markings, and lamp-pool splashes far away.
export function streetMaterial() {
  const m = new THREE.MeshStandardNodeMaterial()
  const wp = positionLocal
  const cx = mod(wp.x.sub(22.0), 44.0)
  const dx = min(cx, float(44.0).sub(cx))
  const cz = mod(wp.z.sub(22.0), 44.0)
  const dz = min(cz, float(44.0).sub(cz))
  const inCity = step(max(abs(wp.x), abs(wp.z)), 900.0)
  const road = inCity.mul(max(step(dx, 7.0), step(dz, 7.0)))
  const walk = inCity.mul(max(step(dx, 9.0), step(dz, 9.0))).sub(road)
  const plaza = float(1).sub(road).sub(walk)

  const blot = sin(wp.x.mul(0.07).add(wp.z.mul(0.05))).mul(sin(wp.z.mul(0.06).sub(wp.x.mul(0.04)))).mul(0.08).add(1.0)
  const asphalt = lin([0.2, 0.17, 0.25])
  const paving = lin([0.56, 0.46, 0.5])
  const setts = lin([0.44, 0.39, 0.5])
  // lanes worn a touch darker down their middles, where the tyres run
  const lane = smoothstep(1.4, 0.0, abs(abs(min(dx, dz)).sub(3.5))).mul(road).mul(0.12)
  const base = asphalt.mul(road).mul(float(1).sub(lane)).add(paving.mul(walk)).add(setts.mul(plaza)).mul(blot)
  // the kerb: a pale stone strip with an inked edge on the road side
  const kd = min(abs(dx.sub(7.0)), abs(dz.sub(7.0)))
  const kerb = step(min(dx, dz), 7.45).mul(step(7.0, min(dx, dz))).mul(inCity)
  const kerbInk = float(1).sub(smoothstep(0.0, fwidth(kd).mul(1.5).max(0.02), kd)).mul(inCity)
  const slabs = max(inkLines(wp.x.div(1.6)), inkLines(wp.z.div(1.6))).mul(walk)
  const settLines = max(inkLines(wp.x.div(0.9)), inkLines(wp.z.div(0.9).add(fract(floor(wp.x.div(0.9)).mul(0.5))))).mul(plaza)

  const dashX = step(dx, 0.12).mul(step(7.0, dz)).mul(step(0.5, fract(wp.z.div(6.0))))
  const dashZ = step(dz, 0.12).mul(step(7.0, dx)).mul(step(0.5, fract(wp.x.div(6.0))))
  const crossZ = step(dx, 6.6).mul(step(9.3, dz)).mul(step(dz, 12.3)).mul(step(0.5, fract(wp.x.div(1.1))))
  const crossX = step(dz, 6.6).mul(step(9.3, dx)).mul(step(dx, 12.3)).mul(step(0.5, fract(wp.z.div(1.1))))
  const stopZ = step(dx, 6.6).mul(step(12.7, dz)).mul(step(dz, 13.1))
  const stopX = step(dz, 6.6).mul(step(12.7, dx)).mul(step(dx, 13.1))
  const paint = max(max(dashX, dashZ), max(max(crossZ, crossX), max(stopZ, stopX))).mul(road.add(step(dx, 6.6).max(step(dz, 6.6))).min(1.0)).mul(inCity)

  let col = mix(base, lin([0.7, 0.64, 0.66]), kerb)
  col = mix(col, vec3(0.8, 0.76, 0.7), paint.mul(0.85))
  // manhole covers down the lanes: an inked rim and a cross-hatched lid, every 26 m, not every lane
  const manhole = (d, along, street) => {
    const mz = mod(along, 26.0).sub(13.0)
    const r = length(vec2(d.sub(3.3), mz))
    const on = step(0.5, fract(sin(floor(along.div(26.0)).mul(12.9898).add(street.mul(78.233))).mul(43758.5)))
    const lid = step(r, 0.46).mul(on)
    const rim = smoothstep(0.36, 0.4, r).mul(step(r, 0.46)).mul(on)
    const hatch = max(inkLines(along.mul(5.0)), inkLines(d.mul(5.0))).mul(step(r, 0.36)).mul(on)
    return { lid, ink: max(rim, hatch.mul(0.6)) }
  }
  const mhZ = manhole(dx, wp.z, floor(wp.x.div(44))), mhX = manhole(dz, wp.x, floor(wp.z.div(44)).add(0.5))
  const inLaneZ = step(dx, 7.0).mul(step(13.5, dz)).mul(inCity), inLaneX = step(dz, 7.0).mul(step(13.5, dx)).mul(inCity)
  const lid = max(mhZ.lid.mul(inLaneZ), mhX.lid.mul(inLaneX))
  const mhInk = max(mhZ.ink.mul(inLaneZ), mhX.ink.mul(inLaneX))
  // storm drains in the gutter just before each crossing
  const drainZ = step(6.4, dx).mul(step(dx, 6.95)).mul(step(abs(dz.sub(14.5)), 0.5))
  const drainX = step(6.4, dz).mul(step(dz, 6.95)).mul(step(abs(dx.sub(14.5)), 0.5))
  const drain = max(drainZ, drainX).mul(inCity)
  const slots = max(inkLines(wp.z.mul(7.0)).mul(drainZ), inkLines(wp.x.mul(7.0)).mul(drainX))
  // oil stains where cars wait at the lights
  const stainN = sin(wp.x.mul(1.7).add(sin(wp.z.mul(0.9)).mul(2.0))).mul(sin(wp.z.mul(1.3).add(sin(wp.x.mul(0.7)).mul(2.0))))
  const stain = smoothstep(0.55, 0.75, stainN).mul(road).mul(smoothstep(30.0, 14.0, min(dx, dz).add(max(dx, dz)).sub(7.0)).mul(0.35))
  // repaired patches of asphalt: inset squares a shade apart, outlined in ink
  const pcell = floor(wp.xz.div(vec2(7.0, 4.6)))
  const pr = h21(pcell.add(vec2(3.1, 7.7)))
  const pl = fract(wp.xz.div(vec2(7.0, 4.6)))
  const ppw = fwidth(pl.x).max(fwidth(pl.y)).max(1e-4)
  const prect = aaIn(pl.x, 0.12, 0.82, ppw).mul(aaIn(pl.y, 0.2, 0.78, ppw)).mul(step(0.82, pr)).mul(road)
  const prectIn = aaIn(pl.x, 0.13, 0.81, ppw).mul(aaIn(pl.y, 0.215, 0.765, ppw)).mul(step(0.82, pr)).mul(road)
  const patchTone = select(fract(pr.mul(13.0)).lessThan(0.5), float(0.78), float(1.2))
  // bike lanes along about a third of the streets: green, with a white line on the traffic side
  const kx = floor(wp.x.sub(22.0).div(44.0).add(0.5)), kz = floor(wp.z.sub(22.0).div(44.0).add(0.5))
  const bikeZ = step(h21(vec2(kx, 41.0)), 0.33).mul(step(5.0, dx)).mul(step(dx, 6.6)).mul(step(9.0, dz)).mul(inCity)
  const bikeX = step(h21(vec2(kz, 43.0)), 0.33).mul(step(5.0, dz)).mul(step(dz, 6.6)).mul(step(9.0, dx)).mul(inCity)
  const bike = max(bikeZ, bikeX)
  const bikeLine = max(step(h21(vec2(kx, 41.0)), 0.33).mul(step(abs(dx.sub(5.0)), 0.08)).mul(step(9.0, dz)), step(h21(vec2(kz, 43.0)), 0.33).mul(step(abs(dz.sub(5.0)), 0.08)).mul(step(9.0, dx))).mul(inCity)
  // straight-ahead arrows painted in each lane before the crossings
  const arrow = (d, along) => {
    const lane = abs(d.sub(3.3))
    const shaft = step(lane, 0.11).mul(step(15.4, along)).mul(step(along, 17.8))
    const head = step(14.1, along).mul(step(along, 15.4)).mul(step(lane, along.sub(14.1).mul(0.42)))
    return max(shaft, head)
  }
  const arrows = max(arrow(dx, dz).mul(step(dx, 7.0)), arrow(dz, dx).mul(step(dz, 7.0))).mul(inCity)
  col = mix(col, col.mul(patchTone), prectIn)
  col = mix(col, vec3(0.1, 0.3, 0.16), bike.mul(0.85))
  col = mix(col, vec3(0.8, 0.76, 0.7), max(bikeLine, arrows).mul(0.85))
  col = mix(col, INK, prect.sub(prectIn).max(0.0).mul(0.6))
  col = col.mul(float(1).sub(stain))
  col = mix(col, vec3(0.06, 0.055, 0.075), max(lid, drain.mul(0.8)))
  col = mix(col, INK, max(max(max(slabs.mul(0.5), settLines.mul(0.45)), kerbInk.mul(0.8)), max(mhInk, slots.mul(drain))))
  m.colorNode = col
  m.roughnessNode = float(0.8)
  m.metalnessNode = float(0)

  // Streetlamp pools (same layout as the lamps in architecture.js): painted splashes in the distance.
  const aZ = fract(wp.z.sub(11.0).div(22.0).add(0.5)).sub(0.5)
  const jZ = floor(wp.z.sub(11.0).div(22.0).add(0.5))
  const poolZ = exp(dx.sub(7.5).pow(2).add(aZ.mul(22.0).pow(2)).div(-14.0)).mul(step(dx, 11.0))
  const aX = fract(wp.x.sub(11.0).div(22.0).add(0.5)).sub(0.5)
  const jX = floor(wp.x.sub(11.0).div(22.0).add(0.5))
  const poolX = exp(dz.sub(7.5).pow(2).add(aX.mul(22.0).pow(2)).div(-14.0)).mul(step(dz, 11.0))
  const amber = vec3(1.0, 0.42, 0.12)
  const mag = vec3(1.0, 0.1, 0.45)
  const lcZ = select(mod(jZ, 3.0).lessThan(0.5), mag, amber)
  const lcX = select(mod(jX, 3.0).lessThan(0.5), mag, amber)
  const pools = lcZ.mul(poolZ).add(lcX.mul(poolX)).mul(inCity).mul(max(road, walk))
  // only the nearest few lamps light the street for real; past them the pools are painted
  const farOff = smoothstep(18.0, 45.0, length(wp.sub(cameraPosition)))
  // from up high the avenues run with light: white coming, red going
  const far2 = smoothstep(70.0, 130.0, length(wp.sub(cameraPosition)))
  const stream = (c, along, dist, other, id) => {
    const way = select(c.lessThan(22.0), float(1), float(-1))
    const s = along.add(time.mul(way).mul(13.0)).div(11.0).add(way.mul(0.31)).add(id.mul(0.37))
    const f = fract(s)
    const on = step(0.52, h21(vec2(floor(s), id.mul(3.0).add(way))))
    const body = step(abs(dist.sub(3.3)), 0.75).mul(step(0.2, f)).mul(step(f, 0.42)).mul(on).mul(step(other, 1e3))
    return select(way.greaterThan(0.0), vec3(1.0, 0.8, 0.5).mul(2.6), vec3(1.0, 0.05, 0.08).mul(3.0)).mul(body)
  }
  const flow = stream(cx, wp.z, dx, dz, kx).mul(step(dx, 7.0)).add(stream(cz, wp.x, dz, dx, kz).mul(step(dz, 7.0)).mul(step(7.0, dx))).mul(inCity).mul(far2)
  m.emissiveNode = pools.mul(base.add(0.05)).mul(1.6).mul(farOff).add(flow)
  m.envMapIntensity = 0.1
  return m
}

// Perch posts (glowing cap) and gargoyle plinths share the stone.
export function postMaterial(tex, glowing) {
  const m = new THREE.MeshStandardNodeMaterial()
  const wp = positionLocal
  const n = normalGeometry
  const side = step(abs(n.y), 0.5)
  const tuv = mix(wp.xz, vec2(mix(wp.x, wp.z, step(0.5, abs(n.x))), wp.y), side).div(1.5)
  m.colorNode = texture(tex.castle.diff, tuv).rgb.mul(vec3(0.55, 0.45, 0.6))
  m.roughnessNode = texture(tex.castle.rough, tuv).r
  m.normalNode = normalMap(texture(tex.castle.nor, tuv))
  if (glowing) {
    const bmax = flatAttribute('bmax', 'vec3')
    m.emissiveNode = vec3(1.0, 0.15, 0.55).mul(smoothstep(0.35, 0.0, bmax.y.sub(wp.y))).mul(4.0)
  }
  return m
}

// A park lot: a lawn in ink, with gravel paths crossing it and a ring path round the edge.
export function parkMaterial() {
  const m = new THREE.MeshStandardNodeMaterial()
  const wp = positionLocal
  const bmin = flatAttribute('bmin', 'vec3')
  const bmax = flatAttribute('bmax', 'vec3')
  const c = bmin.add(bmax).mul(0.5)
  const half = bmax.x.sub(bmin.x).mul(0.5)
  const lx = abs(wp.x.sub(c.x)), lz = abs(wp.z.sub(c.z))
  const top = step(0.5, normalGeometry.y)
  // paths: a cross through the middle and a ring inside the edge
  const ring = step(half.sub(2.6), max(lx, lz)).mul(step(max(lx, lz), half.sub(1.2)))
  const cross = max(step(lx, 1.1), step(lz, 1.1))
  const path = max(ring, cross).mul(top)
  // the lawn: two greens in broad patches, with short inked grass strokes
  const seed = h21(floor(c.xz.div(44.0)))
  const g1 = select(seed.lessThan(0.5), vec3(0.16, 0.36, 0.14), vec3(0.2, 0.4, 0.22))
  const patch = sin(wp.x.mul(0.31).add(seed.mul(9.0))).mul(sin(wp.z.mul(0.27))).mul(0.5).add(0.5)
  const lawn = mix(g1, g1.mul(vec3(1.15, 1.1, 0.8)), smoothstep(0.3, 0.7, patch))
  const strokeCell = floor(wp.xz.mul(vec2(2.2, 1.1)))
  const sf = fract(wp.xz.mul(vec2(2.2, 1.1)))
  const stroke = step(0.55, h21(strokeCell)).mul(step(abs(sf.x.sub(0.5)), 0.06)).mul(step(0.25, sf.y)).mul(step(sf.y, 0.75))
  const fade = float(1).sub(smoothstep(0.08, 0.25, fwidth(wp.x.mul(2.2))))
  const gravel = vec3(0.6, 0.52, 0.42)
  const pathEdge = max(step(abs(max(lx, lz).sub(half.sub(2.6))), 0.06), step(abs(max(lx, lz).sub(half.sub(1.2))), 0.06)).mul(top)
  let col = mix(lawn, gravel, path)
  col = mix(col, INK, max(stroke.mul(fade).mul(0.45).mul(float(1).sub(path)).mul(top), pathEdge.mul(0.7)))
  // the kerb round the park: stone
  col = mix(vec3(0.42, 0.4, 0.42), col, top)
  m.colorNode = col
  m.roughnessNode = float(0.9)
  m.metalnessNode = float(0)
  return m
}
