import * as THREE from 'three/webgpu'
import { HALF } from '../world/extent.js'
import { attribute, texture, uv, step, fract, sin, floor, time, dot, vec3, float, smoothstep } from 'three/tsl'
import { flatAttribute } from './flat.js'

// Invented names only.
const WORDS = [
  'VESKA', 'NULLROOM', 'ZEPHRA', 'HOLLOW 24', 'SABLE', 'NOX HOTEL', 'KORVID', 'LUMA',
  'ECHO BAR', 'DRIFT', 'VOLT NOODLE', 'ORRIN', 'GHOSTLINE', 'SPIRE CLUB', 'KAIRN', 'VELVET 9',
]
const NEON = ['#ff2e9a', '#ff4a5e', '#36e0c8', '#ffb347', '#c86bff', '#ff2e9a', '#7a8cff', '#ff5ac8']

const VCOUNT = 16 // vertical blade signs, 128 x 1024 each, top half of the atlas
const HCOUNT = 16 // billboards, 512 x 256 each, bottom half

// A made-up script: each glyph is a few strokes in a box.
function glyph(ctx, x, y, s, rnd) {
  const strokes = 2 + Math.floor(rnd() * 3)
  const pts = [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5], [0.5, 0.5]]
  ctx.beginPath()
  for (let i = 0; i < strokes; i++) {
    const a = pts[Math.floor(rnd() * pts.length)]
    let b = pts[Math.floor(rnd() * pts.length)]
    if (a === b) b = pts[(pts.indexOf(a) + 3) % pts.length]
    ctx.moveTo(x + a[0] * s, y + a[1] * s)
    ctx.lineTo(x + b[0] * s, y + b[1] * s)
  }
  ctx.stroke()
}

function neonStroke(ctx, color, width, draw) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.shadowColor = color
  for (const [blur, w, alpha] of [[40, width * 2.2, 0.35], [16, width * 1.4, 0.7], [0, width, 1]]) {
    ctx.shadowBlur = blur
    ctx.lineWidth = w
    ctx.globalAlpha = alpha
    draw()
  }
  // white-hot core
  ctx.shadowBlur = 0
  ctx.globalAlpha = 0.85
  ctx.strokeStyle = '#fff3fb'
  ctx.fillStyle = '#fff3fb'
  ctx.lineWidth = width * 0.35
  draw(true)
  ctx.restore()
}

function makeAtlas(rnd) {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 2048
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#07040d'
  ctx.fillRect(0, 0, 2048, 2048)

  for (let i = 0; i < VCOUNT; i++) {
    const x = i * 128
    const color = NEON[i % NEON.length]
    ctx.fillStyle = '#0d0716'
    ctx.fillRect(x + 6, 6, 116, 1012)
    neonStroke(ctx, color, 5, () => ctx.strokeRect(x + 14, 14, 100, 996))
    const n = 4 + Math.floor(rnd() * 3)
    const s = 70
    const gap = (980 - n * s) / (n + 1)
    const seedState = Math.floor(rnd() * 1e9)
    neonStroke(ctx, color, 7, () => {
      let st = seedState
      const r = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296)
      for (let k = 0; k < n; k++) glyph(ctx, x + 29, 24 + gap + k * (s + gap), s, r)
    })
  }

  for (let i = 0; i < HCOUNT; i++) {
    const x = (i % 4) * 512
    const y = 1024 + Math.floor(i / 4) * 256
    const color = NEON[(i * 3 + 1) % NEON.length]
    ctx.fillStyle = '#0c0614'
    ctx.fillRect(x + 8, y + 8, 496, 240)
    neonStroke(ctx, color, 4, () => ctx.strokeRect(x + 18, y + 18, 476, 220))
    const word = WORDS[i % WORDS.length]
    let size = 120
    ctx.font = `700 ${size}px Bahnschrift, 'Arial Narrow', Impact, sans-serif`
    while (ctx.measureText(word).width > 430 && size > 40) {
      size -= 6
      ctx.font = `700 ${size}px Bahnschrift, 'Arial Narrow', Impact, sans-serif`
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    neonStroke(ctx, color, 5, (core) => (core ? ctx.fillText(word, x + 256, y + 132) : ctx.strokeText(word, x + 256, y + 132)))
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  return tex
}

// Blade signs stick out from the facade near a corner; billboards sit flat on it.
export function buildSigns(boxes, R) {
  const atlas = makeAtlas(R)
  const places = []
  const overlaps = (x0, y0, z0, x1, y1, z1, self) =>
    boxes.some(
      (b) =>
        b !== self && b.kind !== 'ground' &&
        x1 > b.min[0] && x0 < b.max[0] && y1 > b.min[1] && y0 < b.max[1] && z1 > b.min[2] && z0 < b.max[2],
    )

  for (const b of boxes) {
    if (b.kind !== 'tower' && b.kind !== 'gothic') continue
    if (b.landmark) continue
    if (b.min[1] > 1) continue // ground-standing buildings only
    const H = b.max[1] - b.min[1]
    if (H < 14) continue
    const faces = [
      { n: [1, 0, 0], u: [0, 0, 1], at: b.max[0], lo: b.min[2], hi: b.max[2] },
      { n: [-1, 0, 0], u: [0, 0, -1], at: b.min[0], lo: b.min[2], hi: b.max[2] },
      { n: [0, 0, 1], u: [-1, 0, 0], at: b.max[2], lo: b.min[0], hi: b.max[0] },
      { n: [0, 0, -1], u: [1, 0, 0], at: b.min[2], lo: b.min[0], hi: b.max[0] },
    ]
    // up to three signs per facade: a crowded canyon of neon, kept clear of each other
    for (const f of [...faces, ...faces, ...faces]) {
      const r = R()
      if (r < 0.3) continue
      const len = f.hi - f.lo
      const vertical = R() < 0.55
      if (vertical) {
        const w = 1.9, h = 9 + R() * 7
        const y = 5 + R() * Math.min(26, H - h - 8)
        const along = f.lo + 1.2 + R() * (len - 2.4)
        const out = 0.15 + w / 2
        const c = f.n[0] !== 0
          ? new THREE.Vector3(f.at + f.n[0] * out, y + h / 2, along)
          : new THREE.Vector3(along, y + h / 2, f.at + f.n[2] * out)
        const half = new THREE.Vector3(Math.abs(f.n[0]) * w / 2 + 0.1, h / 2, Math.abs(f.n[2]) * w / 2 + 0.1)
        if (y + h > H - 3) continue
        if (overlaps(c.x - half.x, c.y - half.y, c.z - half.z, c.x + half.x, c.y + half.y, c.z + half.z, b)) continue
        if (places.some((q) => q.c.distanceTo(c) < (h + q.h) * 0.5 + 0.5 && Math.abs(q.c.y - c.y) < (h + q.h) / 2)) continue
        // the blade's face looks along the facade, so it reads from down the street
        places.push({ c, w, h, normal: new THREE.Vector3(...f.u), v: true })
      } else {
        const w = 9 + R() * 5, h = w / 2
        const y = 8 + R() * Math.min(30, H - h - 10)
        if (y + h > H - 3 || len < w + 2) continue
        const along = f.lo + 1 + w / 2 + R() * (len - w - 2)
        const c = f.n[0] !== 0
          ? new THREE.Vector3(f.at + f.n[0] * 0.2, y + h / 2, along)
          : new THREE.Vector3(along, y + h / 2, f.at + f.n[2] * 0.2)
        if (places.some((q) => q.c.distanceTo(c) < (w + q.w) * 0.55)) continue
        places.push({ c, w, h, normal: new THREE.Vector3(...f.n), v: false })
      }
    }
  }

  // Each sign throws its colour onto the wall and street in front of it.
  const lights = []
  const signLight = (p, hex) => ({ p: p.c.clone().addScaledVector(p.normal, p.v ? 0 : 1.2), color: new THREE.Color(hex), intensity: p.v ? 90 : 130, distance: 22, priority: 2.2, sign: true })
  const geo = new THREE.PlaneGeometry(1, 1)
  const count = places.length
  const rects = new Float32Array(count * 4)
  const params = new Float32Array(count * 2)
  // Emissive neon on a dark panel. Physically lit, so the panels catch the moon and show up in reflections.
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide })
  const rect = attribute('uvRect', 'vec4')
  const par = flatAttribute('params', 'vec2')
  const t = texture(atlas, rect.xy.add(uv().mul(rect.zw))).rgb
  const s = par.y
  // most signs hum steadily; a few buzz and drop out
  const buzz = step(0.86, fract(s.mul(13.7))).mul(step(0.93, fract(sin(floor(time.mul(14.0)).add(s.mul(91.0))).mul(43758.5453))))
  const hum = sin(time.mul(50.0).add(s.mul(20.0))).mul(0.1).add(0.9)
  const glow = dot(t, vec3(0.33))
  mat.colorNode = t.mul(0.12)
  mat.roughnessNode = float(0.35)
  mat.emissiveNode = t.mul(par.x.mul(smoothstep(0.04, 0.5, glow)).add(0.05)).mul(hum).mul(float(1).sub(buzz.mul(0.85)))

  const mesh = new THREE.InstancedMesh(geo, mat, count)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const z = new THREE.Vector3(0, 0, 1)
  places.forEach((p, i) => {
    q.setFromUnitVectors(z, p.normal)
    m.compose(p.c, q, new THREE.Vector3(p.w, p.h, 1))
    mesh.setMatrixAt(i, m)
    if (p.v) {
      const k = Math.floor(R() * VCOUNT)
      lights.push(signLight(p, NEON[k % NEON.length]))
      rects.set([k / 16, 0.5, 1 / 16, 0.5], i * 4)
    } else {
      const k = Math.floor(R() * HCOUNT)
      lights.push(signLight(p, NEON[(k * 3 + 1) % NEON.length]))
      rects.set([(k % 4) / 4, 1 - (0.5 + (Math.floor(k / 4) + 1) / 8), 1 / 4, 1 / 8], i * 4)
    }
    params.set([2.5 + R() * 2.5, R()], i * 2)
  })
  geo.setAttribute('uvRect', new THREE.InstancedBufferAttribute(rects, 4))
  geo.setAttribute('params', new THREE.InstancedBufferAttribute(params, 2))
  mesh.frustumCulled = false
  return { mesh, lights }
}

// ---- shop fascias: a lettered sign over every shopfront bay ----
const SHOPS = [
  'NOODLES', 'PAWN', 'LAUNDRY', '24H DELI', 'BOOKS', 'PHARMACY', 'BAR', 'TATTOO', 'RAMEN', 'CAFE', 'HARDWARE',
  'RECORDS', 'FLOWERS', 'BARBER', 'ARCADE', 'LIQUOR', 'PIZZA', 'TAILOR', 'CHECKS CASHED', 'DUMPLINGS',
  'PRINTS', 'REPAIRS', 'BAKERY', 'KEYS CUT', 'VINYL', 'BODEGA', 'OPTICIAN', 'GROCERY', 'KARAOKE', 'DINER', 'ELECTRONICS', 'HOTEL',
]
const FCOLS = 2, FROWS = 16 // 512 x 128 px cells: a 4:1 fascia
function makeFasciaAtlas(rnd) {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 2048
  const ctx = c.getContext('2d')
  for (let i = 0; i < FCOLS * FROWS; i++) {
    const x = (i % FCOLS) * 512, y = Math.floor(i / FCOLS) * 128
    const word = SHOPS[i % SHOPS.length]
    const neon = rnd() < 0.5
    // enamel panel in a deep colour, or a black board carrying neon letters
    const panels = ['#1b1426', '#2a0f18', '#0f2023', '#231a10', '#141a2c']
    ctx.fillStyle = neon ? '#0a070e' : panels[i % panels.length]
    ctx.fillRect(x, y, 512, 128)
    ctx.strokeStyle = '#000'
    ctx.lineWidth = 6
    ctx.strokeRect(x + 3, y + 3, 506, 122)
    let size = 78
    const font = (s) => `700 ${s}px Bahnschrift, 'Arial Narrow', Impact, sans-serif`
    ctx.font = font(size)
    while (ctx.measureText(word).width > 440 && size > 30) ctx.font = font((size -= 4))
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (neon) {
      const color = NEON[(i * 5 + 2) % NEON.length]
      neonStroke(ctx, color, 3, (core) => (core ? ctx.fillText(word, x + 256, y + 66) : ctx.strokeText(word, x + 256, y + 66)))
    } else {
      // painted letters, cream or gold, with a drop shadow
      ctx.fillStyle = '#000'
      ctx.fillText(word, x + 259, y + 69)
      ctx.fillStyle = rnd() < 0.5 ? '#f1e6cc' : '#e8b65a'
      ctx.fillText(word, x + 256, y + 66)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

export function buildFascias(boxes, R) {
  const atlas = makeFasciaAtlas(R)
  const places = []
  for (const b of boxes) {
    if ((b.kind !== 'tower' && b.kind !== 'gothic') || b.landmark || b.min[1] > 1 || b.max[1] - b.min[1] < 8) continue
    if (Math.max(Math.abs(b.min[0]), Math.abs(b.min[2])) > HALF + 10) continue
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xFace = nx !== 0
      const lo = xFace ? b.min[2] : b.min[0]
      const len = xFace ? b.max[2] - b.min[2] : b.max[0] - b.min[0]
      const at = nx > 0 ? b.max[0] : nx < 0 ? b.min[0] : nz > 0 ? b.max[2] : b.min[2]
      // same bays as the shopfront shader
      const bays = Math.max(1, Math.floor(len / 4.2))
      const sw = len / bays
      for (let k = 0; k < bays; k++) {
        if (R() < 0.3) continue
        const u = lo + (k + 0.5) * sw
        const c = xFace ? new THREE.Vector3(at + nx * 0.06, 3.72, u) : new THREE.Vector3(u, 3.72, at + nz * 0.06)
        places.push({ c, w: sw * 0.84, n: new THREE.Vector3(nx, 0, nz), cell: Math.floor(R() * FCOLS * FROWS), lit: 1.2 + R() * 1.8 })
      }
    }
  }
  const geo = new THREE.PlaneGeometry(1, 1)
  const rects = new Float32Array(places.length * 4)
  const lits = new Float32Array(places.length)
  const mesh = new THREE.InstancedMesh(geo, null, places.length)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const z = new THREE.Vector3(0, 0, 1)
  places.forEach((p, i) => {
    q.setFromUnitVectors(z, p.n)
    m.compose(p.c, q, new THREE.Vector3(p.w, Math.min(0.72, p.w / 4), 1))
    mesh.setMatrixAt(i, m)
    const col = p.cell % FCOLS, row = Math.floor(p.cell / FCOLS)
    rects.set([col / FCOLS, 1 - (row + 1) / FROWS, 1 / FCOLS, 1 / FROWS], i * 4)
    lits[i] = p.lit
  })
  geo.setAttribute('uvRect', new THREE.InstancedBufferAttribute(rects, 4))
  geo.setAttribute('glow', new THREE.InstancedBufferAttribute(lits, 1))
  const mat = new THREE.MeshStandardNodeMaterial()
  const rect = attribute('uvRect', 'vec4')
  const t = texture(atlas, rect.xy.add(uv().mul(rect.zw))).rgb
  mat.colorNode = t
  mat.roughnessNode = float(0.5)
  // lettering and neon glow; enamel panels catch the street light
  mat.emissiveNode = t.mul(smoothstep(0.25, 0.7, dot(t, vec3(0.33)))).mul(attribute('glow', 'float'))
  mesh.material = mat
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  return { mesh }
}
