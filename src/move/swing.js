import * as THREE from 'three/webgpu'
import { raycast } from '../world/collide.js'

// The web-swing, after earthtojake/swingverse (MIT): src/game/motion/strand.js and hooks.js.
// Two ideas carry the feel:
//  1. The grip is not what the crosshair touches. It is the best point on a nearby wall for a
//     pendulum: some way ahead (further the faster you go), a little to one side (alternating
//     hands), well above you.
//  2. The line is a one-way rope. It only ever pulls, only when taut, and only enough to keep you
//     on the sphere at the end of the tick, so speed carries round the arc instead of being
//     fought. The first pass under the grip gets help from the legs and a heavier drop.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const sq = (n) => n * n
const smooth = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

export const SWING = {
  gravity: 26, // snappy arcs; the flow limit, not gravity, decides top speed // floatier than a fall: hang time at the top of each swing
  heavy: 0.24, // extra weight on the drop, first pass only
  maxSpeed: 32, // a swing tops out here: speed is earned, not handed out
  minHold: 0.22, // holding E at least this long: letting go of E lets go of the line
}

const _axis = new THREE.Vector3()
const _tan = new THREE.Vector3()
const _dir = new THREE.Vector3()
const _o = new THREE.Vector3()
const _at = new THREE.Vector3()
const _fv = new THREE.Vector3()
const _rad = new THREE.Vector3()
const _seg = new THREE.Vector3()
const near = []
const pool = []
const cands = []

function local(world, x0, z0, x1, z1) {
  const q = world.query(x0, z0, x1, z1)
  near.length = 0
  for (const b of q) near.push(b)
  return near
}

// Height of the highest top surface below (x, y, z); the street is at 0.
export function groundBelow(world, x, y, z) {
  let top = 0
  for (const b of world.query(x - 0.2, z - 0.2, x + 0.2, z + 0.2)) {
    if (x < b.min[0] || x > b.max[0] || z < b.min[2] || z > b.max[2]) continue
    if (b.max[1] <= y + 0.5 && b.max[1] > top) top = b.max[1]
  }
  return top
}

function blockedIn(boxes, a, b) {
  _seg.subVectors(b, a)
  const len = _seg.length()
  if (len < 0.01) return false
  _seg.divideScalar(len)
  return !!raycast(boxes, a, _seg, len)
}

// Fly the first 1.3 s of a swing on this grip in coarse steps. A route that runs into something
// costs a lot (more the sooner it hits); one that loses ground or height costs a little.
function forecast(boxes, origin, vel, point, fx, fz, speed) {
  _at.copy(origin)
  _fv.copy(vel)
  const dt = 0.19
  const drive = dt * (speed < 20 ? 10 : 5)
  let cost = 0, released = false
  for (let i = 0; i < 7; i++) {
    _rad.subVectors(point, _at)
    const distance = _rad.length()
    if (distance < 3 || fx * _rad.x + fz * _rad.z < -8) released = true
    _fv.y -= SWING.gravity * dt
    if (!released) {
      _rad.multiplyScalar(1 / distance)
      _fv.x += drive * fx
      _fv.z += drive * fz
      const closing = _fv.dot(_rad)
      const reel = clamp(_rad.y * 2, 0, 1) * 10
      const bend = ((_fv.lengthSq() - closing * closing) * dt * 0.5) / distance
      _fv.addScaledVector(_rad, Math.min(i === 0 ? 12 : 30, Math.max(0, reel + bend - closing)))
    }
    _o.copy(_at).addScaledVector(_fv, dt)
    if (_o.y < 0.6 || blockedIn(boxes, _at, _o)) return cost + 15 * (1 - 0.114 * i)
    if (!released && (i === 1 || i === 3) && blockedIn(boxes, _o, point)) {
      cost += i === 1 ? 3 : 1.5
      released = true
    }
    _at.copy(_o)
  }
  const forward = (_at.x - origin.x) * fx + (_at.z - origin.z) * fz
  return cost + sq(Math.max(0, speed * 0.96 - forward) / 18) + sq(Math.max(0, origin.y - _at.y) / 7)
}

export function occluded(world, a, b) {
  _dir.subVectors(b, a)
  const len = _dir.length()
  if (len < 1) return false
  _dir.divideScalar(len)
  const boxes = local(world, Math.min(a.x, b.x) - 1, Math.min(a.z, b.z) - 1, Math.max(a.x, b.x) + 1, Math.max(a.z, b.z) + 1)
  return !!raycast(boxes, a, _dir, len - 0.6)
}

// Pick a grip. origin: the chest. dir: where the camera looks. vel: current velocity.
// side: the side to prefer (+1 / -1), the other hand from the last swing, so swings alternate
// down the street. avoid: the last grip.
export function pickAnchor(world, origin, dir, vel, side, avoid, out, sideWeight = 0.35) {
  const { x, y, z } = origin
  const travel = Math.hypot(vel.x, vel.z)
  const speed = Math.min(50, travel)
  const flat = Math.hypot(dir.x, dir.z)
  // aim along the camera, leaning toward the travel when moving fast
  let fx = flat > 0.001 ? dir.x / flat : 0
  let fz = flat > 0.001 ? dir.z / flat : -1
  if (travel > 8) {
    const k = smooth(travel, 8, 40) * 0.35
    fx = fx * (1 - k) + (vel.x / travel) * k
    fz = fz * (1 - k) + (vel.z / travel) * k
    const l = Math.hypot(fx, fz)
    fx /= l
    fz /= l
  }
  const pitch = clamp(dir.y + 0.07, -0.85, 0.85)
  // lower, nearer grips than before: shorter drops, so speed builds swing by swing
  const run = 18 + 0.47 * speed - 5 * pitch
  const width = 6 + 0.04 * speed - 2 * pitch
  const lift = 25 + 0.17 * speed + 14 * pitch
  const reach = 94 + speed * 0.36
  const floor = Math.max(-15, y + 5)
  cands.length = 0

  const offer = (ax, ay, az, nx, nz, penalty) => {
    const dx = ax - x, dy = ay - y, dz = az - z
    const ahead = dx * fx + dz * fz, across = dx * fz - dz * fx
    const d2 = dx * dx + dy * dy + dz * dz
    if (ahead < -9 || ay < floor || d2 < 49 || d2 > reach * reach) return
    let cost = penalty + sq((ahead - run) / 14) + sq((Math.abs(across) - width) / 11) +
      sq((dy - lift) / 22) + sq(Math.max(0, 24 - dy) / 9) +
      sq(Math.max(0, 7 - ahead) / 6) + sq(Math.max(0, 5 - Math.abs(across)) / 4) +
      sq(Math.max(0, Math.hypot(dx, dz) - dy * 1.1) / 16) +
      (across * side < 0 ? sideWeight : 0)
    if (avoid) cost += 3 * Math.max(0, 1 - (sq(ax - avoid.x) + sq(ay - avoid.y) + sq(az - avoid.z)) / 144)
    const c = (pool[cands.length] ??= { p: new THREE.Vector3(), n: new THREE.Vector3(), cost: 0 })
    c.p.set(ax + nx * 0.3, ay, az + nz * 0.3)
    c.n.set(nx, 0, nz)
    c.cost = cost
    cands.push(c)
  }

  const boxes = local(world, x - reach, z - reach, x + reach, z + reach).slice()
  for (const b of boxes) {
    if (b.kind === 'ground') continue
    const top = b.max[1], bottom = b.min[1]
    if (top < floor || top - bottom < 4) continue
    const w = b.max[0] - b.min[0], d = b.max[2] - b.min[2]
    if (Math.min(w, d) < 2) continue
    const lip = 0.08
    const h = Math.min(top - lip, Math.max(bottom + lip, y + lift))
    // the four upright faces: outward normal, centre, half length along the face
    const faces = [
      [1, 0, b.max[0], (b.min[2] + b.max[2]) / 2, d / 2],
      [-1, 0, b.min[0], (b.min[2] + b.max[2]) / 2, d / 2],
      [0, 1, (b.min[0] + b.max[0]) / 2, b.max[2], w / 2],
      [0, -1, (b.min[0] + b.max[0]) / 2, b.min[2], w / 2],
    ]
    for (const [nx, nz, cx, cz, half] of faces) {
      const gap = (x - cx) * nx + (z - cz) * nz
      if (gap <= 0 || gap > reach) continue
      const tx = -nz, tz = nx
      const along = (x - cx) * tx + (z - cz) * tz
      const aim = fx * tx + fz * tz
      const approach = -(fx * nx + fz * nz)
      // a wall square across the path is a last resort; walls along the street keep the swing going
      const blocks = approach > 0 && Math.abs(along + (gap * aim) / approach) < half + 0.5
      const penalty = (sq(Math.max(0, approach)) * 1.4 + (blocks ? 2.8 : 0)) * Math.min(1, (top - bottom) / 5, Math.max(0, top - y) / 9)
      const edge = Math.max(0, half - 0.04)
      const mid = along + aim * run, spread = width * Math.max(0.2, Math.abs(approach) < 0.2 ? 1 : approach)
      const us = [clamp(mid + spread, -edge, edge), clamp(mid - spread, -edge, edge), -edge, edge]
      for (const u of us) {
        const ax = cx + u * tx, az = cz + u * tz
        offer(ax, h, az, nx, nz, penalty)
        if (top - lip > h + 1 && top - y < reach) offer(ax, top - lip, az, nx, nz, penalty)
      }
    }
  }
  cands.sort((a, b) => a.cost - b.cost)
  // Of the cheapest few the hero can see, take the one whose swing flies best.
  let best = null, bestCost = Infinity
  for (let i = 0; i < Math.min(8, cands.length); i++) {
    const c = cands[i]
    if (c.cost >= bestCost) break
    _dir.subVectors(c.p, origin)
    const len = _dir.length()
    _dir.divideScalar(len)
    if (raycast(boxes, origin, _dir, len - 0.6)) continue
    const total = c.cost + forecast(boxes, origin, vel, c.p, fx, fz, speed)
    if (total < bestCost) {
      bestCost = total
      best = c
    }
  }
  if (!best || bestCost > 40) return null
  out.p.copy(best.p)
  out.aim.copy(best.p)
  out.n.copy(best.n)
  out.cost = bestCost
  return out
}

// A new line: g carries the swing's state.
export function attachSwing(g, origin, vel, course) {
  _axis.subVectors(g.t.aim, origin)
  g.length = _axis.length()
  g.course = course.clone()
  g.time = 0
  g.back = false
  g.slack = false
  g.loose = 0
  g.tension = 0
  g.peak = 0
  g.hand = _axis.x * course.z - _axis.z * course.x > 0 ? 1 : -1
}

// One tick on the line. heading: where the player wants to go (flat unit); steer 0..1;
// powered: holding forward. Returns false when the line has gone over the top and let go.
export function stepSwing(g, world, pos, v, origin, heading, steer, powered, pitch, dt, speedCap = SWING.maxSpeed) {
  g.time += dt
  const anchor = g.t.aim
  _axis.subVectors(anchor, origin)
  const dist = _axis.length()
  if (dist < 4) return false
  const ahead = _axis.dot(g.course)
  v.y -= SWING.gravity * dt

  // Level with the grip or above it: a slack line over the top, an ordinary pendulum again below.
  if (_axis.y < 0.95) {
    if (!g.slack) {
      g.slack = true
      g.loose = 0
    }
    g.loose += dt
    _axis.divideScalar(dist)
    const radial = v.dot(_axis)
    if (g.loose > 3 || (-_axis.y * dist > Math.max(8, 0.5 * g.length) && v.y > 0 && radial < 0)) return false
    const side = Math.max(0, v.lengthSq() - radial * radial)
    const radius = Math.sqrt(Math.max(0, g.length * g.length - side * dt * dt))
    const load = clamp((dist - radius) / dt - radial, 0, dt * Math.min(150, 84 + side / dist))
    v.addScaledVector(_axis, load)
    return true
  }
  g.slack = false
  // The legs and the drop help the first pass under the grip; a swing that has come back is a
  // plain pendulum kept alive by a small pump.
  if (!g.back && g.time > 0.35 && v.dot(g.course) < 0) g.back = true
  const help = g.back ? 0 : 1 - smooth(-ahead / dist, 0.38, 0.7)
  _axis.divideScalar(dist)
  const taut = smooth(g.time, 0.04, 0.16)
  const across = Math.hypot(v.x, v.z)

  _tan.copy(g.course).lerp(heading, steer)
  _tan.addScaledVector(_axis, -_tan.dot(_axis))
  _tan.multiplyScalar(1 / Math.max(0.48, _tan.length()))
  if (_tan.y < 0) _tan.y *= 0.3
  // the legs only get a swing going from near standstill; above a jog the drop does the work
  const power = (powered ? 3.5 : 2.5) + 10 * (1 - smooth(across, 10, powered ? 26 : 22))
  if (g.back) {
    const along = v.dot(_tan)
    v.addScaledVector(_tan, Math.sign(along) * 2.4 * smooth(Math.abs(along), 1, 6) * taut * dt)
  } else v.addScaledVector(_tan, power * help * taut * dt)

  // Keep daylight under the boots: near the street or a low roof, the line takes itself in.
  const lead = 0.52
  const surface = Math.max(groundBelow(world, pos.x + lead * v.x, pos.y + 10, pos.z + lead * v.z), groundBelow(world, pos.x, pos.y + 1, pos.z))
  const low = clamp((surface + 4.6 - pos.y - v.y * lead) / 5, 0, 1)
  const lift = smooth(_axis.y, 0.08, 0.58)
  const radial = v.dot(_axis)
  // A level approach rounds onto the arc rather than waiting for the slack: speed kept, heading drops.
  const speed = v.length()
  const side = Math.sqrt(Math.max(0, speed * speed - radial * radial))
  const down = smooth(side, 0.42 * speed, 0.7 * speed) * (1 - low)
  if (radial > 0 && speed > 6 && down > 0 && v.y < 0.25 * speed && ahead > 0) {
    const k = (1 - Math.exp(-dt * 9)) * down * taut
    v.addScaledVector(_axis, -radial * k)
    v.multiplyScalar(speed / Math.max(1, v.length()))
  }
  // heavier into the drop, lighter out of it
  const heavy = v.y < 0 ? SWING.heavy : -0.16 * smooth(v.y, 0, 9)
  v.y -= SWING.gravity * heavy * help * taut * dt * (1 - low)

  const drive = (powered ? 3.4 : 1.8) + Math.max(0, -pitch) * 13
  const takeUp = drive + (31 - drive) * low
  const reel = takeUp * lift * smooth(ahead, -12, 5) * taut
  g.length = Math.max(3, dist - 0.75, Math.min(g.length, dist) - reel * dt)

  // Solve the sphere at the end of this step: only the radial part may change, and only inward.
  const radial2 = v.dot(_axis)
  const side2 = Math.max(0, v.lengthSq() - radial2 * radial2)
  const radius = Math.sqrt(Math.max(0, g.length * g.length - side2 * dt * dt))
  const cap = Math.min(powered ? 175 : 150, 84 + side2 / dist)
  const load = clamp((dist - radius) / dt - radial2, 0, dt * cap) * taut
  v.addScaledVector(_axis, load)

  // Steering in the plane of the line: look or press where you want to go.
  if (steer > 0.05) {
    const x = heading.x * v.z - heading.z * v.x
    const limit = Math.max(0, v.dot(heading)) * 0.05 + 0.35
    if (Math.abs(x) > limit) {
      _tan.set(-heading.z, 0, heading.x)
      _tan.addScaledVector(_axis, -_tan.dot(_axis))
      const delta = (clamp(x, -limit, limit) - x) / Math.max(0.06, _tan.lengthSq())
      const held = smooth(v.dot(heading) / Math.max(1, Math.hypot(v.x, v.z)), 0.72, 0.96)
      const turn = (38 + 112 * held) * dt
      v.addScaledVector(_tan, clamp(delta, -turn, turn) * steer)
    }
  }
  // the speed limit on the line is the player's flow (player.js): earned by a clean chain
  const vl = v.length()
  if (vl > speedCap) v.multiplyScalar(Math.max(speedCap / vl, 1 - 0.9 * dt))
  const tension = clamp((load / dt + reel) * 0.022, 0, 1)
  g.tension += (tension - g.tension) * (1 - Math.exp(-dt * 14))
  g.peak = Math.max(g.tension, g.peak - dt * 1.4)
  return true
}

// Letting go. Best on a loaded upswing: paid in speed and turned a little upward. Early on the
// upswing it throws you forward, late it throws you up. Returns the release quality 0..1.
export function releaseSwing(g, v, manual) {
  const speed = v.length(), across = Math.hypot(v.x, v.z)
  if (speed < 1 || across < 3) return { quality: 0, turn: 0, boost: 0 }
  const angle = Math.atan2(v.y, across)
  const loaded = smooth(g.time, 0.1, 0.28) * smooth(Math.max(g.tension, g.peak), 0.08, 0.54) * smooth(speed, 13, 31) * smooth(across, 8, 19)
  const weight = loaded * smooth(angle, -0.22, 0.195)
  const timing = smooth(angle, 0.02, manual ? 0.2 : 0.34) * (1 - 0.45 * smooth(angle, 0.8, 1.2))
  const quality = loaded * timing * (manual ? 1 : 0.55)
  const rush = smooth(speed, 30, 45)
  const late = manual ? smooth(angle, 0.16, 0.42) : 0
  const limit = manual ? 0.99 - 0.246 * rush : 0.82 - 0.24 * rush
  const pull = weight * clamp((limit - angle) * 0.8, 0, (manual ? 0.04 + 0.29 * late : 0.09 + 0.135 * rush) + 0.028 * rush)
  const kick = quality * (manual ? (1 + 0.05 * Math.min(speed, 40)) * (1 - 0.6 * late) : 1.2 + 0.04 * Math.min(speed, 40)) * (1 - rush)
  const span = 0.145 + 0.032 * rush
  // a hand's release is paid out over the follow-through (followSwing); a line that lets go by
  // itself turns at once
  if (manual) return { quality, turn: pull, boost: Math.max(0, kick), span, t: 0 }
  if (kick > 0) v.multiplyScalar(1 + kick / speed)
  const c = Math.cos(pull), s = Math.sin(pull)
  const ac = Math.hypot(v.x, v.z)
  const scale = Math.max(0, c - (s * v.y) / ac)
  v.set(v.x * scale, v.y * c + ac * s, v.z * scale)
  return { quality, turn: 0, boost: 0 }
}

// One tick of a release's follow-through: the turn upward and the kick, eased out over the span
// (most of it early). Returns false once it's paid.
export function followSwing(fo, v, dt) {
  const a = 1 - fo.t / fo.span
  fo.t = Math.min(fo.span, fo.t + dt)
  const b = 1 - fo.t / fo.span
  const share = (a * a - b * b) * 1.5 - 0.5 * (a * a * a - b * b * b)
  const speed = v.length()
  if (fo.boost && speed > 1) v.multiplyScalar(1 + (fo.boost * share) / speed)
  const across = Math.hypot(v.x, v.z)
  if (across >= 3 && fo.turn) {
    const angle = fo.turn * share
    const c = Math.cos(angle), s = Math.sin(angle)
    const scale = Math.max(0, c - (s * v.y) / across)
    v.set(v.x * scale, v.y * c + across * s, v.z * scale)
  }
  return fo.t < fo.span && across >= 3
}
