import { BLOCK } from '../world/extent.js'

// A made-up drive through the street grid: straight runs, a turn left or right, more straight. It
// grows as it is asked for, and never leaves the inner streets, which are clear from kerb to roof
// (checked: nothing stands on their middle, and nothing hangs over it).

const LOW = -8, HIGH = 7 // the streets run on lines 44k + 22; these are the k it may use
export const line = (k) => k * BLOCK + BLOCK / 2
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]] // turning right is one further along
const room = (k, l, d) => {
  const [x, z] = DIRS[d]
  return x > 0 ? HIGH - k : x < 0 ? k - LOW : z > 0 ? HIGH - l : l - LOW
}

export class StreetPath {
  // from the crossing k, l; toward: the way it should leave, as x and z
  constructor(k, l, toward, random, { radius = 12, run = [2, 4] } = {}) {
    this.random = random
    this.radius = radius
    this.run = run
    this.k = k
    this.l = l
    let best = -Infinity
    DIRS.forEach(([x, z], d) => {
      const fit = x * toward.x + z * toward.z - (room(k, l, d) < 2 ? 1e6 : 0)
      if (fit > best) {
        best = fit
        this.d = d
      }
    })
    this.x = line(k)
    this.z = line(l)
    this.parts = []
    this.length = 0
    this.last = 0
  }

  // one straight run and the corner after it
  grow() {
    const { random, radius: r } = this, [dx, dz] = DIRS[this.d]
    const n = Math.min(room(this.k, this.l, this.d), this.run[0] + Math.floor(random() * (this.run[1] - this.run[0] + 1)))
    this.k += dx * n
    this.l += dz * n
    const ex = line(this.k), ez = line(this.l)
    const len = Math.abs(ex - this.x) + Math.abs(ez - this.z) - r
    this.parts.push({ s: this.length, len, x: this.x, z: this.z, dx, dz, turn: 0 })
    this.length += len
    // the side with room to go on; either, if both have it
    const right = room(this.k, this.l, (this.d + 1) % 4), left = room(this.k, this.l, (this.d + 3) % 4)
    const turn = right < 2 ? -1 : left < 2 ? 1 : random() < 0.5 ? 1 : -1
    this.d = (this.d + turn + 4) % 4
    const [nx, nz] = DIRS[this.d]
    this.parts.push({ s: this.length, len: (r * Math.PI) / 2, x: ex - dx * r + nx * r, z: ez - dz * r + nz * r, dx, dz, nx, nz, turn })
    this.length += (r * Math.PI) / 2
    this.x = ex + nx * r
    this.z = ez + nz * r
  }

  // where s metres along is, and which way it heads: { x, z, dx, dz, turn }
  at(s, out) {
    while (s >= this.length) this.grow()
    let i = this.last
    while (i > 0 && this.parts[i].s > s) i--
    while (i < this.parts.length - 1 && this.parts[i + 1].s <= s) i++
    this.last = i
    const p = this.parts[i], u = s - p.s
    out.turn = p.turn
    if (!p.turn) {
      out.x = p.x + p.dx * u
      out.z = p.z + p.dz * u
      out.dx = p.dx
      out.dz = p.dz
    } else {
      const a = u / this.radius, c = Math.cos(a), sn = Math.sin(a)
      out.x = p.x - p.nx * this.radius * c + p.dx * this.radius * sn
      out.z = p.z - p.nz * this.radius * c + p.dz * this.radius * sn
      out.dx = p.dx * c + p.nx * sn
      out.dz = p.dz * c + p.nz * sn
    }
    return out
  }
}
