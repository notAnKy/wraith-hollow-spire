import * as THREE from 'three/webgpu'
import { uv, vec2, vec3, float, step, fract, length, positionGeometry, normalView, positionView, normalize, abs, dot, pow, smoothstep, uniform } from 'three/tsl'

// The signal: Wraith's own mark, the three-bladed W of the logo, printed in red on the night over the
// place that needs him, on a thin beam rising from the street. The beam shows down the canyons, the
// mark over the roofs.

const HEIGHT = 238 // clear of every roof, so it stands against the sky
const SIZE = 0.36 // of the distance to it: as big from far away as from close by
const W = [[66.6, 108.5], [137.7, 396.8], [187.8, 394.2], [215.2, 326.5], [227.1, 392.1], [277.1, 389.5], [416.8, 90.1], [348.6, 142.1], [268.5, 311.1], [233.7, 167.8], [164.9, 316.6], [123.4, 153.9]]

export class Signal {
  constructor(scene) {
    this.group = new THREE.Group()
    this.group.visible = false
    scene.add(this.group)

    const red = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false })
    this.glow = uniform(1)
    red.colorNode = vec3(2.1, 0.02, 0.16).mul(this.glow)
    const shape = new THREE.Shape(W.map(([x, y]) => new THREE.Vector2((x - 241.7) / 306, (243.5 - y) / 306)))
    this.mark = new THREE.Group()
    this.mark.position.y = HEIGHT
    const w = new THREE.Mesh(new THREE.ShapeGeometry(shape), red)
    w.position.z = 0.03

    // a disc of printed dots behind it, thinning out toward the rim
    const dots = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false })
    const p = uv().sub(0.5).mul(2), r = length(p)
    const grid = p.mul(15)
    dots.maskNode = step(length(fract(vec2(grid.x.add(grid.y), grid.x.sub(grid.y))).sub(0.5)), float(0.42).mul(smoothstep(1.0, 0.3, r))).greaterThan(0.5)
    dots.colorNode = vec3(0.62, 0.012, 0.14).mul(this.glow)
    this.mark.add(w, new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), dots))

    const beam = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })
    const t = positionGeometry.y.div(HEIGHT)
    const core = pow(abs(dot(normalize(normalView), normalize(positionView))), 1.5)
    beam.colorNode = vec3(1.0, 0.025, 0.12).mul(core).mul(smoothstep(0.86, 0.5, t)).mul(1.5).mul(this.glow)
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(5, 1.3, HEIGHT, 16, 1, true).translate(0, HEIGHT / 2, 0), beam)
    this.group.add(this.mark, this.beam)
    this.on = false
    this.size = 0
    this.age = 0
  }

  light(x, z) {
    this.group.position.set(x, 0, z)
    this.group.visible = this.on = true
    this.size = 0
    this.age = 0
  }

  // now: gone at once; otherwise it closes up
  out(now) {
    this.on = false
    if (now) this.group.visible = false
  }

  update(dt, camera, calm) {
    if (!this.group.visible) return
    this.age += dt
    this.size += ((this.on ? 1 : 0) - this.size) * (1 - Math.exp(-(this.on ? 5 : 9) * dt))
    if (!this.on && this.size < 0.02) {
      this.group.visible = false
      return
    }
    // it breathes, slowly
    this.glow.value = calm ? 1 : 0.86 + 0.14 * Math.sin(this.age * 2.4)
    const dx = camera.position.x - this.group.position.x, dz = camera.position.z - this.group.position.z
    const far = Math.hypot(dx, dz, camera.position.y - HEIGHT)
    this.mark.scale.setScalar(Math.min(150, Math.max(46, far * SIZE)) * Math.max(0.001, this.size))
    this.mark.rotation.y = Math.atan2(dx, dz)
    this.beam.scale.set(this.size, 1, this.size)
  }
}
