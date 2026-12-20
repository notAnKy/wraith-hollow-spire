import * as THREE from 'three/webgpu'
import { positionWorld, cameraPosition, vec2, vec3, float, sin, fract, floor, dot, abs, max, min, step, smoothstep, mix, length, fwidth, time } from 'three/tsl'
import { ISLAND, FAR, WATER } from '../world/extent.js'

// The river round the island, drawn like the city: a dark violet surface, wave crests drawn as
// drifting ink strokes, a scatter of neon glints, foam where it slaps the quays, and the horizon
// glow taking over in the distance. Unlit: it carries its own light.
const h21 = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453))
const inkLines = (x) => {
  const w = fwidth(x).max(1e-4)
  const d = abs(fract(x.add(0.5)).sub(0.5))
  return float(1).sub(smoothstep(w.mul(0.6), w.mul(1.6), d)).mul(float(1).sub(smoothstep(0.12, 0.35, w)))
}

export function makeWater() {
  const m = new THREE.MeshBasicNodeMaterial()
  m.lights = false
  const wp = positionWorld
  const t = time
  const base = vec3(0.022, 0.026, 0.07)
  // wave crests: long wavy strokes drifting slowly, broken into dashes
  const k = wp.z.mul(0.21).add(sin(wp.x.mul(0.045).add(t.mul(0.32))).mul(2.4)).add(sin(wp.x.mul(0.011).sub(t.mul(0.18))).mul(4.0))
  // short broken strokes, one direction only: drawn chop, not a grid
  const dash = step(0.62, fract(wp.x.mul(0.09).add(h21(vec2(floor(k), 3.0)).mul(7.0))))
  const strokes = inkLines(k).mul(dash)
  // neon glints: little flecks that wink with the swell, magenta and teal
  // small flat dashes of light, few and far between
  const gp = wp.xz.mul(vec2(0.22, 0.6))
  const cell = floor(gp)
  const g = h21(cell)
  const lp = fract(gp)
  const glint = step(0.992, g).mul(step(abs(lp.x.sub(0.5)), 0.3)).mul(step(abs(lp.y.sub(0.5)), 0.06)).mul(sin(t.mul(2.0).add(g.mul(40.0))).mul(0.5).add(0.5))
  const glintCol = mix(vec3(2.4, 0.3, 1.2), vec3(0.3, 1.8, 2.2), step(0.5, fract(g.mul(17.0))))
  // foam against the stone of the island and the far shores
  const edge = max(abs(wp.x), abs(wp.z))
  const dShore = min(abs(edge.sub(ISLAND + 1.2)), abs(edge.sub(FAR)))
  const foam = float(1).sub(smoothstep(0.0, 2.8, dShore)).mul(step(0.4, fract(wp.x.mul(0.3).add(wp.z.mul(0.3)).add(sin(t.mul(0.9)).mul(0.3)))))
  // far away the river takes on the horizon's glow
  const dist = length(wp.xz.sub(cameraPosition.xz))
  const hor = smoothstep(120.0, 900.0, dist)
  let col = mix(base, vec3(0.16, 0.04, 0.15), hor.mul(0.75))
  col = col.add(vec3(0.12, 0.11, 0.24).mul(strokes).mul(float(1).sub(hor)))
  col = mix(col, vec3(0.75, 0.72, 0.85), foam.mul(0.7))
  m.colorNode = col.add(glintCol.mul(glint).mul(float(1).sub(hor.mul(0.7))))
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), m)
  mesh.position.y = WATER
  mesh.frustumCulled = false
  // drawn after the city (before the sky), so its shader only runs where the river actually shows
  mesh.renderOrder = 40
  return mesh
}
