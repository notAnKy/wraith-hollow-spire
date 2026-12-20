import * as THREE from 'three/webgpu'
import { attribute, uniform, vec3, float, mod, normalize, length, clamp, smoothstep, time, positionGeometry } from 'three/tsl'

const COUNT = 6000
const BOX = new THREE.Vector3(70, 50, 70)
const FALL = 34
const WIND = 7 // the rain leans, like the painted streaks in comic panels

// Painted rain: fine, long, slanted streaks in a box that follows the camera. Most are a faint
// violet-white; some catch the neon and run pink or cyan. Each streak lies along the rain's
// motion relative to Wraith, so at speed it rakes past almost sideways.
export function makeRain() {
  const seeds = new Float32Array(COUNT * 2 * 3)
  const ends = new Float32Array(COUNT * 2)
  const tints = new Float32Array(COUNT * 2 * 3)
  for (let i = 0; i < COUNT; i++) {
    const s = [Math.random(), Math.random(), Math.random()]
    const r = Math.random()
    const tint = r < 0.18 ? [1.0, 0.35, 0.7] : r < 0.27 ? [0.4, 0.9, 1.0] : [0.62, 0.58, 0.85]
    const bright = 0.5 + Math.random() * 0.8
    for (let e = 0; e < 2; e++) {
      seeds.set(s, (i * 2 + e) * 3)
      tints.set(tint.map((v) => v * bright), (i * 2 + e) * 3)
      ends[i * 2 + e] = e
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
  geo.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1))
  geo.setAttribute('aTint', new THREE.BufferAttribute(tints, 3))

  const uCam = uniform(new THREE.Vector3())
  const uVel = uniform(new THREE.Vector3())
  const box = vec3(BOX.x, BOX.y, BOX.z)
  const seed = positionGeometry
  const end = attribute('aEnd', 'float')

  const speed = seed.x.mul(0.3).add(0.85)
  const fall = vec3(time.mul(WIND), time.mul(-FALL).mul(speed), 0.0)
  const rel = mod(seed.mul(box).add(fall).sub(uCam), box).sub(box.mul(0.5))
  const motion = vec3(WIND, -FALL, 0.0).sub(uVel)
  const len = clamp(length(motion).mul(0.06), 1.2, 6.0)
  const world = uCam.add(rel).sub(normalize(motion).mul(len).mul(end))
  const d = length(rel)
  // dense close to the camera, thinning into the distance; the tail of each streak fades
  const alpha = float(1).sub(smoothstep(8.0, 34.0, d)).mul(smoothstep(0.8, 2.5, d)).mul(float(1).sub(end.mul(0.9)))

  const mat = new THREE.LineBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  mat.positionNode = world
  mat.colorNode = attribute('aTint', 'vec3').mul(alpha).mul(0.32)

  const mesh = new THREE.LineSegments(geo, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 10
  return {
    mesh,
    update(camPos, vel) {
      uCam.value.copy(camPos)
      if (vel) uVel.value.copy(vel)
    },
  }
}
