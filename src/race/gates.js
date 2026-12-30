import * as THREE from 'three/webgpu'
import { uniform, vec3, uv, float, step, fract, screenCoordinate, vec2, length, smoothstep, positionWorld, cameraPosition } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// The gates: three red crescent blades turning round an open middle, Wraith's own emblem made big.
// Only the one you're flying at and the one after it are ever drawn, plus the burst of the last one.

export const GATE_R = 7.4

// one blade: the sliver between two circles, tapering to a point at both ends
function blades(count, r, thick, arc) {
  const parts = []
  for (let k = 0; k < count; k++) {
    const mid = (k / count) * Math.PI * 2 + Math.PI / 2
    const outer = [], inner = []
    const n = 22
    for (let i = 0; i <= n; i++) {
      const u = i / n, a = mid + (u - 0.5) * arc
      const t = thick * Math.pow(Math.sin(Math.PI * u), 0.8)
      outer.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r))
      inner.push(new THREE.Vector2(Math.cos(a) * (r - t), Math.sin(a) * (r - t)))
    }
    parts.push(new THREE.ExtrudeGeometry(new THREE.Shape([...outer, ...inner.reverse().slice(1, -1)]), { depth: 0.3, bevelEnabled: false }).translate(0, 0, -0.15))
  }
  return mergeGeometries(parts)
}

const RED = new THREE.Color(1.9, 0.012, 0.13)
const NEXT = new THREE.Color(0.5, 0.14, 0.42)
const GOLD = new THREE.Color(2.6, 1.35, 0.25)

export class Gates {
  constructor(scene) {
    this.group = new THREE.Group()
    scene.add(this.group)
    const geo = blades(3, GATE_R + 0.6, 0.85, Math.PI * 0.6)
    const small = blades(3, GATE_R - 0.55, 0.32, Math.PI * 0.42).rotateZ(Math.PI / 3)
    const make = () => {
      const color = uniform(new THREE.Color())
      const mat = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide })
      mat.colorNode = vec3(color)
      const wide = smoothstep(1.5, 7.0, length(cameraPosition.sub(positionWorld)))
      mat.maskNode = step(length(fract(screenCoordinate.xy.div(6)).sub(vec2(0.5))), wide.mul(0.8)).greaterThan(0.5)
      const g = new THREE.Group(), a = new THREE.Mesh(geo, mat), b = new THREE.Mesh(small, mat)
      g.add(a, b)
      this.group.add(g)
      return { g, a, b, color, size: 0 }
    }
    this.now = make()
    this.next = make()

    // the burst: the ring you just flew through, blown outward and broken into printed dots
    const t = (this.t = uniform(1))
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })
    const near = smoothstep(5.0, 16.0, length(cameraPosition.sub(positionWorld))) // nothing sweeps over the lens
    const d = length(uv().sub(0.5).mul(2))
    const dots = step(length(fract(screenCoordinate.xy.div(7)).sub(vec2(0.5))), float(0.75).mul(t.oneMinus()).mul(near))
    m.opacityNode = step(d, 1).mul(step(float(0.86).add(t.mul(0.1)), d)).mul(dots)
    this.burstColor = uniform(new THREE.Color())
    m.colorNode = vec3(this.burstColor)
    this.burst = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)
    this.burst.renderOrder = 58
    this.group.add(this.burst)
    this.age = 9
    this.clock = 0
  }

  // everything drawn at once, so its shaders are built while loading
  showAll(on) {
    this.group.visible = on
    this.now.g.visible = this.next.g.visible = this.burst.visible = on
  }

  // gates: [{ pos, quat }], i: the one to fly through now
  set(gates, i) {
    this.group.visible = true
    this.put(this.now, gates[i], i === gates.length - 1 ? GOLD : RED)
    this.put(this.next, gates[i + 1], NEXT)
    this.now.size = 0.55
  }

  put(slot, gate, color) {
    slot.g.visible = !!gate
    if (!gate) return
    slot.g.position.copy(gate.pos)
    slot.g.quaternion.copy(gate.quat)
    slot.color.value.copy(color)
    slot.size = 1
  }

  pass(gate, last) {
    this.age = 0
    this.burst.visible = true
    this.burst.position.copy(gate.pos)
    this.burst.quaternion.copy(gate.quat)
    this.burstColor.value.copy(last ? GOLD : RED)
  }

  update(dt, calm) {
    if (!this.group.visible) return
    this.clock += dt
    const spin = calm ? 0.15 : 0.7
    for (const s of [this.now, this.next]) {
      s.size += (1 - s.size) * (1 - Math.exp(-9 * dt))
      s.g.scale.setScalar(s.size)
      s.a.rotation.z = this.clock * spin
      s.b.rotation.z = -this.clock * spin * 1.6
    }
    this.age += dt
    const u = Math.min(1, this.age / 0.5)
    this.burst.visible = u < 1
    this.t.value = u
    this.burst.scale.setScalar((GATE_R + 0.6) * (1 + (1 - (1 - u) ** 3) * 0.9))
  }

  hide() {
    this.group.visible = false
  }
}
