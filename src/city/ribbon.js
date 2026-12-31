import * as THREE from 'three/webgpu'
import { attribute, vec3 } from 'three/tsl'

// The thin line of light behind whatever is being chased, so the eye finds it from the rooftops.

const N = 24
const GAP = 1.1 // metres between points
const SHY = [7, 26] // metres from the camera: nothing nearer than the first, full width past the second
const _d = new THREE.Vector3()
const _side = new THREE.Vector3()
const _to = new THREE.Vector3()

export class Ribbon {
  constructor(scene) {
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })
    mat.colorNode = vec3(0.12, 2.6, 2.1)
    mat.opacityNode = attribute('k', 'float')
    const g = new THREE.BufferGeometry()
    this.pos = new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage)
    const fade = new Float32Array(N * 2)
    for (let i = 0; i < N; i++) fade[i * 2] = fade[i * 2 + 1] = (1 - i / (N - 1)) * 0.6
    g.setAttribute('position', this.pos)
    g.setAttribute('k', new THREE.BufferAttribute(fade, 1))
    const idx = []
    for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    g.setIndex(idx)
    this.mesh = new THREE.Mesh(g, mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 54
    this.mesh.visible = false
    scene.add(this.mesh)
    this.pts = Array.from({ length: N }, () => new THREE.Vector3())
  }

  start(at) {
    for (const p of this.pts) p.copy(at)
    this.mesh.visible = true
  }

  hide() {
    this.mesh.visible = false
  }

  update(camera, at, width) {
    const P = this.pts
    P[0].copy(at)
    if (P[1].distanceTo(at) > GAP) {
      P.splice(1, 0, P.pop().copy(at))
    }
    for (let i = 0; i < N; i++) {
      _d.subVectors(P[Math.min(i + 1, N - 1)], P[Math.max(i - 1, 0)])
      _to.subVectors(camera.position, P[i])
      _side.crossVectors(_d, _to)
      const l = _side.length(), near = Math.min(1, Math.max(0, (_to.length() - SHY[0]) / (SHY[1] - SHY[0])))
      const w = l > 1e-5 ? (width * near * (1 - (i / (N - 1)) * 0.7)) / l : 0
      this.pos.setXYZ(i * 2, P[i].x + _side.x * w, P[i].y + _side.y * w, P[i].z + _side.z * w)
      this.pos.setXYZ(i * 2 + 1, P[i].x - _side.x * w, P[i].y - _side.y * w, P[i].z - _side.z * w)
    }
    this.pos.needsUpdate = true
  }
}
