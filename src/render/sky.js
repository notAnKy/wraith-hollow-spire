import * as THREE from 'three/webgpu'
import {
  Fn, vec3, vec2, float, mix, smoothstep, exp, abs, max, pow, dot, normalize, step, fract, sin, floor,
  positionWorld, cameraPosition, positionLocal, time, mx_fractal_noise_float, fog, clamp, oneMinus, length, acos, cross,
} from 'three/tsl'

// The plain night gradient (linear HDR). Fog uses this so distant towers dissolve into the sky behind them.
export const skyColor = Fn(([d]) => {
  const y = d.y
  // neon night: deep violet overhead, the city's magenta-red glow on the haze down low
  const zen = vec3(0.006, 0.004, 0.025)
  const mid = vec3(0.035, 0.012, 0.1)
  // two moods in one sky: ember where the moon came up, electric violet and rose behind you
  const warm = smoothstep(-0.2, 1.0, dot(normalize(d.xz.add(1e-4)), vec2(-0.6, -0.8)))
  const hor = mix(vec3(0.13, 0.045, 0.36), vec3(0.75, 0.13, 0.13), warm)
  const low = mix(vec3(0.035, 0.02, 0.13), vec3(0.14, 0.025, 0.1), warm)
  const up = mix(mix(hor, mid, smoothstep(0.0, 0.2, y)), zen, smoothstep(0.2, 0.8, y))
  const down = mix(hor, low, smoothstep(0.0, -0.09, y))
  const c = mix(down, up, step(0.0, y))
  return c.add(mix(vec3(1.0, 0.16, 0.5), vec3(1.6, 0.42, 0.14), warm).mul(exp(abs(y).mul(-22.0))).mul(0.4))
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

    // a huge harvest moon, drawn: flat tone, a few flat craters, rings of light stepping out from it
    const md = normalize(vec3(-0.56, 0.3, -0.72))
    const m = dot(d, md)
    const ang = acos(clamp(m, -1.0, 1.0)) // radians from its middle
    const R = 0.098
    const sideways = normalize(cross(md, vec3(0, 1, 0)))
    const mp = vec2(dot(d, sideways), dot(d, cross(sideways, md))).div(R)
    const crater = (x, y, r) => step(length(mp.sub(vec2(x, y))), r)
    const spots = max(max(crater(-0.42, 0.44, 0.3), crater(-0.12, 0.2, 0.22)), max(crater(0.5, -0.42, 0.24), max(crater(0.62, 0.2, 0.09), crater(-0.3, -0.62, 0.11))))
    const shadeSide = step(1.0, length(mp.sub(vec2(-0.34, 0.26)))).mul(0.3)
    const face = mix(vec3(1.02, 0.7, 0.4), vec3(0.66, 0.36, 0.2), spots).mul(float(1).sub(shadeSide))
    const disc = float(1).sub(smoothstep(R - 0.0012, R + 0.0012, ang))
    const rings = step(ang, R * 1.35).mul(0.16).add(step(ang, R * 1.95).mul(0.1)).add(step(ang, R * 2.9).mul(0.06))
    c.addAssign(vec3(1.0, 0.34, 0.24).mul(rings).mul(float(1).sub(disc)))
    c.assign(mix(c, face, disc))

    // clouds cut from flat shapes: a dark body, a lit belly, a bright edge toward the moon
    const cp = d.xz.div(d.y.add(0.1)).mul(vec2(0.8, 1.5)).add(vec2(time.mul(0.01), time.mul(0.003)))
    const n = mx_fractal_noise_float(cp, 3, 2.0, 0.5).mul(0.5).add(0.1)
    const body = smoothstep(0.1, 0.115, n)
    const deep = smoothstep(0.24, 0.255, n)
    const under = exp(d.y.mul(-5.0))
    const near = smoothstep(0.55, 1.0, m)
    const lip = mix(vec3(0.1, 0.035, 0.24), vec3(0.5, 0.1, 0.36), under).add(vec3(0.9, 0.4, 0.22).mul(near).mul(0.7))
    const belly = mix(vec3(0.022, 0.01, 0.07), vec3(0.26, 0.03, 0.2), under)
    const cloud = mix(lip, belly, deep)
    c.assign(mix(c, cloud, body.mul(smoothstep(0.015, 0.09, d.y)).mul(float(1).sub(smoothstep(0.55, 0.85, d.y))).mul(0.94)))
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
  const color = mix(skyColor(dir), vec3(0.13, 0.018, 0.15), haze.div(far.add(haze).add(1e-4)))
  return fog(color, amount)
}
