import * as THREE from 'three/webgpu'
import { POSES, POSE_NAMES } from './poses.js'

// The body as an actor: decides how Wraith carries himself in the air and moves him there on
// springs, so every change of pose has weight (a lead, an overshoot, a settle).
// The animation clips still play underneath; `air` is how much of the body this layer owns.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const smooth = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const TAU = Math.PI * 2

// A damped spring: k stiffness, z damping ratio (below 1 it overshoots a little).
class Spring {
  constructor(x = 0) {
    this.x = x
    this.v = 0
  }
  step(to, k, z, dt) {
    const c = 2 * z * Math.sqrt(k)
    for (let left = dt; left > 1e-5; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120)
      this.v += ((to - this.x) * k - this.v * c) * h
      this.x += this.v * h
    }
    return this.x
  }
}

const LIMBS = [
  ['upperarm_r', 'lowerarm_r'], ['lowerarm_r', 'hand_r'], ['upperarm_l', 'lowerarm_l'], ['lowerarm_l', 'hand_l'],
  ['thigh_r', 'calf_r'], ['calf_r', 'foot_r'], ['thigh_l', 'calf_l'], ['calf_l', 'foot_l'],
]
const _cur = new THREE.Vector3()
const _want = new THREE.Vector3()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _pq = new THREE.Quaternion()
const _bq = new THREE.Quaternion()
const _axis = new THREE.Vector3()

export class Actor {
  constructor(bones, bind) {
    this.bones = bones
    this.bind = bind
    this.pitch = new Spring()
    this.roll = new Spring()
    this.yaw = new Spring()
    this.w = Object.fromEntries(POSE_NAMES.map((n) => [n, 0])) // how much of each pose, now
    this.want = { ...this.w }
    this.dirs = LIMBS.map(() => new THREE.Vector3(0, -1, 0))
    this.spine = 0
    this.head = 0
    this.air = 0
    this.t = 0
    this.fall = 0 // seconds spent falling
    this.side = 1 // which side leads; swaps every fall so no two look the same
    this.slam = 0
    this.sway = 0
  }

  set(name, k = 1) {
    this.want[name] = Math.max(this.want[name], k)
  }

  // p: the player. ground: metres of air below his boots.
  act(dt, p, ground, trick) {
    this.t += dt
    const W = this.want
    for (const n of POSE_NAMES) W[n] = 0
    const vy = p.vel.y, h = Math.hypot(p.vel.x, p.vel.z), speed = Math.hypot(h, vy)
    let own = 0, tPitch = 0, tRoll = 0, k = 60, z = 0.72, blend = 9
    const swing = p.state === 'grapple' && p.grapple?.mode === 'swing'
    this.slam = Math.max(0, this.slam - dt)

    if (p.state === 'air') {
      own = 1
      if (vy < -4) this.fall += dt
      else {
        if (this.fall > 0.5) this.side = -this.side
        this.fall = 0
      }
      // seconds until he meets whatever is below
      const down = Math.max(0.1, -vy)
      const eta = vy < -6 ? (-down + Math.sqrt(down * down + 2 * 20 * Math.max(0, ground))) / 20 : 9
      const rise = smooth(vy, 2, 8)
      const top = 1 - smooth(Math.abs(vy + 1), 3, 10)
      // the tip-over: belly down first, then head first as the speed builds or when he asks for it
      const braking = p.flaring ? 1 : 0
      const plunge = braking ? 0 : Math.max(smooth(-vy, 20, 33) * smooth(this.fall, 0.45, 1.1), p.tucking && vy < -5 ? 0.95 : 0)
      const land = p.state === 'air' && eta < 0.62 ? 1 : 0
      this.set('leap', rise)
      this.set('float', Math.max(top, 0.05))
      this.set('sky', smooth(-vy, 6, 14) * (1 - plunge) * (1 - braking))
      this.set('dive', plunge)
      if (braking && vy < -3) this.set('flare', 1)
      // where the head points: along the fall in a plunge, level on his belly before it
      const steep = Math.atan2(down, Math.max(h, 0.5))
      const belly = -0.35 - 0.95 * smooth(-vy, 6, 16)
      tPitch = rise * -0.22 + (1 - rise) * (belly * (1 - plunge) + -(Math.PI / 2 + steep * 0.72) * plunge)
      if (braking && vy < -3) tPitch = 0.12
      k = 34 + 20 * plunge
      if (land) {
        for (const n of POSE_NAMES) W[n] = 0
        this.set('brace', 1)
        // out of a head-first plunge the quick way to get his feet down is on over: half a somersault
        tPitch = this.pitch.x < -1.75 ? -TAU - 0.08 : -0.08
        k = 190
        z = 0.85
        blend = 16
      }
      // he leans the way he steers, and drifts a little from side to side on a long drop
      this.sway = smooth(this.fall, 0.4, 1.6) * (1 - land) * (1 - plunge * 0.6)
      tRoll = clamp(-(p.steerX ?? 0) * 0.6, -0.7, 0.7) * (land ? 0.3 : 1) + Math.sin(this.t * 1.9) * 0.16 * this.sway * this.side
    } else if (swing) {
      own = 1
      this.fall = 0
      const climb = vy / Math.max(8, speed)
      this.set('hang', smooth(-climb, 0.08, 0.5))
      this.set('kick', smooth(climb, 0.06, 0.45))
      this.set('coil', 1 - smooth(Math.abs(climb), 0.05, 0.42))
      blend = 11
    } else if (p.state === 'grapple') {
      own = 0.85
      this.fall = 0
      this.set('leap', 0.6)
      this.set('hang', 0.5)
    } else if (p.state === 'ground' && this.slam > 0 && h < 6) {
      own = smooth(this.slam, 0, 0.22)
      this.set('slam', 1)
      blend = 30
    } else this.fall = 0

    if (trick) {
      for (const n of POSE_NAMES) W[n] = 0
      this.set(trick.kind === 'frontflip' || trick.kind === 'backflip' ? 'tuck' : 'pencil', 1)
      own = 1
      blend = 17
    }

    this.air += (own - this.air) * (1 - Math.exp(-(own > this.air ? 13 : 16) * dt))
    const b = 1 - Math.exp(-blend * dt)
    let sum = 0
    for (const n of POSE_NAMES) sum += this.w[n] += (W[n] - this.w[n]) * b
    if (p.state === 'air') {
      this.pitch.step(tPitch, k, z, dt)
      this.roll.step(tRoll, 45, 0.6, dt)
    }
    // the mixed directions
    this.spine = this.head = 0
    for (const d of this.dirs) d.set(0, 0, 0)
    for (const n of POSE_NAMES) {
      const w = this.w[n] / Math.max(sum, 1e-4)
      if (w < 0.004) continue
      const pose = POSES[n]
      this.spine += pose.spine * w
      this.head += pose.head * w
      for (let i = 0; i < 8; i++) {
        // led from the other side: swap left and right limbs and mirror them
        const s = this.side
        const v = pose.d[s > 0 ? i : i ^ 2]
        this.dirs[i].x += v[0] * w * s
        this.dirs[i].y += v[1] * w
        this.dirs[i].z += v[2] * w
      }
    }
    // the wind has hold of him: forearms and calves shiver with the speed, whole limbs drift slowly,
    // and everything trails a turning body
    const air = smooth(speed, 12, 42)
    const px = this.pitch.v * 0.055, rz = this.roll.v * 0.06
    for (let i = 0; i < 8; i++) {
      const d = this.dirs[i].normalize(), far = i & 1, t = this.t
      const n = Math.sin(t * (19 + i * 2.3) + i * 1.7) * (far ? 0.075 : 0.022) * air + Math.sin(t * (2.1 + i * 0.27) + i * 2.4) * (far ? 0.16 : 0.09) * this.sway
      const m = Math.cos(t * (23 - i * 1.9) + i) * (far ? 0.06 : 0.02) * air
      const y = d.y, zz = d.z, x = d.x
      d.x += n + rz * y
      d.y += m * 0.5 + px * zz - rz * x
      d.z += m - px * y
      d.normalize()
    }
  }

  // Lay the pose over the clip. body: the group the pose directions are measured in.
  apply(body, grip) {
    const w = this.air
    if (w < 0.01) return
    const B = this.bones
    body.updateWorldMatrix(true, false)
    body.getWorldQuaternion(_bq)
    // spine and head bend about his left-right axis
    for (const n of ['spine_01', 'spine_02', 'spine_03']) this.turn(B[n], (this.spine / 3) * w)
    this.turn(B.neck_01, this.head * 0.4 * w)
    this.turn(B.Head, this.head * 0.6 * w)
    for (let i = 0; i < 8; i++) {
      const [name, child] = LIMBS[i]
      const b = B[name], c = B[child]
      if (!b || !c) continue
      b.updateWorldMatrix(true, false)
      _cur.copy(c.position).applyMatrix4(b.matrixWorld).sub(_p.setFromMatrixPosition(b.matrixWorld)).normalize()
      _want.copy(this.dirs[i]).applyQuaternion(_bq)
      _q.setFromUnitVectors(_cur, _want)
      b.parent.getWorldQuaternion(_pq)
      _q.multiply(_pq).premultiply(_pq.invert()).multiply(b.quaternion)
      b.quaternion.slerp(_q, w)
    }
    // hands open flat on the wind, toes pointed
    for (const n of ['hand_l', 'hand_r']) if (B[n]) B[n].quaternion.slerp(this.bind[n], w * 0.8)
    for (const n of ['foot_l', 'foot_r']) {
      const f = B[n]
      if (!f) continue
      this.turn(f, -0.6 * w * (1 - this.w.brace) * (1 - this.w.slam))
    }
  }

  // Turn a bone about the body's own x axis.
  turn(b, a) {
    if (!b || Math.abs(a) < 1e-3) return
    _axis.set(1, 0, 0).applyQuaternion(_bq)
    b.parent.updateWorldMatrix(true, false)
    b.parent.getWorldQuaternion(_pq)
    _axis.applyQuaternion(_pq.invert())
    b.quaternion.premultiply(_q.setFromAxisAngle(_axis, a))
  }
}
