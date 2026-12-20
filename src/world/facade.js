import { surfaceOf } from './style.js'

// Every building's facade recipe, decided once from its seed. The building shader draws it
// (city-materials.js reads it through vertex attributes) and the things fixed to the walls (ledges,
// fire escapes, balconies, air-con units) use the same numbers, so windows and ironwork line up.
//
// variant  0 punched windows   1 ribbon windows      2 tall narrow windows
//          3 spandrel grid     4 pilasters           5 two-tone floor bands
const BASE = {
  metal: { colW: 1.25, floorH: 3.4, mx: 0.06, my: 0.16, variants: [0, 0, 1, 3, 3] },
  church: { colW: 2.0, floorH: 3.9, mx: 0.24, my: 0.14, variants: [0, 0, 2, 4] },
  castle: { colW: 2.0, floorH: 3.9, mx: 0.24, my: 0.14, variants: [0, 2, 4] },
  brick: { colW: 1.8, floorH: 3.9, mx: 0.2, my: 0.26, variants: [0, 0, 2, 4, 5] },
  concrete: { colW: 2.0, floorH: 3.9, mx: 0.18, my: 0.26, variants: [0, 1, 1, 4, 5, 5, 3] },
  chipped: { colW: 3.1, floorH: 3.9, mx: 0.16, my: 0.26, variants: [0] },
}
// a small seeded generator of its own (course.js imports this module)
function mulberry32(a) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = (R, list) => list[Math.floor(R() * list.length)]

export function facadeOf(b) {
  if (b._fac) return b._fac
  const key = surfaceOf(b)
  const base = BASE[key] ?? BASE.concrete
  // upper tiers share the seed of the building they stand on, so a tower keeps one facade
  const R = mulberry32(Math.floor((b.surfSeed ?? b.seed) * 1e7) + 17)
  const variant = pick(R, base.variants)
  let floorH = base.floorH * pick(R, key === 'metal' ? [0.95, 1, 1.1] : [0.92, 1, 1, 1.08, 1.18])
  let colW = base.colW * pick(R, [0.75, 0.9, 1, 1, 1.25, 1.6])
  let { mx, my } = base
  if (variant === 1) {
    mx = 0.015
    my = 0.3
    colW *= 0.85
  } else if (variant === 2) {
    mx = 0.3
    my = 0.1
    colW *= 0.8
    floorH *= 1.08
  } else if (variant === 3) {
    mx = 0.04
    my = 0.34
  } else if (variant === 4) mx += 0.07
  else if (variant === 5) my = 0.33
  const masonry = key !== 'metal' && key !== 'chipped'
  const fac = {
    key,
    variant,
    floorH,
    colW,
    mx,
    my,
    rusticated: masonry && R() < 0.5,
    crown: R() < 0.55,
    quoins: (key === 'brick' || key === 'church' || key === 'castle') && R() < 0.55,
    alt: R(),
  }
  b._fac = fac
  return fac
}
