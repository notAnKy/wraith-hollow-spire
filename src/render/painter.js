import * as THREE from 'three/webgpu'

// Hand-painted surfaces, generated at load. Each surface is painted on three layers that wrap on
// both axes: tone (light and dark of the paint), height (relief, turned into a normal map) and
// gloss. Colour is NOT painted here: it comes from each building's palette, so the whole city
// stays one family of colours. Technique after swing (earthtojake/swing, MIT): brushed swatches.

export const N = 512

function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const wrap = (v) => ((v % N) + N) % N

// Tileable value noise with `cells` lattice cells across the tile, smoothly interpolated.
function noise(random, cells) {
  const g = new Float32Array(cells * cells)
  for (let i = 0; i < g.length; i++) g[i] = random() * 2 - 1
  const out = new Float32Array(N * N)
  const s = cells / N
  for (let y = 0; y < N; y++) {
    const fy = y * s, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty)
    const r0 = (y0 % cells) * cells, r1 = ((y0 + 1) % cells) * cells
    for (let x = 0; x < N; x++) {
      const fx = x * s, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx)
      const c0 = x0 % cells, c1 = (x0 + 1) % cells
      const a = g[r0 + c0] + (g[r0 + c1] - g[r0 + c0]) * sx
      const b = g[r1 + c0] + (g[r1 + c1] - g[r1 + c0]) * sx
      out[y * N + x] = a + (b - a) * sy
    }
  }
  return out
}

class Canvas {
  constructor(seed) {
    this.random = rng(seed)
    this.tone = new Float32Array(N * N).fill(0.5)
    this.height = new Float32Array(N * N).fill(0.5)
    this.gloss = new Float32Array(N * N).fill(0.2)
    this.wash = noise(this.random, 4)
    this.mottle = noise(this.random, 16)
    this.grit = noise(this.random, 128)
    this.bristle = noise(this.random, 64)
  }
  signed() {
    return this.random() * 2 - 1
  }
  // A soft overall wash: large pools of lighter and darker paint.
  ground(amount, fine = 0.5) {
    for (let i = 0; i < N * N; i++) this.tone[i] += this.wash[i] * amount + this.mottle[i] * amount * fine + this.grit[i] * amount * 0.25
  }
  // Pull a flat brush: tapered ends, ragged bristle streaks, dry-brush breaks where paint runs out.
  stroke(x0, y0, length, width, angle, dTone, dHeight = 0, dGloss = 0, dry = 0.5) {
    const ca = Math.cos(angle), sa = Math.sin(angle)
    const r = Math.ceil(Math.hypot(length, width) / 2) + 1
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const a = dx * ca + dy * sa // along the stroke
        const c = -dx * sa + dy * ca // across it
        const ha = length / 2, hw = width / 2
        if (Math.abs(a) > ha || Math.abs(c) > hw) continue
        const x = wrap(Math.round(x0 + dx)), y = wrap(Math.round(y0 + dy))
        const i = y * N + x
        const across = 1 - (c / hw) ** 2
        const taper = Math.min(1, (ha - Math.abs(a)) / (width * 0.8)) * (a > 0 ? 1 : 0.8) // harder leading edge
        const bristle = 0.55 + 0.45 * this.bristle[wrap(Math.round(c * 3 + x0)) * N % (N * N) + wrap(Math.round(a * 0.2))]
        const breaks = this.grit[i] + (a / ha) * 0.4 > dry ? 0.25 : 1 // runs dry toward the tail
        const k = Math.max(0, across * taper * bristle * breaks)
        this.tone[i] += dTone * k
        this.height[i] += dHeight * k
        this.gloss[i] += dGloss * k
      }
    }
  }
  strokes(count, length, width, angle, spread, dTone, dHeight = 0, dGloss = 0, dry = 0.5) {
    for (let n = 0; n < count; n++) {
      this.stroke(this.random() * N, this.random() * N, length * (0.6 + this.random() * 0.8), width * (0.7 + this.random() * 0.6),
        angle + this.signed() * spread, dTone * (0.4 + this.random() * 0.8) * (this.random() < 0.5 ? -1 : 1), dHeight, dGloss, dry)
    }
  }
  // Chips and pores: a broken patch whose lower lip catches the light.
  chips(count, radius, dTone, dHeight) {
    for (let n = 0; n < count; n++) {
      const cx = this.random() * N, cy = this.random() * N, rr = radius * (0.5 + this.random())
      for (let dy = -rr; dy <= rr; dy++) {
        for (let dx = -rr; dx <= rr; dx++) {
          const d = Math.hypot(dx, dy) / rr + this.grit[wrap(Math.round(cy + dy)) * N + wrap(Math.round(cx + dx))] * 0.5
          if (d > 1) continue
          const i = wrap(Math.round(cy + dy)) * N + wrap(Math.round(cx + dx))
          this.tone[i] += dTone * (1 - d)
          this.height[i] += dHeight * (1 - d) + (dy > rr * 0.5 ? 0.05 : 0)
        }
      }
    }
  }
  // Hairline cracks: a wandering line, recessed and dark.
  cracks(count, length) {
    for (let n = 0; n < count; n++) {
      let x = this.random() * N, y = this.random() * N, a = this.random() * Math.PI * 2
      for (let s = 0; s < length; s++) {
        a += this.signed() * 0.5
        x += Math.cos(a)
        y += Math.sin(a)
        const i = wrap(Math.round(y)) * N + wrap(Math.round(x))
        this.tone[i] -= 0.12
        this.height[i] -= 0.15
      }
    }
  }

  // Pack into textures: tone (sRGB grey), a normal map from the height, roughness from the gloss.
  textures(relief = 2.5) {
    const diff = new Uint8Array(N * N * 4)
    const nor = new Uint8Array(N * N * 4)
    const rough = new Uint8Array(N * N * 4)
    const h = this.height
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x, k = i * 4
        const t = Math.max(0, Math.min(1, this.tone[i]))
        diff[k] = diff[k + 1] = diff[k + 2] = t * 255
        diff[k + 3] = 255
        const dx = (h[y * N + wrap(x + 1)] - h[y * N + wrap(x - 1)]) * relief
        const dy = (h[wrap(y + 1) * N + x] - h[wrap(y - 1) * N + x]) * relief
        const l = Math.hypot(dx, dy, 1)
        nor[k] = (-dx / l * 0.5 + 0.5) * 255
        nor[k + 1] = (dy / l * 0.5 + 0.5) * 255 // OpenGL convention: green up
        nor[k + 2] = (1 / l * 0.5 + 0.5) * 255
        nor[k + 3] = 255
        const r = Math.max(0.04, Math.min(1, 1 - this.gloss[i]))
        rough[k] = rough[k + 1] = rough[k + 2] = r * 255
        rough[k + 3] = 255
      }
    }
    const tex = (data, srgb) => {
      const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat)
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.magFilter = THREE.LinearFilter
      t.minFilter = THREE.LinearMipmapLinearFilter
      t.generateMipmaps = true
      t.anisotropy = 8
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
      t.needsUpdate = true
      return t
    }
    return { diff: tex(diff, true), nor: tex(nor, false), rough: tex(rough, false) }
  }
}

// Masonry laid out on a grid of blocks with mortar joints. `rows` x `cols` blocks per tile,
// alternate rows shifted half a block (running bond). Each block has its own tone and lean.
function masonry(c, rows, cols, joint, toneSpread, rounding) {
  const h = N / rows, w = N / cols
  const blocks = []
  for (let r = 0; r < rows; r++) {
    const row = []
    for (let k = 0; k < cols; k++) row.push({ tone: c.signed() * toneSpread, proud: c.random() ** 3 * 0.15, wear: c.random() * 0.4, lean: c.signed() * 0.6 })
    blocks.push(row)
  }
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x
      const wob = c.mottle[i] * 1.5 + c.grit[i] * 0.8
      const r = Math.floor((y + wob) / h) % rows
      const shift = r % 2 ? w / 2 : 0
      const u = x + shift + wob * 0.6
      const k = ((Math.floor(u / w) % cols) + cols) % cols
      const b = blocks[(r + rows) % rows][k]
      const bx = ((u % w) + w) % w
      const by = (((y + wob) % h) + h) % h + b.lean * (bx / w - 0.5)
      const edge = Math.min(bx, w - bx, by, h - by)
      const face = Math.max(0, Math.min(1, (edge - joint - b.wear) / rounding))
      // lit top lip, shadowed bottom edge: the light reads from above
      const lip = by > h - joint - 2.5 - b.wear && face > 0 ? 0.08 : 0
      const shade = by < joint + 2.5 && face > 0 ? -0.06 : 0
      c.tone[i] += face * (b.tone + lip + shade + 0.06) - (1 - face) * 0.2
      c.height[i] += face * (0.35 + b.proud) - (1 - face) * 0.1
      c.gloss[i] += face * 0.05
    }
  }
}

// ---- the surfaces ----
const PAINT = {
  brick(c) {
    // 240 x 80 mm bricks; the tile covers 2 m
    c.ground(0.06)
    masonry(c, 24, 8, 2.2, 0.11, 2.2)
    c.strokes(170, 46, 6, 0.03, 0.08, 0.07, 0.02, 0, 0.55)
    c.strokes(70, 70, 10, Math.PI / 2, 0.12, 0.05, 0, 0, 0.6) // vertical washes down the wall
    c.chips(40, 2.4, -0.12, -0.12)
  },
  church(c) {
    // dressed ashlar blocks, chisel marks running diagonally
    c.ground(0.07)
    masonry(c, 8, 4, 3.2, 0.09, 3.5)
    c.strokes(260, 18, 3, 0.7, 0.25, 0.06, 0.03, 0, 0.5)
    c.strokes(60, 90, 14, Math.PI / 2, 0.1, 0.05, 0, 0, 0.6)
    c.chips(30, 3.5, -0.1, -0.15)
  },
  castle(c) {
    c.ground(0.08)
    masonry(c, 7, 3, 3.6, 0.12, 4.0)
    c.strokes(220, 20, 4, -0.6, 0.3, 0.07, 0.03, 0, 0.5)
    c.chips(45, 4, -0.12, -0.18)
    c.cracks(4, 60)
  },
  concrete(c) {
    // a rendered wall: broad vertical passes of chalky paint, a few cracks
    c.ground(0.1, 0.8)
    c.strokes(320, 90, 12, Math.PI / 2, 0.08, 0.06, 0.02, 0, 0.6)
    c.strokes(90, 40, 22, 0.0, 0.4, 0.04, 0, 0, 0.7)
    c.cracks(7, 120)
    c.chips(25, 3, -0.08, -0.1)
  },
  chipped(c) {
    c.ground(0.12, 0.8)
    c.strokes(200, 70, 10, Math.PI / 2, 0.1, 0.06, 0.02, 0, 0.6)
    c.chips(140, 3.5, -0.14, -0.2)
    c.cracks(10, 140)
  },
  metal(c) {
    // standing-seam panels with brushed metal between
    c.ground(0.05)
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x
        const s = Math.min(x % 128, 128 - (x % 128))
        const seam = s < 2.5 ? 1 : 0
        c.tone[i] += seam ? -0.18 : 0.02
        c.height[i] += seam ? 0.25 : 0
        c.gloss[i] += 0.35
      }
    }
    c.strokes(400, 80, 3, 0.0, 0.03, 0.05, 0, 0.1, 0.65)
  },
  asphalt(c) {
    // dark grit, long tyre-polished passes along the road, tar-sealed cracks
    c.ground(0.06, 1.0)
    for (let i = 0; i < N * N; i++) c.tone[i] += c.grit[i] * 0.08 - 0.05
    c.strokes(160, 140, 16, 0.0, 0.05, 0.05, 0, 0.12, 0.6)
    c.cracks(16, 160)
    c.chips(60, 2, 0.08, 0.05)
  },
  paving(c) {
    c.ground(0.06)
    masonry(c, 4, 4, 2.4, 0.08, 1.6)
    c.strokes(120, 40, 8, 0.0, 0.6, 0.05, 0, 0.05, 0.6)
    c.chips(30, 3, -0.1, -0.1)
  },
  cobble(c) {
    // rounded setts: jittered grid, each stone domed with a dark joint around it
    c.ground(0.05)
    const n = 10, cell = N / n
    const pts = []
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) pts.push([(x + 0.5 + c.signed() * 0.25) * cell, (y + 0.5 + c.signed() * 0.25) * cell, c.signed() * 0.1])
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        let d1 = 1e9, d2 = 1e9, tone = 0
        const gx = Math.floor(x / cell), gy = Math.floor(y / cell)
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const px = ((gx + ox) % n + n) % n, py = ((gy + oy) % n + n) % n
            const p = pts[py * n + px]
            const ddx = x - (p[0] + (gx + ox - px) * cell), ddy = y - (p[1] + (gy + oy - py) * cell)
            const d = Math.hypot(ddx, ddy)
            if (d < d1) { d2 = d1; d1 = d; tone = p[2] } else if (d < d2) d2 = d
          }
        }
        const i = y * N + x
        const face = Math.max(0, Math.min(1, (d2 - d1 - 3) / 6))
        c.tone[i] += face * (tone + 0.05) - (1 - face) * 0.22
        c.height[i] += face * (0.4 - d1 / cell * 0.35)
        c.gloss[i] += face * 0.15
      }
    }
  },
}

// Paint every surface. Returns { key: { diff, nor, rough } }, the same shape as the photo sets.
// Paints only the surfaces asked for, giving the browser a breath between each so the page never freezes.
export async function paintSurfaces(onProgress, keys = Object.keys(PAINT)) {
  const out = {}
  let seed = 9001
  for (const [key, paint] of Object.entries(PAINT)) {
    seed++
    if (!keys.includes(key)) continue
    const c = new Canvas(seed - 1)
    paint(c)
    out[key] = c.textures(key === 'metal' ? 1.5 : 2.6)
    onProgress?.()
    await new Promise((r) => setTimeout(r, 0))
  }
  return out
}

export const PAINT_COUNT = Object.keys(PAINT).length
