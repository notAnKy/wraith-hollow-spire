import * as THREE from 'three/webgpu'
import {
  Fn, vec3, vec2, float, mix, smoothstep, exp, abs, max, pow, dot, normalize, step, fract, sin, floor,
  positionWorld, cameraPosition, positionLocal, time, mx_fractal_noise_float, fog, clamp, oneMinus, length,
} from 'three/tsl'

// The plain night gradient (linear HDR). Fog uses this so distant towers dissolve into the sky behind them.
export const skyColor = Fn(([d]) => {
  const y = d.y
  // neon night: deep violet overhead, the city's magenta-red glow on the haze down low
  const zen = vec3(0.006, 0.004, 0.025)
  const mid = vec3(0.04, 0.012, 0.09)
  const hor = vec3(0.4, 0.05, 0.22)
  const low = vec3(0.1, 0.02, 0.08)
  const up = mix(mix(hor, mid, smoothstep(0.0, 0.2, y)), zen, smoothstep(0.2, 0.8, y))
  const down = mix(hor, low, smoothstep(0.0, -0.15, y))
  const c = mix(down, up, step(0.0, y))
  return c.add(vec3(1.0, 0.12, 0.35).mul(exp(abs(y).mul(-22.0))).mul(0.4))
})

const h21 = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453))

export function makeSky() {
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false })
  mat.colorNode = Fn(() => {
    const d = normalize(positionLocal)
    const c = skyColor(d).toVar()

    // sparse stars, high up only
    const sp = d.xz.div(d.y.add(0.25)).mul(140.0)
    c.addAssign(vec3(0.6, 0.55, 0.8).mul(step(0.9965, h21(floor(sp)))).mul(smoothstep(0.15, 0.5, d.y)).mul(0.6))

    // moon and halo
    const md = normalize(vec3(-0.45, 0.42, -0.78))
    const m = dot(d, md)
    c.addAssign(vec3(0.75, 0.72, 0.95).mul(smoothstep(0.99935, 0.9996, m)).mul(6.0))
    c.addAssign(vec3(0.25, 0.2, 0.45).mul(pow(max(m, 0.0), 180.0)).mul(0.6))

    // a low cloud deck lit from underneath by the city
    const cp = d.xz.div(d.y.add(0.08)).mul(0.9).add(vec2(time.mul(0.012), time.mul(0.004)))
    const cl = smoothstep(0.0, 0.45, mx_fractal_noise_float(cp, 3, 2.0, 0.5).mul(0.5).add(0.1))
    const under = exp(d.y.mul(-6.0))
    const lit = mix(vec3(0.03, 0.01, 0.07), vec3(0.5, 0.06, 0.25), under)
    const cloudMask = cl.mul(smoothstep(0.0, 0.05, d.y)).mul(0.85)
    c.assign(mix(c, lit, cloudMask))
    c.addAssign(vec3(0.35, 0.3, 0.55).mul(pow(max(m, 0.0), 40.0)).mul(cloudMask).mul(0.4))
    return c
  })()
  // Beyond the furthest skyline block, and drawn after the city: only the sky that shows gets shaded.
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2800, 32, 16), mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 50
  return mesh
}

// Distance fog that matches the sky, plus a glowing haze that pools in the street canyons.
export function makeFog() {
  const toPix = positionWorld.sub(cameraPosition)
  const dist = length(toPix)
  const dir = toPix.div(dist)
  const far = oneMinus(exp(dist.mul(-0.0028))) // aerial perspective: distant blocks go soft and blue
  const haze = exp(max(positionWorld.y, 0.0).div(-16.0)).mul(oneMinus(exp(dist.mul(-0.01)))).mul(0.5)
  const amount = clamp(far.add(haze.mul(oneMinus(far))), 0.0, 1.0)
  const color = mix(skyColor(dir), vec3(0.16, 0.015, 0.1), haze.div(far.add(haze).add(1e-4)))
  return fog(color, amount)
}
