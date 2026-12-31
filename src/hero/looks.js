// What Wraith can wear, and what each piece asks for. A look is only colours, a pattern and the cut of
// the hem, handed to shaders that are already built (wraith.js, cape.js): changing clothes costs nothing.

// the hem: how long each of the cloth's nine columns hangs, in metres
export const CUTS = {
  blades: [1.42, 1.0, 1.3, 0.96, 1.62, 0.96, 1.3, 1.0, 1.42],
  ragged: [1.2, 1.5, 1.08, 1.4, 1.22, 1.58, 1.02, 1.34, 1.12],
  plain: [1.38, 1.42, 1.45, 1.47, 1.48, 1.47, 1.45, 1.42, 1.38],
  tails: [1.62, 1.5, 1.24, 1.02, 0.92, 1.02, 1.24, 1.5, 1.62],
}

// Capes. lit / shade: the outside in light and out of it; the same for the lining. rim: the lining's
// edge. pattern: 0 none, 1 printer's dots toward the hem, 2 a second colour rising from the hem, 3 stars.
export const CAPES = [
  { id: 'red', name: 'BLOOD RED', about: 'The one he started with.', chip: ['#ff2438', '#7a0618'],
    lit: [1.0, 0.03, 0.07], shade: [0.4, 0.005, 0.03], inLit: [0.62, 0.012, 0.07], inShade: [0.16, 0.002, 0.03], rim: [1.0, 0.3, 0.4], cut: 'blades' },
  { id: 'ink', name: 'SPILT INK', about: 'Violet, eaten away into printed dots.', chip: ['#8b4dff', '#1a0b3a'], needs: { pages: 3 },
    lit: [0.3, 0.09, 0.9], shade: [0.09, 0.02, 0.3], inLit: [0.8, 0.02, 0.32], inShade: [0.22, 0.005, 0.1], rim: [1.0, 0.3, 0.8], pattern: 1, second: [0.012, 0.004, 0.035], cut: 'ragged' },
  { id: 'moon', name: 'MOONLIGHT', about: 'Bare paper. Every fold shows.', chip: ['#f3e6cd', '#a48fb4'], needs: { pages: 10 },
    lit: [0.98, 0.86, 0.68], shade: [0.42, 0.32, 0.46], inLit: [0.85, 0.02, 0.08], inShade: [0.28, 0.004, 0.04], rim: [1.0, 0.6, 0.6], cut: 'plain' },
  { id: 'ember', name: 'EMBER', about: 'Still burning along the hem.', chip: ['#ff8a2b', '#2a0b12'], needs: { pages: 20 },
    lit: [0.1, 0.018, 0.035], shade: [0.03, 0.006, 0.02], inLit: [1.0, 0.2, 0.02], inShade: [0.4, 0.05, 0.01], rim: [1.0, 0.6, 0.2], pattern: 2, second: [1.15, 0.15, 0.012], cut: 'ragged' },
  { id: 'night', name: 'NIGHT SKY', about: 'A piece of the sky, cut into two long tails.', chip: ['#3a3aa8', '#f3e6cd'], needs: { pages: 30 },
    lit: [0.07, 0.07, 0.42], shade: [0.025, 0.02, 0.17], inLit: [0.95, 0.05, 0.42], inShade: [0.35, 0.01, 0.16], rim: [1.0, 0.4, 0.8], pattern: 3, second: [1.5, 1.3, 0.95], cut: 'tails' },
  { id: 'tide', name: 'RUNAWAY', about: 'The colour the drones leave behind.', chip: ['#36e0c8', '#07403f'], needs: { drones: 3 },
    lit: [0.03, 0.68, 0.55], shade: [0.008, 0.21, 0.2], inLit: [0.02, 0.12, 0.2], inShade: [0.006, 0.04, 0.08], rim: [0.3, 1.0, 0.9], pattern: 1, second: [0.004, 0.09, 0.11], cut: 'tails' },
  { id: 'gold', name: 'CHAMPION', about: 'For the fastest thing in Hollow Spire.', chip: ['#ffb52e', '#7d3d08'], needs: { golds: 3 },
    lit: [1.05, 0.5, 0.05], shade: [0.46, 0.15, 0.02], inLit: [0.5, 0.01, 0.05], inShade: [0.14, 0.002, 0.02], rim: [1.0, 0.7, 0.3], cut: 'blades' },
]

// Suits. body / light: in the dark and where the light falls. limb, limbLight: gloves, boots and belt.
// line: a thin line down the sides, brightness 0 for none. print: how much of it is hatched in ink.
// accent: visor, emblem, wing edges, the swing line and the trails off his hands.
const RED = [1, 0.0176, 0.0395] // #ff2438
export const SUITS = [
  { id: 'void', name: 'VOID', about: 'Black, and nothing else.', chip: ['#14122a', '#ff2438'],
    body: [0.01, 0.01, 0.022], light: [0.07, 0.09, 0.22], accent: RED },
  { id: 'wine', name: 'OLD WINE', about: 'Dark red, black gloves, a line of brass.', chip: ['#7d1230', '#ffb14a'], needs: { pages: 6 },
    body: [0.045, 0.003, 0.014], light: [0.34, 0.018, 0.06], limb: [0.008, 0.006, 0.014], limbLight: [0.07, 0.06, 0.13], line: [0.62, 0.27, 0.05], accent: [0.6, 0.25, 0.05] },
  { id: 'sketch', name: 'UNFINISHED', about: 'Somebody stopped drawing him halfway.', chip: ['#efe4d2', '#0b0710'], needs: { pages: 15 },
    body: [0.36, 0.3, 0.32], light: [0.86, 0.77, 0.63], limb: [0.012, 0.01, 0.02], limbLight: [0.09, 0.08, 0.15], print: 1, accent: RED },
  { id: 'coal', name: 'LIVE COAL', about: 'Cold outside, not inside.', chip: ['#1b1012', '#ff7a1f'], needs: { pages: 25 },
    body: [0.012, 0.007, 0.01], light: [0.11, 0.06, 0.08], line: [1.25, 0.2, 0.012], accent: [1.0, 0.19, 0.012] },
  { id: 'patrol', name: 'DEEP WATER', about: 'Taken from the ones that got caught.', chip: ['#0c5a60', '#36e0c8'], needs: { cars: 3 },
    body: [0.004, 0.03, 0.04], light: [0.02, 0.22, 0.25], limb: [0.006, 0.008, 0.018], limbLight: [0.05, 0.08, 0.15], line: [0.03, 0.55, 0.44], accent: [0.02, 0.5, 0.39] },
  { id: 'misprint', name: 'MISPRINT', about: 'Every colour in the wrong place. All forty pages.', chip: ['#ff2e9a', '#35c8ff'], needs: { pages: 40 },
    body: [0.62, 0.012, 0.24], light: [0.5, 0.05, 0.2], limb: [0.004, 0.06, 0.16], limbLight: [0.03, 0.5, 0.9], line: [0.85, 0.62, 0.04], print: 1, accent: [0.03, 0.42, 0.7] },
]

const WHAT = {
  pages: (n) => (n === 1 ? 'FIND 1 MORE PAGE' : `FIND ${n} MORE PAGES`),
  cars: (n) => (n === 1 ? 'STOP 1 MORE GETAWAY CAR' : `STOP ${n} MORE GETAWAY CARS`),
  drones: (n) => (n === 1 ? 'CATCH 1 MORE DRONE' : `CATCH ${n} MORE DRONES`),
  golds: (n) => (n === 3 ? 'WIN GOLD IN ALL 3 RACES' : n === 1 ? 'WIN GOLD IN 1 MORE RACE' : `WIN GOLD IN ${n} MORE RACES`),
}
const KEY = 'wraith.wardrobe'
const ALL = [...CAPES.map((o) => ['cape', o]), ...SUITS.map((o) => ['suit', o])]

export class Wardrobe {
  // stats: () => { pages, cars, drones, golds }. put(cape, suit): dress him.
  constructor(stats, put) {
    this.stats = stats
    this.put = put
    let old = {}
    try {
      old = JSON.parse(localStorage.getItem(KEY)) ?? {}
    } catch {
      // nothing saved, or storage is blocked
    }
    this.worn = { cape: old.cape ?? 'red', suit: old.suit ?? 'void' }
    this.seen = new Set(old.seen ?? ['red', 'void'])
    for (const kind of ['cape', 'suit']) if (!this.has(this.find(kind, this.worn[kind]))) this.worn[kind] = this.list(kind)[0].id
    this.known = new Set(this.open())
    this.show()
  }

  list(kind) {
    return kind === 'cape' ? CAPES : SUITS
  }
  find(kind, id) {
    return this.list(kind).find((o) => o.id === id)
  }

  // what is still missing: null when it is his
  missing(o) {
    if (!o?.needs) return o ? null : 'GONE'
    const [what, n] = Object.entries(o.needs)[0], have = this.stats()[what] ?? 0
    return have >= n ? null : WHAT[what](n - have)
  }
  has(o) {
    return this.missing(o) === null
  }
  open() {
    return ALL.filter(([, o]) => this.has(o)).map(([, o]) => o.id)
  }

  // unlocked since the last time anyone asked: [[kind, piece]]
  news() {
    const fresh = ALL.filter(([, o]) => this.has(o) && !this.known.has(o.id))
    for (const [, o] of fresh) this.known.add(o.id)
    return fresh
  }
  // unlocked but never looked at
  get unseen() {
    return this.open().filter((id) => !this.seen.has(id)).length
  }
  look(id) {
    if (this.seen.has(id) || !this.open().includes(id)) return
    this.seen.add(id)
    this.save()
  }

  // pages until the next piece, or 0
  nextAt() {
    const have = this.stats().pages
    const left = ALL.map(([, o]) => o.needs?.pages).filter((n) => n > have)
    return left.length ? Math.min(...left) - have : 0
  }

  wear(kind, id) {
    if (!this.has(this.find(kind, id))) return false
    this.worn[kind] = id
    this.save()
    this.show()
    return true
  }
  // tried on in the menu, or (with nothing given) back to what he wears
  show(kind, id) {
    const on = { ...this.worn, ...(kind ? { [kind]: id } : {}) }
    this.put(this.find('cape', on.cape), this.find('suit', on.suit))
  }
  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...this.worn, seen: [...this.seen] }))
    } catch {
      // storage full or blocked: it just isn't remembered
    }
  }
}
