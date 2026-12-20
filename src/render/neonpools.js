import * as THREE from 'three/webgpu'
import { attribute, positionGeometry, cameraPosition, vec3, vec2, float, normalize, smoothstep, sin, abs, fract, dot, length, max } from 'three/tsl'

// Painted neon on wet ground: under every sign, a pool of its colour on the street, stretched
// toward the viewer in streaks the way wet asphalt smears a light. A painted decal, not a
// ray-traced reflection, so it stays cheap and stays in the comic style.
export function buildNeonPools(sources) {
  const list = sources.filter((s) => s.sign && s.p.y < 45)
  const n = list.length
  const center = new Float32Array(n * 3)
  const color = new Float32Array(n * 3)
  const size = new Float32Array(n * 2)
  list.forEach((s, i) => {
    // the pool lies on the ground in front of the sign
    center.set([s.p.x, 0.04, s.p.z], i * 3)
    const c = s.color
    color.set([c.r, c.g, c.b], i * 3)
    // higher signs throw a longer, fainter smear
    size.set([3.2 + Math.min(s.p.y, 30) * 0.08, 7 + Math.min(s.p.y, 30) * 0.35], i * 2)
  })
  const plane = new THREE.PlaneGeometry(1, 1)
  const geo = new THREE.InstancedBufferGeometry()
  geo.index = plane.index
  geo.setAttribute('position', plane.attributes.position)
  geo.setAttribute('uv', plane.attributes.uv)
  geo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(center, 3))
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(color, 3))
  geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 2))
  geo.instanceCount = n

  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  const c0 = attribute('aCenter', 'vec3')
  const sz = attribute('aSize', 'vec2')
  // lay the quad flat and turn its long axis toward the camera
  const toCam = normalize(cameraPosition.xz.sub(c0.xz).add(vec2(1e-4, 0)))
  const sideways = vec2(toCam.y.negate(), toCam.x)
  const lx = positionGeometry.x
  const lz = positionGeometry.y // PlaneGeometry is built in XY
  const flat = sideways.mul(lx.mul(sz.x)).add(toCam.mul(lz.add(0.35).mul(sz.y)))
  mat.positionNode = vec3(c0.x.add(flat.x), c0.y, c0.z.add(flat.y))

  // brightest at the foot of the sign, fading and breaking into streaks toward the viewer
  const across = lx.mul(2.0)
  const along = lz.add(0.5)
  const body = max(float(1).sub(across.mul(across)), 0.0).pow(1.5).mul(smoothstep(1.0, 0.05, along)).mul(smoothstep(0.0, 0.08, along))
  const seed = dot(c0.xz, vec2(0.37, 0.61))
  const streaks = sin(across.mul(23.0).add(seed)).mul(0.5).add(0.5).pow(3.0).mul(0.7).add(0.3)
  const broken = smoothstep(0.25, 0.75, fract(sin(along.mul(40.0).add(seed).add(across.mul(7.0))).mul(43758.5))).mul(0.35).add(0.65)
  // fade out with distance so far streets don't turn into glowing smears
  const dist = length(cameraPosition.xz.sub(c0.xz))
  const fade = smoothstep(220.0, 60.0, dist)
  mat.colorNode = attribute('aColor', 'vec3').mul(body).mul(streaks).mul(broken).mul(fade).mul(0.55)

  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  return { mesh, count: n }
}
