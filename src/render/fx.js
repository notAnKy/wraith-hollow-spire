import * as THREE from 'three/webgpu'
import { uv, vec2, vec3, float, uniform, length, atan, fract, floor, sin, step, smoothstep, abs, attribute } from 'three/tsl'

// The drawn effects that give moves their punch: a jagged shock ring where he hits the ground, puffs
// of comic dust, and ribbons of red off his hands at speed. A few hundred triangles in all, and
// hidden (free) whenever nothing is happening.

const RINGS = 3
const PUFFS = 28
const TRAIL = 22
const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _d = new THREE.Vector3()
const _side = new THREE.Vector3()
const _to = new THREE.Vector3()

function ringMaterial() {
  const t = uniform(1)
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })
  const p = uv().sub(0.5).mul(2)
  const r = length(p)
  const a = atan(p.y, p.x).div(Math.PI * 2).add(0.5)
  // an uneven, spiky edge: each spoke its own length
  const spoke = floor(a.mul(26))
  const h = fract(sin(spoke.mul(91.7)).mul(4375.5))
  const tip = float(1).sub(abs(fract(a.mul(26)).sub(0.5)).mul(2))
  const front = t.mul(0.72).add(tip.mul(h).mul(0.26))
  const back = t.mul(t).mul(0.92)
  m.opacityNode = step(back, r).mul(step(r, front)).mul(float(1).sub(smoothstep(0.75, 1, t)))
  m.colorNode = vec3(1.0, 0.86, 0.95).mul(1.5)
  m.userData.t = t
  return m
}

export class Fx {
  constructor(scene) {
    this.rings = Array.from({ length: RINGS }, () => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), ringMaterial())
      mesh.renderOrder = 60
      scene.add(mesh)
      return { mesh, age: 9, dur: 0.4, size: 1 }
    })
    this.next = 0

    const dust = new THREE.MeshBasicNodeMaterial({ color: 0xb9a4d8 })
    this.puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), dust, PUFFS)
    this.puffs.frustumCulled = false
    scene.add(this.puffs)
    this.p = Array.from({ length: PUFFS }, () => ({ age: 9, dur: 0.6, pos: new THREE.Vector3(), vel: new THREE.Vector3(), size: 1 }))
    this.np = 0
    for (let i = 0; i < PUFFS; i++) this.puffs.setMatrixAt(i, _m.makeScale(0, 0, 0))

    // ribbons: one strip per hand, rebuilt each frame to face the camera
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })
    const k = attribute('k', 'float')
    this.trail = uniform(new THREE.Vector3(3.2, 0.12, 0.3)) // red, or the colour of his suit
    mat.colorNode = this.trail
    mat.opacityNode = k
    this.trails = [0, 1].map(() => {
      const g = new THREE.BufferGeometry()
      const pos = new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3).setUsage(THREE.DynamicDrawUsage)
      const fade = new THREE.BufferAttribute(new Float32Array(TRAIL * 2), 1).setUsage(THREE.DynamicDrawUsage)
      g.setAttribute('position', pos)
      g.setAttribute('k', fade)
      const idx = []
      for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
      g.setIndex(idx)
      const mesh = new THREE.Mesh(g, mat)
      mesh.frustumCulled = false
      mesh.renderOrder = 55
      scene.add(mesh)
      return { mesh, pos, fade, pts: Array.from({ length: TRAIL }, () => new THREE.Vector3()), on: 0, fresh: true }
    })
    void vec2
  }

  ring(at, size, dur = 0.42) {
    const r = this.rings[this.next++ % RINGS]
    r.age = 0
    r.dur = dur
    r.size = size
    r.mesh.position.set(at.x, at.y + 0.06, at.z)
  }

  // n puffs thrown out from a point, along dir if given
  dust(at, n, power, dir) {
    for (let i = 0; i < n; i++) {
      const o = this.p[this.np++ % PUFFS]
      const a = (i / n) * Math.PI * 2 + Math.random()
      o.age = 0
      o.dur = 0.35 + Math.random() * 0.35
      o.size = (0.22 + Math.random() * 0.36) * (0.6 + power * 0.35)
      o.pos.set(at.x + Math.cos(a) * 0.3, at.y + 0.15, at.z + Math.sin(a) * 0.3)
      o.vel.set(Math.cos(a) * 6.5 * power, 0.8 + Math.random() * 1.6 * power, Math.sin(a) * 6.5 * power)
      if (dir) o.vel.addScaledVector(dir, 3)
    }
  }

  // hands: world positions of his two hands. strength 0..1
  update(dt, camera, hands, strength) {
    for (const r of this.rings) {
      r.age += dt
      const u = r.age / r.dur
      r.mesh.visible = u < 1
      if (u >= 1) continue
      r.mesh.material.userData.t.value = 1 - (1 - u) * (1 - u)
      r.mesh.scale.setScalar(r.size)
    }
    let live = 0
    this.p.forEach((o, i) => {
      if (o.age > o.dur) return
      o.age += dt
      const u = Math.min(1, o.age / o.dur)
      o.pos.addScaledVector(o.vel, dt)
      o.vel.multiplyScalar(Math.exp(-5 * dt))
      live++
      const s = o.size * Math.sin(Math.min(1, u * 1.25 + 0.12) * Math.PI * 0.86)
      this.puffs.setMatrixAt(i, _m.compose(o.pos, _q, _s.setScalar(u >= 1 ? 0 : Math.max(0, s))))
    })
    this.puffs.visible = live > 0
    if (live) this.puffs.instanceMatrix.needsUpdate = true

    this.trails.forEach((tr, h) => {
      tr.on += (strength - tr.on) * (1 - Math.exp(-(strength > tr.on ? 4 : 7) * dt))
      const show = tr.on > 0.02
      tr.mesh.visible = show
      if (!show) {
        tr.fresh = true
        return
      }
      const P = tr.pts, hand = hands[h]
      if (tr.fresh) {
        for (const p of P) p.copy(hand)
        tr.fresh = false
      }
      // the head follows the hand; each point eases after the one before, so length grows with speed
      P[0].copy(hand)
      const k = 1 - Math.exp(-210 * dt)
      for (let i = TRAIL - 1; i > 0; i--) P[i].lerp(P[i - 1], k)
      for (let i = 0; i < TRAIL; i++) {
        _d.subVectors(P[Math.min(i + 1, TRAIL - 1)], P[Math.max(i - 1, 0)])
        _to.subVectors(camera.position, P[i])
        _side.crossVectors(_d, _to)
        const l = _side.length()
        const u = i / (TRAIL - 1), w = l > 1e-5 ? (0.017 * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.12))) / l : 0
        tr.pos.setXYZ(i * 2, P[i].x + _side.x * w, P[i].y + _side.y * w, P[i].z + _side.z * w)
        tr.pos.setXYZ(i * 2 + 1, P[i].x - _side.x * w, P[i].y - _side.y * w, P[i].z - _side.z * w)
        const a = tr.on * (1 - u) * 0.6
        tr.fade.setX(i * 2, a)
        tr.fade.setX(i * 2 + 1, a)
      }
      tr.pos.needsUpdate = tr.fade.needsUpdate = true
    })
  }
}
