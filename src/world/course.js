import * as THREE from 'three/webgpu'
import { facadeOf } from './facade.js'
import { BLOCK as _B, N, SKY, HALF, ISLAND, FAR, WATER } from './extent.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Grid } from './collide.js'
import { STYLE, surfaceOf } from './style.js'
import { buildingMaterial, streetMaterial, postMaterial, parkMaterial } from '../render/city-materials.js'
import { makeWater } from '../render/water.js'
import { buildStructures } from '../render/structures.js'
import { flushStatic, flushFar } from '../render/merge.js'
import { still } from '../render/still.js'
import { makeSky, makeFog } from '../render/sky.js'
import { buildSigns, buildFascias } from '../render/signs.js'
import { buildProps } from '../render/props.js'
import { buildTraffic } from '../render/traffic.js'
import { makeRain } from '../render/rain.js'
import { bakeShade } from '../render/shade.js'
import { makeBeams } from '../render/beams.js'
import { buildArchitecture } from '../render/architecture.js'
import { makeLightPool } from '../render/lightpool.js'
import { placeStreetModels } from '../render/models.js'
import { buildFacades } from '../render/facades.js'
import { buildStreetLife } from '../render/streetlife.js'
import { phone } from '../core/device.js'
import { buildCathedral } from './landmarks.js'
import { buildNeonPools } from '../render/neonpools.js'

// Seeded random so the city is the same every load.
export function mulberry32(seed) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const BLOCK = 44 // block pitch: towers plus a street
const BRIDGE_Z = 110 // a street line the bridge runs along

// Surface colours (sRGB albedo); the shader lights them.
// Near-neutral, each channel nudged per building, so neighbours never share quite the same colour
// (the palettes in city-materials.js carry the real hue; these used to push everything violet).
const jitter = (c, R) => c.map((v) => v * (0.8 + R() * 0.4))
const TINTS = {
  glass: (R) => jitter([0.15, 0.15, 0.19], R),
  stone: (R) => jitter([0.3, 0.28, 0.28], R),
  concrete: (R) => jitter([0.28, 0.27, 0.27], R),
}

// Hollow Spire, first pass: the Spire in the middle, a grid of towers that get lower toward
// the edge, gothic stone towers among glass ones, pillars at crossings, perch posts and a bridge.
export function buildCourse(scene, surfaces, models, hero) {
  const R = mulberry32(1337)
  const boxes = []

  const add = (x0, y0, z0, x1, y1, z1, kind, style, tint) => {
    const b = { min: [x0, y0, z0], max: [x1, y1, z1], kind, style, tint, seed: R() }
    boxes.push(b)
    return b
  }
  const centered = (cx, cz, w, d, y0, h, kind, style, tint) =>
    add(cx - w / 2, y0, cz - d / 2, cx + w / 2, y0 + h, cz + d / 2, kind, style, tint)
  const overlapsAny = (x0, y0, z0, x1, y1, z1) =>
    boxes.some(
      (b) =>
        x1 > b.min[0] && x0 < b.max[0] && y1 > b.min[1] && y0 < b.max[1] && z1 > b.min[2] && z0 < b.max[2],
    )
  // A perch post. On stone buildings it becomes a gargoyle on a plinth, facing out from the building.
  const post = (x, y, z, host) => {
    const s = 0.45
    if (overlapsAny(x - s, y + 0.01, z - s, x + s, y + 2.4, z + s)) return null
    const gargoyle = host && host.style === STYLE.stone
    const p = centered(x, z, s * 2, s * 2, y, 2.4, 'post', gargoyle ? STYLE.plinth : STYLE.post, [0.3, 0.25, 0.35])
    if (gargoyle) {
      p.gargoyle = true
      const dx = x - (host.min[0] + host.max[0]) / 2
      const dz = z - (host.min[2] + host.max[2]) / 2
      p.faceYaw = dx === 0 && dz === 0 ? Math.floor(R() * 4) * (Math.PI / 2) : Math.atan2(-dx, -dz)
    }
    return p
  }

  // Ground runs far past the city so the fog, not an edge, ends the world.
  // The island the city stands on, and the far shores across the river on every side.
  add(-ISLAND, WATER - 3, -ISLAND, ISLAND, 0, ISLAND, 'ground', STYLE.ground, [0.08, 0.05, 0.1])
  add(-2500, WATER - 3, -2500, 2500, 0, -FAR, 'ground', STYLE.ground, [0.08, 0.05, 0.1])
  add(-2500, WATER - 3, FAR, 2500, 0, 2500, 'ground', STYLE.ground, [0.08, 0.05, 0.1])
  add(-2500, WATER - 3, -FAR, -FAR, 0, FAR, 'ground', STYLE.ground, [0.08, 0.05, 0.1])
  add(FAR, WATER - 3, -FAR, 2500, 0, FAR, 'ground', STYLE.ground, [0.08, 0.05, 0.1])
  // Suspension bridges from the island to the far shores, one off each side, each carrying a street.
  // axis: the direction the bridge runs; line: the street it continues; dir: which way it leaves.
  const BRIDGES = [
    { axis: 'x', line: -66, dir: 1 },
    { axis: 'x', line: 154, dir: -1 },
    { axis: 'z', line: 110, dir: -1 },
    { axis: 'z', line: -154, dir: 1 },
  ]
  const QUAY = [0.34, 0.32, 0.34]
  // a quay wall from a0 to a1 along one axis, broken where a bridge meets it
  const quayRun = (alongZ, a0, a1, f0, f1, gaps) => {
    const seg = (p, q) => (alongZ ? add(f0, WATER - 3, p, f1, 0.4, q, 'quay', STYLE.concrete, QUAY) : add(p, WATER - 3, f0, q, 0.4, f1, 'quay', STYLE.concrete, QUAY))
    let cur = a0
    for (const g of [...gaps].sort((p, q) => p - q)) {
      if (g - 9 > cur) seg(cur, g - 9)
      cur = Math.max(cur, g + 9)
    }
    if (cur < a1) seg(cur, a1)
  }
  const gapsOn = (axis, dir) => BRIDGES.filter((br) => br.axis === axis && br.dir === dir).map((br) => br.line)
  const L = ISLAND + 1.2
  quayRun(false, -L, L, -ISLAND - 1.2, -ISLAND, gapsOn('z', -1))
  quayRun(false, -L, L, ISLAND, ISLAND + 1.2, gapsOn('z', 1))
  quayRun(true, -ISLAND, ISLAND, -ISLAND - 1.2, -ISLAND, gapsOn('x', -1))
  quayRun(true, -ISLAND, ISLAND, ISLAND, ISLAND + 1.2, gapsOn('x', 1))
  quayRun(false, -FAR, FAR, -FAR, -FAR + 1.2, gapsOn('z', -1))
  quayRun(false, -FAR, FAR, FAR - 1.2, FAR, gapsOn('z', 1))
  quayRun(true, -FAR + 1.2, FAR - 1.2, -FAR, -FAR + 1.2, gapsOn('x', -1))
  quayRun(true, -FAR + 1.2, FAR - 1.2, FAR - 1.2, FAR, gapsOn('x', 1))
  const bridges = []
  const BR = [0.3, 0.27, 0.3]
  for (const br of BRIDGES) {
    // s runs outward along the bridge, c across it
    const box = (s0, s1, c0, c1, y0, y1) => {
      const p0 = s0 * br.dir, p1 = s1 * br.dir
      const lo = Math.min(p0, p1), hi = Math.max(p0, p1)
      return br.axis === 'x' ? add(lo, y0, br.line + c0, hi, y1, br.line + c1, 'bridge', STYLE.concrete, BR) : add(br.line + c0, y0, lo, br.line + c1, y1, hi, 'bridge', STYLE.concrete, BR)
    }
    const s0 = ISLAND - 2, s1 = FAR + 2
    box(s0, s1, -8, 8, -1.4, 0) // the deck, flush with the streets
    box(s0, s1, -8.2, -7.6, 0, 1.1) // parapets
    box(s0, s1, 7.6, 8.2, 0, 1.1)
    for (let p = s0 + 40; p < s1 - 20; p += 45) box(p - 1.5, p + 1.5, -6, 6, WATER - 3, -1.4) // piers in the river
    const t1 = s0 + (s1 - s0) * 0.28, t2 = s0 + (s1 - s0) * 0.72
    for (const t of [t1, t2]) {
      for (const c of [-10.5, 10.5]) box(t - 1.4, t + 1.4, c - 1.4, c + 1.4, WATER - 3, 62) // tower legs
      box(t - 1.1, t + 1.1, -11.9, 11.9, 38, 40.5) // cross beams
      box(t - 1.1, t + 1.1, -11.9, 11.9, 58.5, 61.5)
    }
    bridges.push({ ...br, s0, s1, t1, t2, top: 62 })
  }

  // The Spire: stepped gothic stone, crowned with a needle (see props). Crown at the back keeps the start view clear.
  const spireBase = centered(0, 0, 20, 20, 0, 215, 'tower', STYLE.stone, [0.32, 0.26, 0.36])
  centered(0, 0, 12, 12, 215, 12, 'tower', STYLE.stone, [0.34, 0.27, 0.38])
  centered(0, -4, 4, 4, 227, 9, 'spire', STYLE.stone, [0.36, 0.28, 0.4])
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) post(sx * 9.3, 215, sz * 9.3, spireBase)

  // City blocks. Each lot picks a kind of building, weighted by how central it is: setback towers,
  // art-deco towers with stepped crowns, podiums with a slim tower, twin towers with a skybridge
  // toward the middle; rows of narrow houses and low warehouses toward the edges.
  const LOT = 26 // buildable width between the pavements
  const parks = []
  const sites = []
  const styleFor = (h, roll) =>
    h > 60 ? (roll < 0.6 ? 'glass' : roll < 0.85 ? 'stone' : 'concrete') : roll < 0.25 ? 'glass' : roll < 0.55 ? 'stone' : 'concrete'
  const building = (x0, z0, x1, z1, y0, h, styleName, opts = {}) => {
    const style = STYLE[styleName]
    const tint = (opts.tint ?? TINTS[styleName](R)).map((v) => v * (0.85 + R() * 0.3))
    const kind = opts.kind ?? (styleName === 'stone' && R() < 0.5 ? 'gothic' : 'tower')
    const b = add(x0, y0, z0, x1, y0 + h, z1, kind, style, tint)
    if (opts.under) b.surfSeed = opts.under.surfSeed ?? opts.under.seed
    return b
  }
  const perchOn = (b, p = 0.6) => {
    if (R() > p) return
    const sx = R() < 0.5 ? -1 : 1, sz = R() < 0.5 ? -1 : 1
    post(sx > 0 ? b.max[0] - 0.6 : b.min[0] + 0.6, b.max[1], sz > 0 ? b.max[2] - 0.6 : b.min[2] + 0.6, b)
  }
  const centredBox = (cx, cz, w, d, y0, h, styleName, opts) => building(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2, y0, h, styleName, opts)

  for (let i = -N; i <= N; i++) {
    for (let j = -N; j <= N; j++) {
      if (i === 0 && j === 0) continue
      if (R() < 0.06) continue // the odd open plaza
      const cx = i * BLOCK + (R() - 0.5) * 3
      const cz = j * BLOCK + (R() - 0.5) * 3
      const dist = Math.hypot(cx, cz)
      const edge = Math.min(dist / 430, 1)
      // tall in the middle (up to ~190 m), falling away toward the edges of the city
      const hmax = THREE.MathUtils.lerp(190, 40, edge)
      const w = 16 + R() * (LOT - 16)
      const d = 16 + R() * (LOT - 16)
      const h = 18 + (hmax - 18) * (0.35 + 0.65 * R())
      const roll = R()
      const t = R()
      // a few lots are parks, a few are building sites with a crane
      const lotRoll = R()
      if (lotRoll < 0.04 + 0.05 * edge) {
        const half = (LOT - 1) / 2
        add(cx - half, 0, cz - half, cx + half, 0.3, cz + half, 'park', STYLE.concrete, [0.2, 0.4, 0.2])
        parks.push({ cx, cz, size: LOT - 1 })
        continue
      }
      if (lotRoll < 0.04 + 0.05 * edge + 0.035) {
        // an unfinished frame: columns rising past the last poured floor
        const S = 15 + R() * 7, floors = 5 + Math.floor(R() * 10), fh = 3.6
        const poured = floors - 2
        for (const ox of [-1, 0, 1]) for (const oz of [-1, 0, 1]) {
          const x = cx + (ox * (S - 0.8)) / 2, z = cz + (oz * (S - 0.8)) / 2
          add(x - 0.4, 0, z - 0.4, x + 0.4, floors * fh, z + 0.4, 'frame', STYLE.concrete, [0.42, 0.4, 0.4])
        }
        for (let k = 1; k <= poured; k++) add(cx - S / 2, k * fh - 0.3, cz - S / 2, cx + S / 2, k * fh, cz + S / 2, 'frame', STYLE.concrete, [0.42, 0.4, 0.4])
        sites.push({ cx, cz, S, top: floors * fh, crane: [cx + (LOT / 2 - 3.5) * (R() < 0.5 ? -1 : 1), cz + (LOT / 2 - 3.5) * (R() < 0.5 ? -1 : 1)] })
        continue
      }
      // the weights for this lot
      const pRows = 0.08 + 0.32 * edge, pWare = 0.03 + 0.09 * edge, pTwin = 0.1, pPodium = 0.04 + 0.12 * (1 - edge), pDeco = 0.04 + 0.1 * (1 - edge)
      if (t < pRows) {
        // a row of narrow houses along one street front, each its own colour, height and style
        const alongX = R() < 0.5
        const len = LOT - 1
        const n = 3 + Math.floor(R() * 3)
        const depth = 12 + R() * 10
        let a = -len / 2
        for (let k = 0; k < n; k++) {
          const wk = k === n - 1 ? len / 2 - a : (len / n) * (0.75 + R() * 0.5)
          const hk = 11 + R() * (Math.min(hmax, 40) - 11)
          const st = R() < 0.6 ? 'concrete' : R() < 0.6 ? 'stone' : 'concrete'
          const side = R() < 0.5 ? -1 : 1
          const [x0, z0, x1, z1] = alongX
            ? [cx + a, side < 0 ? cz - LOT / 2 : cz + LOT / 2 - depth, cx + a + wk, side < 0 ? cz - LOT / 2 + depth : cz + LOT / 2]
            : [side < 0 ? cx - LOT / 2 : cx + LOT / 2 - depth, cz + a, side < 0 ? cx - LOT / 2 + depth : cx + LOT / 2, cz + a + wk]
          const b = building(x0, z0, x1, z1, 0, hk, st, { kind: 'tower' })
          perchOn(b, 0.3)
          a += wk
        }
      } else if (t < pRows + pWare) {
        // a low warehouse filling the lot
        const b = centredBox(cx, cz, LOT - 1, LOT - 1, 0, 9 + R() * 6, 'concrete', { kind: 'tower' })
        perchOn(b, 0.5)
      } else if (t < pRows + pWare + pTwin && w > 18) {
        // twin towers with a skybridge; the gap between them is wide enough to swing through
        const alongX = R() < 0.5
        const gap = 4
        const half = (w - gap) / 2
        const st = styleFor(h, roll)
        const h2 = h * (0.7 + R() * 0.25)
        const A = alongX ? centredBox(cx - (half + gap) / 2, cz, half, d, 0, h, st) : centredBox(cx, cz - (half + gap) / 2, w, half, 0, h, st)
        const B = alongX ? centredBox(cx + (half + gap) / 2, cz, half, d, 0, h2, st, { under: A }) : centredBox(cx, cz + (half + gap) / 2, w, half, 0, h2, st, { under: A })
        const by = Math.min(h, h2) * (0.45 + R() * 0.2)
        if (alongX) centredBox(cx, cz, gap + 0.2, 5, by, 4, st, { kind: 'tower', under: A })
        else centredBox(cx, cz, 5, gap + 0.2, by, 4, st, { kind: 'tower', under: A })
        perchOn(A)
        perchOn(B)
      } else if (t < pRows + pWare + pTwin + pPodium && hmax > 70) {
        // a wide podium, and a slender tower rising from one corner of it
        const ph = 10 + R() * 8
        const pod = centredBox(cx, cz, LOT - 1, LOT - 1, 0, ph, R() < 0.5 ? 'stone' : 'concrete', { kind: 'tower' })
        const tw = 10 + R() * 5, td = 10 + R() * 5
        const ox = (R() < 0.5 ? -1 : 1) * (LOT - 1 - tw) * 0.4
        const oz = (R() < 0.5 ? -1 : 1) * (LOT - 1 - td) * 0.4
        const tower = centredBox(cx + ox, cz + oz, tw, td, ph, Math.max(40, h * (0.8 + R() * 0.3)) - ph, 'glass', { kind: 'tower' })
        perchOn(tower, 0.8)
        perchOn(pod, 0.5)
      } else if (t < pRows + pWare + pTwin + pPodium + pDeco && hmax > 70) {
        // art deco: a tall shaft, then a crown stepping in three times, a mast with a perch on top
        const st = R() < 0.5 ? 'stone' : 'concrete'
        const shaft = centredBox(cx, cz, w, d, 0, Math.max(55, h), st, { kind: 'tower' })
        let y = shaft.max[1], cw = w, cd2 = d, under = shaft
        for (let k = 0; k < 3; k++) {
          cw *= 0.76
          cd2 *= 0.76
          const sh = 7 - k * 1.5
          under = centredBox(cx, cz, cw, cd2, y, sh, st, { kind: 'tower', under: shaft })
          y += sh
        }
        const mast = centered(cx, cz, 1.4, 1.4, y, 10 + R() * 8, 'pillar', STYLE.stone, [0.3, 0.24, 0.34])
        post(cx, mast.max[1], cz, mast)
      } else {
        // a tower, and on tall ones setbacks: two to four tiers stepping in like a wedding cake
        const st = styleFor(h, roll)
        const main = centredBox(cx, cz, w, d, 0, h, st)
        if (h > 50 && R() < 0.6) {
          let y = h, tw = w, td = d, top = main
          const tiers = 1 + Math.floor(R() * 3)
          for (let k = 0; k < tiers; k++) {
            tw *= 0.68 + R() * 0.14
            td *= 0.68 + R() * 0.14
            const th = 8 + R() * Math.min(40, hmax * 0.25)
            const ox = (R() - 0.5) * (w - tw) * 0.5
            const oz = (R() - 0.5) * (d - td) * 0.5
            top = centredBox(cx + ox, cz + oz, tw, td, y, th, st, { kind: main.kind, under: main })
            y += th
            perchOn(top, 0.35)
          }
        } else if (R() < 0.45) {
          const w2 = w * (0.45 + R() * 0.3)
          const d2 = d * (0.45 + R() * 0.3)
          const h2 = 10 + R() * 48
          const ox = (R() - 0.5) * (w - w2) * 0.8
          const oz = (R() - 0.5) * (d - d2) * 0.8
          const upper = centredBox(cx + ox, cz + oz, w2, d2, h, h2, st, { kind: main.kind, under: main })
          perchOn(upper, 0.3)
        }
        perchOn(main)
      }
    }
  }

  // (The stone pillars that once stood in every crossing are gone: intersections stay open for
  // traffic, crossings and swinging straight down the street.)

  // (The elevated deck that once crossed the city at swing height is gone: the suspension bridges over
  // the river carry the streets out instead, and the swinging lanes stay open.)

  // Hand-authored landmark: the cathedral, on the block in front of the Spire.
  const cathedral = buildCathedral(boxes, centered, surfaces, 44, 88)
  for (const b of Object.values(cathedral.parts)) b.landmark = true

  const targets = buildTargets(boxes)

  // The skyline beyond the playable city: cheaper blocks out to ~900 m so the city reaches the
  // horizon in every direction. Drawn with the same materials, but no collision or grapple points.
  const FR = mulberry32(777)
  const skyline = []
  const SURF_BY_STYLE = [STYLE.glass, STYLE.stone, STYLE.concrete]
  for (let i = -SKY; i <= SKY; i++) {
    for (let j = -SKY; j <= SKY; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) <= N) continue
      if (FR() < 0.12) continue
      const cx = i * BLOCK + (FR() - 0.5) * 4
      const cz = j * BLOCK + (FR() - 0.5) * 4
      // the river: nothing between the island and the far shores
      if (Math.max(Math.abs(cx), Math.abs(cz)) < FAR + 18) continue
      const ring = Math.hypot(cx, cz)
      const w = 18 + FR() * 12
      const d = 18 + FR() * 12
      // a few tall towers stand out on the horizon; the rest fall away with distance
      const h = FR() < 0.08 ? 120 + FR() * 120 : 20 + FR() * THREE.MathUtils.lerp(90, 45, Math.min((ring - HALF) / 600, 1))
      const style = SURF_BY_STYLE[Math.floor(FR() * 3)]
      const tint = style === STYLE.glass ? [0.12, 0.11, 0.24] : style === STYLE.stone ? [0.3, 0.24, 0.33] : [0.25, 0.2, 0.31]
      skyline.push({ min: [cx - w / 2, 0, cz - d / 2], max: [cx + w / 2, h, cz + d / 2], kind: 'tower', style, tint, seed: FR() })
    }
  }

  // One mesh per real surface, each with its own physically based material.
  const materials = {
    street: streetMaterial(surfaces),
    post: postMaterial(surfaces, true),
    plinth: postMaterial(surfaces, false),
    park: parkMaterial(),
  }
  for (const key of ['metal', 'church', 'castle', 'brick', 'concrete', 'chipped']) materials[key] = buildingMaterial(key, surfaces[key])
  // One mesh per surface per 132 m tile (3 blocks): the GPU skips tiles off screen and draws the
  // near ones first, so far walls hidden behind near ones cost almost nothing.
  const TILE = phone ? 440 : 132
  const groups = {}
  for (const b of [...boxes, ...skyline]) {
    const big = b.max[0] - b.min[0] > TILE || b.max[2] - b.min[2] > TILE
    const tx = Math.floor((b.min[0] + b.max[0]) / 2 / TILE), tz = Math.floor((b.min[2] + b.max[2]) / 2 / TILE)
    ;(groups[surfaceOf(b) + (big ? ':big' : ':' + tx + ',' + tz)] ??= []).push(b)
  }
  for (const [gk, list] of Object.entries(groups)) {
    const key = gk.split(':')[0]
    const mesh = buildMesh(list, materials[key])
    mesh.castShadow = key !== 'street'
    mesh.receiveShadow = true
    scene.add(still(mesh))
  }

  // Light: a cold moon with shadows and a faint violet sky fill.
  scene.fogNode = makeFog()
  // blue-hour light: cool sky fill from above, a warm afterglow raking low across the city
  // neon night: a purple sky fill, a hot magenta key light as if the whole city glowed that colour
  // noir: very little fill, a faint magenta key; the neon signs and windows do the lighting
  const hemi = new THREE.HemisphereLight(0x7a5ad0, 0x50122e, 0.85)
  const moon = new THREE.DirectionalLight(0xff6aa8, 1.15)
  moon.castShadow = false // the city is drawn in ink, without shadow maps
  moon.shadow.mapSize.set(2048, 2048)
  const sc = moon.shadow.camera
  sc.left = -110
  sc.right = 110
  sc.top = 110
  sc.bottom = -110
  sc.near = 1
  sc.far = 700
  moon.shadow.bias = -0.0004
  moon.shadow.normalBias = 0.6
  const MOON_DIR = new THREE.Vector3(-0.55, 0.38, -0.74).normalize()
  scene.add(hemi, moon, moon.target)

  const t0 = performance.now()
  bakeShade(boxes)
  console.log('moon shadows baked in', Math.round(performance.now() - t0), 'ms')
  const sky = makeSky()
  const signs = buildSigns(boxes, mulberry32(99))
  const props = buildProps(boxes, mulberry32(7), surfaces)
  const traffic = buildTraffic(mulberry32(21))
  const rain = makeRain()
  const beams = makeBeams(boxes)
  const arch = buildArchitecture(boxes, mulberry32(4242), surfaces)
  const neonPools = buildNeonPools(signs.lights)
  scene.add(sky, signs.mesh, props.group, traffic.mesh, beams.group, arch.group, rain.mesh, neonPools.mesh)
  const street = placeStreetModels(scene, models, boxes, arch.lampSpots, mulberry32(555))
  const facades = buildFacades(boxes, mulberry32(808))
  const life = buildStreetLife(boxes, mulberry32(909), hero)
  const fascias = buildFascias(boxes, mulberry32(1212))
  scene.add(facades.group, life.group, fascias.mesh, cathedral.group)
  // the river round the island, and what's built over it and in the city's gaps
  scene.add(makeWater())
  const structures = buildStructures({ bridges, sites, parks, R: mulberry32(31337) })
  scene.add(structures.group)
  // every static prop above, baked into one mesh per area and material
  const merged = flushStatic()
  scene.add(merged, flushFar())
  console.log('merged statics', merged.userData.stats)
  const lights = makeLightPool([...arch.lampLights, ...signs.lights, ...street.lights, ...cathedral.lights])
  let lastTime = 0

  // Rooftop props collide too (added after the meshes and grapple targets are built, so they're invisible boxes).
  for (const c of props.colliders) boxes.push(c)
  for (const b of skyline) boxes.push(b) // solid, but no grapple points out there
  for (const c of street.colliders) boxes.push(c)
  for (const c of cathedral.colliders) boxes.push(c)
  for (const c of structures.colliders) boxes.push(c)
  for (const c of life.colliders) boxes.push(c)
  const grid = new Grid(boxes, 32)
  const _q = []
  const _snap = new THREE.Vector3()
  const guests = { avoid: [], boxes: [] }

  return {
    boxes,
    targets,
    grid,
    spawn: new THREE.Vector3(0, 227, 4.5),
    spawnYaw: Math.PI, // facing +Z, out over the city toward the bridge
    query(minX, minZ, maxX, maxZ) {
      return grid.query(minX, minZ, maxX, maxZ, _q)
    },
    // the moving cars near the camera, as solid boxes (rebuilt every frame)
    carBoxes: () => traffic.boxes,
    // what the city's events put on the streets: the traffic gives way to them (traffic.js)
    guests,
    lights,
    setRain(on) {
      rain.mesh.visible = on
    },
    street,
    facades,
    life,
    update(camPos, time, vel, focus) {
      lights.update(Math.max(0, time - lastTime), camPos)
      street.update(Math.max(0, time - lastTime), camPos)
      life.update(time, camPos)
      lastTime = time
      sky.position.copy(camPos)
      rain.update(camPos, vel)
      beams.update(time)
      traffic.update(time, camPos, guests)
      structures.update(time)
      // The shadow box follows Wraith, snapped to whole texels so shadow edges don't crawl.
      const step = 220 / 2048
      _snap.set(Math.round(focus.x / step) * step, 0, Math.round(focus.z / step) * step)
      moon.target.position.copy(_snap)
      moon.position.copy(_snap).addScaledVector(MOON_DIR, 350)
    },
  }
}

// Grapple points: every ledge, sampled every ~5 m along the roof edge, plus perch post tops.
// aim = where Wraith's chest is pulled to: just outside the edge and a metre above the roof.
function buildTargets(boxes) {
  const targets = []
  const up = new THREE.Vector3(0, 1, 0)
  const covered = (p) =>
    boxes.some(
      (b) =>
        p.x > b.min[0] && p.x < b.max[0] && p.y > b.min[1] && p.y < b.max[1] && p.z > b.min[2] && p.z < b.max[2],
    )

  for (const b of boxes) {
    if (b.kind === 'ground') continue
    const top = b.max[1]
    if (b.kind === 'post') {
      const p = new THREE.Vector3((b.min[0] + b.max[0]) / 2, top, (b.min[2] + b.max[2]) / 2)
      targets.push({ p, n: new THREE.Vector3(), aim: p.clone().addScaledVector(up, 1.3), perch: true, box: b })
      continue
    }
    const [x0, , z0] = b.min
    const [x1, , z1] = b.max
    const edges = [
      [x0, z0, x1, z0, 0, -1],
      [x0, z1, x1, z1, 0, 1],
      [x0, z0, x0, z1, -1, 0],
      [x1, z0, x1, z1, 1, 0],
    ]
    for (const [ax, az, bx, bz, nx, nz] of edges) {
      const len = Math.hypot(bx - ax, bz - az)
      const steps = Math.max(1, Math.round(len / 5))
      for (let k = 0; k <= steps; k++) {
        const t = k / steps
        const p = new THREE.Vector3(ax + (bx - ax) * t, top, az + (bz - az) * t)
        const n = new THREE.Vector3(nx, 0, nz)
        const aim = p.clone().addScaledVector(n, 0.7).addScaledVector(up, 1.0)
        // skip edges buried under another box, or whose hang point is inside something
        if (covered(p.clone().addScaledVector(up, 0.3).addScaledVector(n, -0.3))) continue
        if (covered(aim)) continue
        targets.push({ p, n, aim, perch: false, box: b })
      }
    }
  }
  return targets
}

function buildMesh(boxes, material) {
  const geos = []
  for (const b of boxes) {
    const w = b.max[0] - b.min[0]
    // plinths only draw their stone base; the gargoyle mesh sits above (collision stays full height)
    const h = b.style === STYLE.plinth ? 1.0 : b.max[1] - b.min[1]
    const d = b.max[2] - b.min[2]
    const g = new THREE.BoxGeometry(w, h, d)
    g.translate((b.min[0] + b.max[0]) / 2, b.min[1] + h / 2, (b.min[2] + b.max[2]) / 2)
    const n = g.attributes.position.count
    // UVs that follow the materials' world-space texture projection; Three derives the
    // normal-map tangent frame from these, so the brick bumps light the right way on every face.
    const pos = g.attributes.position
    const nrm = g.attributes.normal
    const uvs = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
      if (Math.abs(nrm.getY(i)) > 0.5) uvs.set([x, z], i * 2)
      else if (Math.abs(nrm.getX(i)) > 0.5) uvs.set([z, y], i * 2)
      else uvs.set([x, y], i * 2)
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    const fill = (size, vals) => {
      const a = new Float32Array(n * size)
      for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) a[i * size + k] = vals[k]
      return new THREE.BufferAttribute(a, size)
    }
    // The tint becomes a gentle colour multiplier over the real texture: same hue, average ~0.95.
    const mean = (b.tint[0] + b.tint[1] + b.tint[2]) / 3
    const hue = b.tint.map((v) => 0.95 * (0.55 + 0.45 * (v / mean)))
    g.setAttribute('tint', fill(3, hue))
    g.setAttribute('bmin', fill(3, b.min))
    g.setAttribute('bmax', fill(3, b.max))
    g.setAttribute('bmeta', fill(2, [b.seed * 97.13, b.style + (b.landmark ? 10 : 0)]))
    // the facade recipe (world/facade.js): window grid and variant, read by the building shader
    const fac = facadeOf(b)
    g.setAttribute('bfac', fill(4, [fac.colW, fac.floorH, fac.mx, fac.my]))
    g.setAttribute('bvar', fill(4, [fac.variant, (fac.rusticated ? 1 : 0) + (fac.crown ? 2 : 0) + (fac.quoins ? 4 : 0), fac.alt, 0]))
    geos.push(g)
  }
  const geo = mergeGeometries(geos)
  geo.computeBoundingSphere()
  const mesh = new THREE.Mesh(geo, material)
  // tiles are culled against the view; the one huge ground box is always drawn
  mesh.frustumCulled = geo.boundingSphere.radius < 400
  for (const g of geos) g.dispose()
  return mesh
}
