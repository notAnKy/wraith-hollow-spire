import * as THREE from 'three/webgpu'
import { uv, vec2, vec3, float, step, fract, length, abs, max, sin, mix, smoothstep, select, frontFacing } from 'three/tsl'

// The torn pages: forty leaves of a comic, scattered over the city on roofs, over avenues and in quiet
// corners. Finding them opens the wardrobe (hero/looks.js). They are only drawn and counted while he
// roams, never in a race, and touching one never changes how he flies.

// Where they are. Every spot was checked to be free of walls. Saves remember them by their place in
// this list: never reorder it. If a building moves, move its page here.
const SPOTS = [
  [0, 228, 14], [-141.7, 110.3, 79.9], [-10.5, 99.2, -255.9], [-264.4, 103.6, 0.3], [171.8, 105.4, 44.5], [-92.6, 114, -5.3], [38.3, 150.8, 176.7],
  [259.9, 107, -42], [-45.2, 105.6, 133], [0, 37, 330], [-242, 35.5, 286], [198, 16.6, -198], [-198, 42.7, -330], [286, 14.4, 110],
  [110, 14.9, -286], [66, 46.2, 66], [154, 42.4, -88], [44, 20.3, -66], [-154, 38.9, -110], [176, 33.8, 242], [308.3, 82.1, -310],
  [76.7, 57.4, -172.7], [-357, 51.9, -179.7], [-96.6, 17.6, 264.8], [-346.6, 72.4, 139], [355.5, 52.5, -131.7], [346.2, 32, 357.9],
  [-98.7, 18, -175.7], [-52.1, 18.5, -80.6], [-170.5, 71.4, 176], [311.8, 30.3, 231.8], [-254.2, 21.6, -123.2], [-341.9, 25.8, -361.8],
  [98.7, 69.6, 5.7], [-75.7, 1.5, -358.9], [139.2, 1.5, 143.1], [-252, 1.5, 96.6], [120.4, 1.8, 347.6], [-11.6, 1.5, -40.1], [-261.8, 1.5, -232.9],
]
export const TOTAL = SPOTS.length
const REACH = 3.4 // metres from his chest
const REACH_AIR = 5 // the ones hanging over a street or off the Spire are passed at speed
const NEAR = 45 // beyond this they are drawn larger, so a page can be spotted from a few blocks away
const REST = 1.6 // seconds of standing still before the arrow shows the nearest one
const KEY = 'wraith.pages'

const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _e = new THREE.Euler()

// one sheet, a little curled
function sheet() {
  const g = new THREE.PlaneGeometry(1.4, 2, 6, 8), P = g.attributes.position
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i)
    P.setZ(i, 0.16 * Math.sin(x * 1.8 + y * 0.9) + 0.09 * y * y)
  }
  return g
}

// Drawn by the shader: three panels on old paper, torn along the bottom.
function sheetMaterial() {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false })
  const u = uv().x, v = uv().y
  const box = (x0, y0, x1, y1) => step(x0, u).mul(step(u, x1)).mul(step(y0, v)).mul(step(v, y1))
  const paper = vec3(1.12, 1.0, 0.8), black = vec3(0.025, 0.018, 0.04), red = vec3(1.5, 0.015, 0.09)
  // the top panel: a red moon over black roofs, its shade in printer's dots
  const night = box(0.09, 0.58, 0.91, 0.94)
  const moon = step(length(vec2(u.sub(0.66).mul(0.7), v.sub(0.8))), 0.085)
  const roofs = step(v, float(0.64).add(step(0.5, fract(u.mul(4.3))).mul(0.06)).add(step(0.62, fract(u.mul(2.7))).mul(0.05)))
  const dots = step(length(fract(vec2(u.mul(22), v.mul(31))).sub(0.5)), smoothstep(0.94, 0.62, v).mul(0.42))
  const top = mix(mix(mix(vec3(0.42, 0.1, 0.5), vec3(0.13, 0.04, 0.25), dots), red, moon), black, roofs)
  // below: speed lines, and a white slash on black
  const left = box(0.09, 0.2, 0.47, 0.54), right = box(0.53, 0.2, 0.91, 0.54)
  const rays = step(0.55, fract(u.mul(3).add(v.mul(17))))
  const cut = step(abs(u.sub(0.72).add(v.sub(0.37).mul(0.55))), 0.035)
  const front = mix(mix(mix(paper, top, night), mix(paper, black, rays), left), mix(black, red, cut), right)
  const lines = step(0.93, fract(v.mul(9))).mul(box(0.12, 0.12, 0.88, 0.9))
  m.colorNode = select(frontFacing, front, mix(paper.mul(0.82), vec3(0.4, 0.3, 0.36), lines.mul(0.5)))
  const tear = float(0.05).add(sin(u.mul(23)).mul(0.018)).add(sin(u.mul(61).add(1)).mul(0.012)).add(max(u.sub(0.72), 0).mul(0.45))
  m.maskNode = step(tear, v).greaterThan(0.5)
  return m
}

// a round of printed dots behind each sheet, so it reads against a lit wall
function haloMaterial() {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false })
  const p = uv().sub(0.5).mul(2), r = length(p), grid = p.mul(6)
  const cell = length(fract(vec2(grid.x.add(grid.y), grid.x.sub(grid.y))).sub(0.5))
  m.maskNode = step(cell, smoothstep(1.0, 0.3, r).mul(0.3)).greaterThan(0.5)
  m.colorNode = vec3(0.95, 0.5, 0.1)
  return m
}

export class Pages {
  // on: { found(count, i) }
  constructor(scene, player, on) {
    this.player = player
    this.on = on
    this.found = new Set(read())
    this.sheets = new THREE.InstancedMesh(sheet(), sheetMaterial(), TOTAL)
    this.halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.4, 3.4), haloMaterial(), TOTAL)
    this.group = new THREE.Group()
    this.group.add(this.halos, this.sheets)
    for (const m of [this.sheets, this.halos]) {
      m.frustumCulled = false
      for (let i = 0; i < TOTAL; i++) m.setMatrixAt(i, _m.makeScale(0, 0, 0))
    }
    scene.add(this.group)
    this.taken = null // the one flying into his hand: { i, t }
    this.still = 0
    this.aim = new THREE.Vector3()
    this.gap = Infinity // metres to the nearest
  }

  get count() {
    return this.found.size
  }

  // one physics step
  step(dt) {
    const p = this.player, x = p.pos.x, y = p.pos.y + 1, z = p.pos.z
    this.still = p.state === 'ground' && Math.hypot(p.vel.x, p.vel.z) < 0.4 ? this.still + dt : 0
    for (let i = 0; i < TOTAL; i++) {
      if (this.found.has(i)) continue
      const s = SPOTS[i], r = isAir(i) ? REACH_AIR : REACH
      if (Math.abs(s[0] - x) > r || Math.abs(s[2] - z) > r || Math.hypot(s[0] - x, s[1] - y, s[2] - z) > r) continue
      this.found.add(i)
      this.taken = { i, t: 0 }
      this.still = 0
      write(this.found)
      this.on.found(this.found.size, i)
    }
  }

  // every frame. show: false in a race
  update(dt, now, camera, calm, show) {
    this.group.visible = show && (this.count < TOTAL || !!this.taken)
    this.gap = Infinity
    if (!this.group.visible) return
    const c = camera.position, me = this.player.renderPos
    let best = -1
    for (let i = 0; i < TOTAL; i++) {
      const s = SPOTS[i], held = this.taken?.i === i
      if (this.found.has(i) && !held) {
        if (this.sheets.userData[i]) continue
        this.sheets.userData[i] = true // put away for good
        _m.makeScale(0, 0, 0)
        this.sheets.setMatrixAt(i, _m)
        this.halos.setMatrixAt(i, _m)
        continue
      }
      _p.set(s[0], s[1] + (calm ? 0 : Math.sin(now * 1.3 + i) * 0.22), s[2])
      let size = Math.min(3.4, Math.max(1, _p.distanceTo(c) / NEAR))
      if (held) {
        this.taken.t += dt * 2.6
        const k = Math.min(1, this.taken.t)
        _s.set(me.x, me.y + 1.2, me.z)
        _p.lerp(_s, k * k * (3 - 2 * k))
        size *= 1 - k * k
        if (k >= 1) this.taken = null
      } else {
        const d = Math.hypot(s[0] - me.x, s[1] - me.y - 1, s[2] - me.z)
        if (d < this.gap) {
          this.gap = d
          best = i
        }
      }
      // always face on enough to be read, swinging from side to side
      const spin = Math.atan2(c.x - _p.x, c.z - _p.z) + (calm ? 0.25 : Math.sin(now * 1.1 + i * 2.1) * 0.85)
      _q.setFromEuler(_e.set(calm ? 0 : Math.sin(now * 1.7 + i) * 0.18, spin, calm ? 0.06 : 0.1 * Math.sin(now * 1.1 + i * 3), 'YXZ'))
      this.sheets.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(size)))
      // the halo stands behind the sheet, seen from the camera
      _s.subVectors(_p, c).normalize()
      _p.addScaledVector(_s, 0.9 * size)
      this.halos.setMatrixAt(i, _m.compose(_p, camera.quaternion, _s.setScalar(size)))
    }
    if (best >= 0) this.aim.fromArray(SPOTS[best])
    this.sheets.instanceMatrix.needsUpdate = this.halos.instanceMatrix.needsUpdate = true
  }

  // while he stands still: the nearest page, for the arrow
  get target() {
    return this.still > REST && this.gap < Infinity ? this.aim : null
  }
}

const isAir = (i) => i === 0 || (i >= 9 && i <= 19)

function read() {
  try {
    const got = JSON.parse(localStorage.getItem(KEY)) ?? []
    return got.filter((i) => Number.isInteger(i) && i >= 0 && i < TOTAL)
  } catch {
    return []
  }
}
function write(found) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...found]))
  } catch {
    // storage full or blocked: it just isn't remembered
  }
}
