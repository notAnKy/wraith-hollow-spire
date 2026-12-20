import * as THREE from 'three/webgpu'
import { positionGeometry, normalView, positionView, normalize, abs, dot, pow, float, vec3, smoothstep } from 'three/tsl'

const LEN = 420

// Searchlights on the tallest towers, sweeping the cloud deck.
export function makeBeams(boxes) {
  const tops = boxes
    .filter((b) => b.kind === 'tower' && Math.hypot((b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2) > 40)
    .sort((a, b) => b.max[1] - a.max[1])
  const picks = []
  for (const b of tops) {
    const c = new THREE.Vector3((b.min[0] + b.max[0]) / 2, b.max[1], (b.min[2] + b.max[2]) / 2)
    if (picks.every((p) => p.distanceTo(c) > 120)) picks.push(c)
    if (picks.length === 4) break
  }

  const geo = new THREE.CylinderGeometry(16, 0.6, LEN, 24, 1, true).translate(0, LEN / 2, 0)
  const group = new THREE.Group()
  const beams = picks.map((p, i) => {
    const mat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
    const t = positionGeometry.y.div(LEN)
    const core = pow(abs(dot(normalize(normalView), normalize(positionView))), 1.5)
    const fade = float(1).sub(t).pow(2).mul(smoothstep(0.0, 0.04, t))
    const color = i % 2 ? vec3(1.0, 0.09, 0.4) : vec3(0.4, 0.47, 1.0)
    mat.colorNode = color.mul(core).mul(fade).mul(0.22)
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.copy(p)
    mesh.frustumCulled = false
    group.add(mesh)
    return { mesh, phase: i * 1.7, rate: 0.12 + i * 0.03 }
  })

  const e = new THREE.Euler(0, 0, 0, 'YXZ')
  return {
    group,
    update(time) {
      for (const b of beams) {
        e.set(0.35 + 0.15 * Math.sin(time * b.rate * 1.3 + b.phase), time * b.rate + b.phase, 0)
        b.mesh.quaternion.setFromEuler(e)
      }
    },
  }
}
