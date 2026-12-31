import * as THREE from 'three/webgpu'
import { uv, vec2, vec3, float, dot, abs, sin, floor, length, normalWorld, positionWorld, cameraPosition, normalize, smoothstep, step, fract, mix, select, frontFacing, fwidth, uniform } from 'three/tsl'
import { inkKey } from '../render/ink.js'
import { CAPES, CUTS } from './looks.js'

// Wraith's cape: a small cloth (99 points) simulated on the CPU, cut at the hem into five blades.
// Red outside, deep wine inside, so he reads against the night from any side and any distance.
// It lives in a frame that travels with him (positions relative to his feet, axes of the world):
// his speed reaches the cloth only as wind, which keeps it stable at 50 m/s.

const COLS = 9
const ROWS = 11
const N = COLS * ROWS
const STEP = 1 / 90
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const _v = new THREE.Vector3()

function capeMaterial(look) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  const N0 = normalWorld
  const V = normalize(cameraPosition.sub(positionWorld))
  const lit = smoothstep(0.1, 0.18, abs(dot(N0, inkKey.dir)))
  // folds drawn in ink: long strokes from the shoulders, fading toward the hem
  const f = abs(fract(uv().x.mul(8.0)).sub(0.5))
  const w = fwidth(uv().x.mul(8.0)).max(1e-4)
  const fold = float(1).sub(smoothstep(w.mul(0.8), w.mul(1.8), f)).mul(step(uv().y, 0.72)).mul(0.65)
  const edge = smoothstep(0.7, 0.8, float(1).sub(abs(dot(N0, V))))
  const inner = mix(look.inShade, look.inLit, lit).add(look.rim.mul(edge).mul(0.15))
  // a second colour on the outside (looks.js): 1 dots growing toward the hem, 2 rising from it, 3 stars
  const is = (k) => step(abs(look.pattern.sub(k)), 0.5)
  const at = vec2(uv().x.mul(15), uv().y.mul(17))
  const dots = step(length(fract(vec2(at.x.add(at.y), at.x.sub(at.y)).mul(0.62)).sub(0.5)), smoothstep(0.25, 1.0, uv().y).mul(0.52))
  const burn = step(float(0.8).sub(abs(fract(uv().x.mul(9)).sub(0.5)).mul(0.34)), uv().y)
  const cell = floor(at), roll = fract(sin(dot(cell, vec2(12.9, 78.2))).mul(437.5))
  const star = step(length(fract(at).sub(0.5)), roll.sub(0.72).mul(0.75))
  const second = is(1).mul(dots).add(is(2).mul(burn)).add(is(3).mul(star))
  const outer = mix(mix(look.shade, look.lit, lit), look.second.mul(mix(float(0.55), 1, lit)), second)
  m.colorNode = select(frontFacing, outer, inner).mul(float(1).sub(fold))
  return m
}

export class Cape {
  // anchor: an object on the upper back, x across the shoulders, y up, +z out of the back
  constructor(scene, anchor, bones) {
    this.anchor = anchor
    this.bones = bones
    this.x = new Float32Array(N * 3)
    this.old = new Float32Array(N * 3)
    this.pins = []
    for (let c = 0; c < COLS; c++) {
      const s = c / (COLS - 1) * 2 - 1
      this.pins.push(new THREE.Vector3(s * 0.2, 0.1 - s * s * 0.03, 0.03 - s * s * 0.05))
    }
    this.cut = 'blades'
    this.weave()
    const geo = new THREE.BufferGeometry()
    this.pos = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.nrm = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage)
    const uvs = new Float32Array(N * 2)
    const index = []
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c
      uvs[i * 2] = c / (COLS - 1)
      uvs[i * 2 + 1] = r / (ROWS - 1)
      if (r < ROWS - 1 && c < COLS - 1) index.push(i, i + COLS, i + 1, i + 1, i + COLS, i + COLS + 1)
    }
    geo.setAttribute('position', this.pos)
    geo.setAttribute('normal', this.nrm)
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    geo.setIndex(index)
    this.look = { lit: uniform(new THREE.Vector3()), shade: uniform(new THREE.Vector3()), inLit: uniform(new THREE.Vector3()), inShade: uniform(new THREE.Vector3()), rim: uniform(new THREE.Vector3()), second: uniform(new THREE.Vector3()), pattern: uniform(0) }
    this.dress(CAPES[0])
    this.mesh = new THREE.Mesh(geo, capeMaterial(this.look))
    this.mesh.frustumCulled = false
    scene.add(this.mesh)
    this.wind = new THREE.Vector3()
    this.lastVel = new THREE.Vector3()
    this.push = new THREE.Vector3()
    this.balls = [['pelvis', 0.17], ['spine_03', 0.17], ['spine_01', 0.16], ['Head', 0.15], ['thigh_l', 0.13], ['thigh_r', 0.13], ['calf_l', 0.1], ['calf_r', 0.1], ['foot_l', 0.08], ['foot_r', 0.08],
      ['upperarm_l', 0.145], ['upperarm_r', 0.145], ['lowerarm_l', 0.11], ['lowerarm_r', 0.11], ['hand_l', 0.08], ['hand_r', 0.08]]
      .map(([n, r]) => ({ b: bones[n], r, p: new THREE.Vector3() })).filter((o) => o.b)
    this.acc = 0
    this.t = 0
    this.fresh = true
    this.pin = this.pins.map(() => new THREE.Vector3())
    this.pinOld = this.pins.map(() => new THREE.Vector3())
  }

  // rest lengths: gathered at the shoulders, wide at the hem
  weave() {
    const HEM = CUTS[this.cut]
    this.links = []
    const wide = (r) => (0.46 + 1.15 * Math.pow(r / (ROWS - 1), 0.8)) / (COLS - 1)
    const tall = (c) => HEM[c] / (ROWS - 1)
    const link = (a, b, len, k) => this.links.push([a * 3, b * 3, len, k])
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i = r * COLS + c
        if (r < ROWS - 1) link(i, i + COLS, tall(c), 1)
        if (r > 0 && c < COLS - 1) link(i, i + 1, wide(r), 0.8)
        if (r < ROWS - 1 && c < COLS - 1) {
          const d = Math.hypot(wide(r + 0.5), (tall(c) + tall(c + 1)) / 2)
          link(i, i + COLS + 1, d, 0.25)
          link(i + 1, i + COLS, d, 0.25)
        }
        if (r < ROWS - 2) link(i, i + COLS * 2, tall(c) * 2, 0.12)
      }
    }
  }

  // a cape from looks.js
  dress(o) {
    const L = this.look
    for (const k of ['lit', 'shade', 'inLit', 'inShade', 'rim']) L[k].value.fromArray(o[k])
    L.second.value.fromArray(o.second ?? o.lit)
    L.pattern.value = o.pattern ?? 0
    if (o.cut === this.cut) return
    this.cut = o.cut
    this.weave()
  }

  update(dt, root, vel) {
    this.mesh.position.copy(root)
    this.anchor.updateWorldMatrix(true, false)
    this.pins.forEach((p, c) => {
      this.pinOld[c].copy(this.pin[c])
      this.pin[c].copy(p).applyMatrix4(this.anchor.matrixWorld).sub(root)
    })
    for (const o of this.balls) o.p.setFromMatrixPosition(o.b.matrixWorld).sub(root)
    if (this.fresh) {
      this.fresh = false
      // hung straight down, leaning away from his back so it can't settle in front of him
      const m = this.anchor.matrixWorld.elements, bl = Math.hypot(m[8], m[10]) || 1, bx = m[8] / bl, bz = m[10] / bl
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const i = (r * COLS + c) * 3, p = this.pin[c]
        this.x[i] = this.old[i] = p.x + bx * (0.05 + r * 0.03)
        this.x[i + 1] = this.old[i + 1] = p.y - (r / (ROWS - 1)) * CUTS[this.cut][c]
        this.x[i + 2] = this.old[i + 2] = p.z + bz * (0.05 + r * 0.03)
        this.pinOld[c].copy(p)
      }
      this.lastVel.copy(vel)
    }
    // the wind he makes by moving, and the shove of any sudden change of speed
    const sp = vel.length()
    this.wind.copy(vel).multiplyScalar(sp > 0.01 ? -Math.min(sp, 9 + sp * 0.28) / sp : 0)
    this.push.subVectors(this.lastVel, vel).multiplyScalar(dt > 0 ? 0.35 / Math.max(dt, 0.004) : 0)
    if (this.push.length() > 45) this.push.setLength(45)
    this.lastVel.copy(vel)
    this.acc = Math.min(this.acc + dt, STEP * 3)
    const steps = Math.floor(this.acc / STEP)
    this.acc -= steps * STEP
    for (let s = 1; s <= steps; s++) this.step(s / steps, sp)
    // drawn where the simulation stands; the collar always sits on the shoulders
    for (let c = 0; c < COLS; c++) this.pin[c].toArray(this.x, c * 3)
    this.pos.array.set(this.x)
    this.pos.needsUpdate = true
    this.normals(this.nrm.array)
    this.nrm.needsUpdate = true
  }

  normals(out) {
    const X = this.x
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c
      const l = (c > 0 ? i - 1 : i) * 3, q = (c < COLS - 1 ? i + 1 : i) * 3, u = (r > 0 ? i - COLS : i) * 3, d = (r < ROWS - 1 ? i + COLS : i) * 3
      const ax = X[q] - X[l], ay = X[q + 1] - X[l + 1], az = X[q + 2] - X[l + 2]
      const bx = X[u] - X[d], by = X[u + 1] - X[d + 1], bz = X[u + 2] - X[d + 2]
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
      const n = 1 / (Math.hypot(nx, ny, nz) || 1)
      out[i * 3] = nx * n
      out[i * 3 + 1] = ny * n
      out[i * 3 + 2] = nz * n
    }
  }

  step(k, sp) {
    const X = this.x, O = this.old, h = STEP, w = this.wind, P = this.push
    this.t += h
    const t = this.t, gust = clamp(sp / 30, 0.04, 1)
    const NRM = (this.tmp ??= new Float32Array(N * 3))
    this.normals(NRM)
    // his shoulders hold it open: a push outward along their line, more in a wind
    const L = 0, Q = (COLS - 1) * 3
    let sx = X[Q] - X[L], sy = X[Q + 1] - X[L + 1], sz = X[Q + 2] - X[L + 2]
    const sl = (10 + 34 * gust) / (Math.hypot(sx, sy, sz) || 1)
    sx *= sl; sy *= sl; sz *= sl
    for (let r = 1; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = (r * COLS + c) * 3
      let vx = (X[i] - O[i]) / h, vy = (X[i + 1] - O[i + 1]) / h, vz = (X[i + 2] - O[i + 2]) / h
      // air: slides along the cloth easily, pushes hard square on to it
      const rx = w.x - vx, ry = w.y - vy, rz = w.z - vz
      const nx = NRM[i], ny = NRM[i + 1], nz = NRM[i + 2]
      const press = (rx * nx + ry * ny + rz * nz) * 5
      // ripples running down the cape, quicker and stronger with speed
      const wave = Math.sin(r * 0.95 - t * (5 + 17 * gust) + c * 0.7) * (14 + 60 * gust) * (r / ROWS) * gust
      const f = press + wave, o = (c / (COLS - 1) - 0.5) * 2
      vx += (rx * 2.6 + nx * f + P.x + sx * o) * h
      vy += (ry * 2.6 + ny * f + P.y + sy * o - 11) * h
      vz += (rz * 2.6 + nz * f + P.z + sz * o) * h
      const v = Math.hypot(vx, vy, vz)
      const lim = v > 24 ? 24 / v : 1
      O[i] = X[i]
      O[i + 1] = X[i + 1]
      O[i + 2] = X[i + 2]
      X[i] += vx * h * lim
      X[i + 1] += vy * h * lim
      X[i + 2] += vz * h * lim
    }
    for (let c = 0; c < COLS; c++) _v.lerpVectors(this.pinOld[c], this.pin[c], k).toArray(X, c * 3)
    for (let it = 0; it < 5; it++) {
      for (const [a, b, len, s] of this.links) {
        const dx = X[b] - X[a], dy = X[b + 1] - X[a + 1], dz = X[b + 2] - X[a + 2]
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4
        const e = ((d - len) / d) * s
        const wa = a < COLS * 3 ? 0 : b < COLS * 3 ? 1 : 0.5
        const wb = b < COLS * 3 ? 0 : a < COLS * 3 ? 1 : 0.5
        X[a] += dx * e * wa
        X[a + 1] += dy * e * wa
        X[a + 2] += dz * e * wa
        X[b] -= dx * e * wb
        X[b + 1] -= dy * e * wb
        X[b + 2] -= dz * e * wb
      }
      if (it % 2) continue
      // keep it off his body
      for (const { p, r } of this.balls) {
        for (let i = COLS * 3; i < N * 3; i += 3) {
          const dx = X[i] - p.x, dy = X[i + 1] - p.y, dz = X[i + 2] - p.z
          const d2 = dx * dx + dy * dy + dz * dz
          if (d2 > r * r) continue
          const d = Math.sqrt(d2) || 1e-4, m = r / d
          X[i] = p.x + dx * m
          X[i + 1] = p.y + dy * m
          X[i + 2] = p.z + dz * m
        }
      }
    }
    // never through the floor he stands on
    if (this.floor !== undefined) for (let i = COLS * 3; i < N * 3; i += 3) if (X[i + 1] < this.floor) X[i + 1] = this.floor
  }
}
