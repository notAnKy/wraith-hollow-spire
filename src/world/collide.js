// Axis-aligned boxes: { min:[x,y,z], max:[x,y,z], kind, tint }.

// Uniform XZ grid for broadphase collision queries.
export class Grid {
  constructor(boxes, cell = 32) {
    this.cell = cell
    this.map = new Map()
    this.stamp = 0
    this.always = [] // huge boxes (the ground) are returned by every query instead of filling every cell
    for (const b of boxes) {
      b._s = 0
      if (b.max[0] - b.min[0] > 1000) {
        this.always.push(b)
        continue
      }
      const x0 = Math.floor(b.min[0] / cell), x1 = Math.floor(b.max[0] / cell)
      const z0 = Math.floor(b.min[2] / cell), z1 = Math.floor(b.max[2] / cell)
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const k = key(x, z)
          let arr = this.map.get(k)
          if (!arr) this.map.set(k, (arr = []))
          arr.push(b)
        }
      }
    }
  }

  query(minX, minZ, maxX, maxZ, out = []) {
    out.length = 0
    for (const b of this.always) out.push(b)
    const s = ++this.stamp
    const c = this.cell
    const x0 = Math.floor(minX / c), x1 = Math.floor(maxX / c)
    const z0 = Math.floor(minZ / c), z1 = Math.floor(maxZ / c)
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const arr = this.map.get(key(x, z))
        if (!arr) continue
        for (const b of arr) {
          if (b._s !== s) {
            b._s = s
            out.push(b)
          }
        }
      }
    }
    return out
  }
}

const key = (x, z) => (x + 2048) * 4096 + (z + 2048)

// Slab test. Returns entry distance, or -1 when the ray misses within tmax.
export function rayBox(ox, oy, oz, dx, dy, dz, b, tmax) {
  let t0 = 0
  let t1 = tmax
  const o = [ox, oy, oz]
  const d = [dx, dy, dz]
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-9) {
      if (o[a] < b.min[a] || o[a] > b.max[a]) return -1
      continue
    }
    let ta = (b.min[a] - o[a]) / d[a]
    let tb = (b.max[a] - o[a]) / d[a]
    if (ta > tb) {
      const t = ta
      ta = tb
      tb = t
    }
    if (ta > t0) t0 = ta
    if (tb < t1) t1 = tb
    if (t0 > t1) return -1
  }
  return t0
}

// Nearest hit against a list of boxes. d must be normalized.
export function raycast(boxes, o, d, maxDist) {
  let best = maxDist
  let hit = null
  for (const b of boxes) {
    const t = rayBox(o.x, o.y, o.z, d.x, d.y, d.z, b, best)
    if (t >= 0 && t < best) {
      best = t
      hit = b
    }
  }
  return hit ? { t: best, box: hit } : null
}
