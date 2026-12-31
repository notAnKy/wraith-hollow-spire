import * as THREE from 'three/webgpu'
import { raycast } from '../world/collide.js'
import { ISLAND, WATER } from '../world/extent.js'
import { WraithModel } from '../hero/wraith.js'
import { pickAnchor, attachSwing, stepSwing, releaseSwing, followSwing, occluded, SWING, groundBelow } from './swing.js'
import { uv, smoothstep, length, uniform, positionGeometry, positionLocal, sin, cos, time, vec3 } from 'three/tsl'

// ---- Tuning. Everything that changes the feel lives here. ----
export const TUNE = {
  gravity: 23, // on foot and falling: a little floaty, so swings carry
  glideGravity: 20, // the energy trade in a glide (dive -> speed, pull up -> height)
  walk: 7.5,
  sprint: 12.5,
  jump: 9.5,
  airControl: 14,
  hang: 0.72, // gravity at the very top of a jump: a beat of float before the drop
  heavy: 1.12, // and once he's falling
  terminal: 41, // the drag of the air levels a fall off here (a real v² drag, not a hard stop)
  terminalTuck: 56, // looking down, head first: a plunge
  terminalFlare: 21, // holding back: chest up, cape open, braking

  wallUp: 15, // the most he can carry straight up a wall
  wallTimeUp: 0.95,
  wallTimeSide: 1.6, // seconds of running along one
  wallKickOut: 9.5, // Space on the wall: out from it, and up
  wallKickUp: 11.5,

  hardLanding: 27, // coming down at least this fast: a slam (standing) or a long roll (moving)

  range: 160, // grapple reach
  aimCone: 0.42, // radians around the crosshair that count as "aiming at" a ledge
  wallRange: 160, // no ledge near the crosshair: hook the wall you're pointing at, this far
  wallKick: 12, // arriving at a wall hook without holding E: kicked up and off it
  lineSpeed: 320, // how fast the line flies out
  pullMax: 38, // top pull speed
  reelMax: 42, // the rope reels in up to this fast: you swing up toward the anchor in an arc
  reelStart: 14,
  reelRamp: 40,
  pump: 14, // WASD on the rope pumps the swing
  bounce: 0.42, // fraction of speed kept when you smack into a wall at speed
  flipBoost: 6, // a mid-air flip adds a little speed forward
  pullRamp: 60, // how fast the pull reaches top speed
  launchUp: 18, // holding E (or Space) when you reach the ledge
  launchUpPerfect: 22,
  launchCarry: 18, // minimum forward speed off a launch
  releaseLift: 5, // tapping E again mid-pull: let go and keep the speed, plus this much lift
  perfectWindow: 0.32, // seconds before arrival that count as a perfect launch

  cruisePitch: -0.14, // neutral glide angle (nose slightly down): ~22 m/s, ~3 m/s sink
  thrustPitch: -0.03, // holding forward in a glide: nose level, wings driving you on
  glideThrust: 10, // m/s per second of forward thrust while held
  thrustMax: 30, // thrust stops adding speed above this (dives still go faster)
  pullPitch: 0.5, // holding S
  divePitch: -1.25, // holding Q: tops out around 65 m/s
  drag: 0.0105, // cruising glide settles near 18 m/s
  diveDrag: 0.0095, // a full dive tops out near 45 m/s
  pullDrag: 0.01, // low, so S is a real climb out of a dive
  stallSpeed: 9,
  turnRate: 2.5,

  boost: 12,
  boostRecharge: 3,
}

const RAD = 0.35
const HEIGHT = 1.8
const CHEST = 1.2

const _c = new THREE.Vector3()
const _d = new THREE.Vector3()
const _f = new THREE.Vector3()
const _r = new THREE.Vector3()
const _wish = new THREE.Vector3()
const _to = new THREE.Vector3()
const _cf = new THREE.Vector3()
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
const _h = new THREE.Vector3()
const _pre = new THREE.Vector3()

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

// Outward normal of the box face nearest point p.
function faceNormal(b, p, out) {
  const d = [p.x - b.min[0], b.max[0] - p.x, p.y - b.min[1], b.max[1] - p.y, p.z - b.min[2], b.max[2] - p.z]
  let k = 0
  for (let i = 1; i < 6; i++) if (d[i] < d[k]) k = i
  const n = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]][k]
  return out.set(n[0], n[1], n[2])
}
const wrap = (a) => {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

export class Player {
  constructor(scene, world, hero) {
    this.world = world
    this.pos = new THREE.Vector3()
    this.prev = new THREE.Vector3()
    this.vel = new THREE.Vector3()
    this.renderPos = new THREE.Vector3()
    this.glide = { s: 0, pitch: 0 }
    this.events = []
    this.target = null
    // a reusable grapple point for hooking plain walls
    this.wallTarget = { p: new THREE.Vector3(), n: new THREE.Vector3(), aim: new THREE.Vector3(), perch: false, wall: true }
    // in the air E swings: the grip is chosen for the pendulum, not taken from the crosshair
    this.swingTarget = { p: new THREE.Vector3(), n: new THREE.Vector3(), aim: new THREE.Vector3(), perch: false, wall: false, swing: true }
    this.hand = 1
    this.lastGrip = null
    this.model = new WraithModel(scene, hero)

    // the line snakes as it flies out and snaps straight when it bites
    const lineMat = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0xff2438).multiplyScalar(4) })
    this.model.glow.push([lineMat, 4]) // it takes the colour of his suit (looks.js)
    this.ripple = uniform(0)
    this.lineLen = uniform(1)
    const along = positionGeometry.y
    const wave = this.ripple.mul(sin(along.mul(Math.PI)))
    const ph = along.mul(this.lineLen).mul(0.8).sub(time.mul(26))
    lineMat.positionNode = positionLocal.add(vec3(sin(ph).mul(wave), 0, cos(ph.mul(0.83)).mul(wave)))
    this.line = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 5, 48).translate(0, 0.5, 0), lineMat)
    this.line.visible = false
    this.line.frustumCulled = false
    scene.add(this.line)

    // a soft ink blot under Wraith on whatever is below him (the city has no shadow maps)
    const blobMat = new THREE.MeshBasicNodeMaterial({ color: 0x0a0414, transparent: true, depthWrite: false })
    this.blobFade = uniform(0.6)
    blobMat.opacityNode = smoothstep(0.5, 0.18, length(uv().sub(0.5))).mul(this.blobFade)
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6).rotateX(-Math.PI / 2), blobMat)
    this.blob.renderOrder = 2
    scene.add(this.blob)

    this.reset()
  }

  reset() {
    this.pos.copy(this.world.spawn)
    this.prev.copy(this.pos)
    this.vel.set(0, 0, 0)
    this.state = 'ground'
    this.heading = this.world.spawnYaw
    this.bank = 0
    this.grapple = null
    this.follow = null
    this.flow = 0
    this.boost = 2
    this.perched = false
    this.diving = false
    this.rollTime = 0
    this.stun = 0
    this.wall = null
    this.wallCool = 0
    this.jumpBuffer = 0
    this.coyote = 0
    this.grounded = true
    this.emit('reset')
  }

  // Set down somewhere, standing still and facing a way.
  place([x, y, z], yaw) {
    this.reset()
    this.pos.set(x, y, z)
    this.prev.copy(this.pos)
    this.heading = yaw
  }

  // Thrown off something he came down on (city/chase.js): up and along, whatever he was doing.
  strike(vx, vy, vz, n) {
    this.grapple = null
    this.follow = null
    this.wall = null
    this.wallCool = 0.3
    this.state = 'air'
    this.coyote = 0
    this.hop = false
    this.perched = false
    this.stun = this.rollTime = 0
    this.vel.set(vx, vy, vz)
    this.boost = Math.min(2, this.boost + 1)
    this.emit('strike', n)
  }

  emit(type, v = 0) {
    this.events.push({ type, v })
  }

  chest(out) {
    return out.set(this.pos.x, this.pos.y + CHEST, this.pos.z)
  }

  // Pick the ledge nearest the crosshair that Wraith can actually see.
  findTarget(camPos, camFwd) {
    const chest = this.chest(_c)
    if (this.state === 'air' || this.state === 'glide' || this.state === 'wall') {
      this.pickTick = ((this.pickTick || 0) + 1) % 3
      if (this.pickTick === 0 || !this.target || !this.target.swing) this.swingFound = this.pickSwing(chest, camFwd)
      if (this.swingFound) return (this.target = this.swingFound)
    }
    const cosMax = Math.cos(1.45) // search very wide; ledges near the crosshair still win
    const range2 = TUNE.range * TUNE.range
    const cands = []
    for (const t of this.world.targets) {
      const a = t.aim
      const px = a.x - chest.x, py = a.y - chest.y, pz = a.z - chest.z
      const dist2 = px * px + py * py + pz * pz
      if (dist2 > range2 || dist2 < 25) continue
      const cx = a.x - camPos.x, cy = a.y - camPos.y, cz = a.z - camPos.z
      const cl = Math.hypot(cx, cy, cz)
      const cos = (cx * camFwd.x + cy * camFwd.y + cz * camFwd.z) / cl
      if (cos < cosMax) continue
      const score = Math.acos(Math.min(1, cos)) + Math.sqrt(dist2) * 0.0015 - (t.perch ? 0.02 : 0)
      cands.push(score, t)
    }
    const order = []
    for (let i = 0; i < cands.length; i += 2) order.push(i)
    order.sort((x, y) => cands[x] - cands[y])
    let wide = null
    for (let i = 0; i < Math.min(8, order.length); i++) {
      const t = cands[order[i] + 1]
      _d.subVectors(t.aim, chest)
      const len = _d.length()
      _d.divideScalar(len)
      if (raycast(this.world.boxes, chest, _d, len - 0.4)) continue
      if (cands[order[i]] < TUNE.aimCone) return (this.target = t) // a ledge right at the crosshair
      wide = t
      break
    }
    // No ledge near the crosshair: hook whatever wall the crosshair is on.
    const hit = raycast(this.world.boxes, camPos, camFwd, TUNE.wallRange)
    if (hit && hit.box.kind !== 'ground' && camPos.distanceTo(chest) + TUNE.wallRange > hit.t) {
      const t = this.wallTarget
      t.p.copy(camPos).addScaledVector(camFwd, hit.t)
      faceNormal(hit.box, t.p, t.n)
      if (t.n.y < 0.5) {
        t.aim.copy(t.p).addScaledVector(t.n, 0.8)
        if (t.aim.distanceTo(chest) > 4) return (this.target = t)
      }
    }
    // Aiming at open sky: take the best ledge anywhere ahead.
    if (wide) return (this.target = wide)
    // Still nothing: E always hooks *something*. Take the nearest visible grapple point in any
    // direction (keep the 8 closest in one pass, then check each can be seen).
    const near = []
    for (const t of this.world.targets) {
      const d = t.aim.distanceToSquared(chest)
      if (d < 25 || d > range2) continue
      if (near.length < 8 || d < near[near.length - 1][0]) {
        near.push([d, t])
        near.sort((a, b) => a[0] - b[0])
        if (near.length > 8) near.pop()
      }
    }
    for (const [, t] of near) {
      _d.subVectors(t.aim, chest)
      const len = _d.length()
      _d.divideScalar(len)
      if (!raycast(this.world.boxes, chest, _d, len - 0.4)) return (this.target = t)
    }
    return (this.target = null)
  }

  // Choose the swing grip. Hands alternate down the street, but once Wraith has drifted off the
  // middle of the street the next grip comes from the side that pulls him back to it.
  pickSwing(chest, camFwd) {
    let side = -this.hand
    let weight = 0.35
    const hs = Math.hypot(this.vel.x, this.vel.z)
    const fl = Math.hypot(camFwd.x, camFwd.z) || 1
    const hx = hs > 5 ? this.vel.x / hs : camFwd.x / fl
    const hz = hs > 5 ? this.vel.z / hs : camFwd.z / fl
    const alongZ = Math.abs(hz) > Math.abs(hx)
    const line = (v) => Math.round((v - 22) / 44) * 44 + 22
    const off = alongZ ? line(chest.x) - chest.x : line(chest.z) - chest.z
    if (Math.abs(off) > 2.5 && Math.abs(off) < 16) {
      const ox = alongZ ? off : 0, oz = alongZ ? 0 : off
      side = Math.sign(ox * hz - oz * hx) || side
      weight = 0.35 + 2.15 * (this.assist ?? 1)
    }
    return pickAnchor(this.world, chest, camFwd, this.vel, side, this.lastGrip, this.swingTarget, weight)
  }

  step(dt, input, cam) {
    this.prev.copy(this.pos)
    if (input.wasPressed('KeyR')) {
      this.reset()
      return
    }

    let mx = (input.isDown('KeyD') ? 1 : 0) - (input.isDown('KeyA') ? 1 : 0)
    let mz = (input.isDown('KeyW') ? 1 : 0) - (input.isDown('KeyS') ? 1 : 0)
    // The stick steers by how far it leans. Forward and back are also commands (run up the wall,
    // brake, thrust), so those take a clear push: a thumb is never exactly sideways.
    const stick = !mx && !mz && (input.moveX !== 0 || input.moveY !== 0)
    let along = mz
    if (stick) {
      mx = input.moveX
      along = input.moveY
      mz = along > 0.3 ? 1 : along < -0.5 ? -1 : 0
    }
    this.mz = mz
    this.steerX = mx
    this.jumpHeld = input.isDown('Space')
    cam.flatForward(_f)
    cam.flatRight(_r)
    _wish.set(0, 0, 0).addScaledVector(_f, along).addScaledVector(_r, mx)
    if (_wish.lengthSq() > 1) _wish.normalize()
    this.lean = stick ? _wish.length() : 1 // how hard he is being steered

    this.boost = Math.min(2, this.boost + (dt / TUNE.boostRecharge) * (1 + 1.5 * (this.heat ?? 0)))
    const grap = input.wasPressed('KeyE', 'Mouse2')
    let jump = input.wasPressed('Space')
    // Space just before touching down still jumps
    this.jumpBuffer = jump && this.state === 'air' && this.vel.y < 0 ? 0.13 : Math.max(0, this.jumpBuffer - dt)
    this.wallCool = Math.max(0, this.wallCool - dt)
    this.tucking = this.state === 'air' && cam.pitch < -0.72 && mz >= 0
    this.flaring = this.state === 'air' && mz < 0
    const boost = input.wasPressed('ShiftLeft', 'ShiftRight')
    const dive = input.isDown('KeyQ')
    this.flipTime = Math.max(0, (this.flipTime ?? 0) - dt)
    if (input.wasPressed('KeyF') && (this.state === 'air' || this.state === 'glide') && !this.model.trick) {
      cam.flatForward(_f)
      this.vel.addScaledVector(_f, TUNE.flipBoost)
      this.vel.y = Math.max(this.vel.y, 4)
      if (this.state === 'glide') this.state = 'air'
      this.emit('trickRequest')
    }
    this.diving = dive && this.state === 'glide'
    // flow drains slowly in the air and is lost once you stand on the ground
    if (this.state === 'ground') {
      this.groundTime = (this.groundTime ?? 0) + dt
      if (this.groundTime > 0.4) this.flow = 0
    } else {
      this.groundTime = 0
      if (this.state !== 'grapple') this.flow = Math.max(0, (this.flow ?? 0) - 0.04 * dt)
    }

    const g = this.grapple
    const eDown = input.isDown('KeyE', 'Mouse2')
    if (g && g.mode === 'swing') {
      g.pressAge += dt
      if (grap) {
        // tap E again: let go
        this.letGo(true)
        jump = false
      } else if (g.down && !eDown) {
        // held E and let it go: let go of the line. A quick tap latches it instead.
        g.down = false
        if (g.pressAge >= SWING.minHold) this.letGo(true)
      } else if (jump) {
        // Space on the line: let go and spring off it
        const was = this.state === 'grapple'
        this.letGo(true)
        if (was) {
          this.vel.y = Math.max(this.vel.y, 0) + 8
          this.emit('launch')
        }
        jump = false
      } else if (input.wasPressed('KeyQ')) {
        this.grapple = null
        this.enterGlide(cam)
        this.emit('cancel')
      }
    } else if (g) {
      if (grap) {
        // Tap E again: let go of the line. Mid-pull you keep all the speed: a slingshot.
        this.releaseGrapple()
        jump = false
      } else if (jump) {
        // Space: launch off the ledge when you arrive.
        if (!g.queued) {
          g.queued = true
          g.perfect = g.phase === 'pull' && g.eta < TUNE.perfectWindow
        }
        jump = false
      } else if (input.wasPressed('KeyQ')) {
        this.grapple = null
        this.enterGlide(cam)
        this.emit('cancel')
      }
    } else if (grap && this.target) {
      this.startGrapple(this.target)
    } else if (grap) {
      this.eBuffer = 0.15
    }
    if (!this.grapple && (this.eBuffer ?? 0) > 0) {
      this.eBuffer -= dt
      if (this.target && this.state !== 'ground') {
        this.startGrapple(this.target)
        this.eBuffer = 0
      }
    }

    const gg = this.grapple
    if (gg && gg.phase === 'fire') {
      gg.len += TUNE.lineSpeed * (gg.mode === 'swing' ? 2.2 : 1) * dt
      if (gg.len >= gg.dist) {
        gg.len = gg.dist
        gg.phase = 'pull'
        gg.time = 0
        this.state = 'grapple'
        this.perched = false
        if (gg.mode === 'swing') {
          cam.flatForward(_h)
          const hs = Math.hypot(this.vel.x, this.vel.z)
          if (hs > 8) _h.set(this.vel.x / hs, 0, this.vel.z / hs).lerp(cam.flatForward(_f), 0.5).normalize()
          attachSwing(gg, this.chest(_c), this.vel, _h)
          if (this.vel.length() > this.flowCap() + 5) this.flow = Math.min(1, (this.flow ?? 0) + 0.12)
        }
        this.emit('catch')
      }
    }

    // a release's follow-through carries on into the flight
    if (this.follow && this.state !== 'grapple' && !followSwing(this.follow, this.vel, dt)) this.follow = null

    switch (this.state) {
      case 'ground':
        this.stepGround(dt, input, jump)
        break
      case 'air':
        this.stepAir(dt, jump, boost, dive, cam)
        break
      case 'wall':
        this.stepWall(dt, jump, cam)
        break
      case 'glide':
        this.stepGlide(dt, mx, mz, jump, boost || input.wasPressed('KeyW'), dive, cam)
        break
      case 'grapple':
        if (this.grapple && this.grapple.mode === 'swing') this.stepLine(dt, cam)
        else this.stepGrapple(dt, cam, input.isDown('KeyE', 'Mouse2'))
        break
    }

    // into the river: a splash, and back on the nearest quay of the island
    if (this.pos.y < WATER + 0.4 && Math.max(Math.abs(this.pos.x), Math.abs(this.pos.z)) > ISLAND - 1) {
      this.emit('splash')
      const lim = ISLAND - 5
      this.pos.set(clamp(this.pos.x, -lim, lim), 0.2, clamp(this.pos.z, -lim, lim))
      this.prev.copy(this.pos)
      this.vel.set(0, 0, 0)
      this.grapple = null
      this.follow = null
      this.state = 'ground'
      return
    }
    if (this.pos.y < -30) this.reset()
  }

  // ---------------- ground ----------------
  stepGround(dt, input, jump) {
    const moving = _wish.lengthSq() > 0.01
    if (this.perched && moving) this.perched = false
    this.rollTime = Math.max(0, this.rollTime - dt)
    this.stun = Math.max(0, this.stun - dt)
    const sp = input.isDown('ShiftLeft', 'ShiftRight') ? TUNE.sprint : TUNE.walk
    // speed he landed with runs off over a few strides instead of vanishing
    const fast = Math.hypot(this.vel.x, this.vel.z) > sp + 0.5
    const a = this.stun > 0 ? 18 : this.rollTime > 0 ? 1.4 : moving ? (fast ? 2.6 : 11) : fast ? 6 : 14
    if (this.stun > 0) _wish.set(0, 0, 0)
    const k = 1 - Math.exp(-a * dt)
    this.vel.x += (_wish.x * sp - this.vel.x) * k
    this.vel.z += (_wish.z * sp - this.vel.z) * k
    this.vel.y -= TUNE.gravity * dt

    if (jump) {
      if (this.perched) {
        // Pounce off a perch: higher and further than a normal jump.
        this.vel.set(_f.x * 11, 15, _f.z * 11)
        this.heading = Math.atan2(-_f.x, -_f.z)
        this.emit('launch')
      } else {
        this.vel.y = TUNE.jump
        this.hop = true
        this.emit('hop')
      }
      this.perched = false
      this.state = 'air'
      this.coyote = 0
    }

    this.move(dt)
    if (this.state === 'ground' && !this.grounded) {
      this.state = 'air'
      this.coyote = 0.12
    }
    const was = this.heading
    this.faceVelocity(dt, 12)
    this.turning = (this.turning ?? 0) + (wrap(this.heading - was) / dt - (this.turning ?? 0)) * (1 - Math.exp(-10 * dt))
  }

  // ---------------- falling ----------------
  stepAir(dt, jump, boost, dive, cam) {
    this.coyote -= dt
    if (jump) {
      if (this.coyote > 0) {
        this.vel.y = TUNE.jump
        this.hop = true
        this.coyote = 0
      } else {
        this.enterGlide(cam)
        return
      }
    }
    if (dive) {
      this.enterGlide(cam)
      return
    }
    if (boost) this.doBoost(cam)

    // steering: slow, he picks up speed any way he likes; fast, the same push turns him and the speed stays
    const h0 = Math.hypot(this.vel.x, this.vel.z)
    const push = TUNE.airControl * (h0 < 9 ? 1.5 : 1) * dt
    this.vel.x += _wish.x * push
    this.vel.z += _wish.z * push
    const h1 = Math.hypot(this.vel.x, this.vel.z)
    const cap = Math.max(h0, 9)
    if (h1 > cap) {
      this.vel.x *= cap / h1
      this.vel.z *= cap / h1
    }
    // light at the top of the arc, heavy on the way down; letting go of Space early cuts a jump short
    const vy = this.vel.y
    if (vy < 0) this.hop = false
    const g = TUNE.gravity * (vy > 6 ? 1 : vy > -3 ? TUNE.hang : TUNE.heavy) * (this.hop && vy > 3 && !this.jumpHeld ? 1.9 : 1)
    // the air pushes back with the square of his speed, by how much of him it meets
    const vt = this.flaring ? TUNE.terminalFlare : this.tucking ? TUNE.terminalTuck : TUNE.terminal
    this.vel.y -= g * dt
    if (vy < 0) this.vel.y += Math.min(90, TUNE.gravity * TUNE.heavy * (vy / vt) * (vy / vt)) * dt
    // level flight past what flow allows bleeds off
    const airCap = this.flowCap() - 2
    if (h1 > airCap) {
      const k = Math.exp(-0.06 * (h1 - airCap) * dt)
      this.vel.x *= k
      this.vel.z *= k
    }

    _pre.copy(this.vel)
    this.wallHit = null
    this.move(dt)
    if (this.grounded) this.land()
    else if (this.wallHit && this.mz > 0 && this.wallCool === 0) this.startWall(_pre)
    this.faceVelocity(dt, 5)
  }

  // ---------------- running on walls ----------------
  // Hold forward into a wall and he runs on it: straight up if he met it head on, along it if he came
  // in at a slant. Space kicks off; E swings off; reaching the top carries him over.
  startWall(v) {
    const { nx, nz, box } = this.wallHit
    const into = -(v.x * nx + v.z * nz)
    const tx = -nz, tz = nx
    const along = v.x * tx + v.z * tz
    if (into < 2.5 || box.max[1] < this.pos.y + 3 || this.pos.y - groundBelow(this.world, this.pos.x, this.pos.y + 0.3, this.pos.z) < 0.8) return
    const up = into > Math.abs(along) * 1.05
    this.wall = { nx, nz, up, t: 0, side: 1, step: 0 }
    if (up) this.vel.set(-nx * 2, clamp(into * 0.55 + Math.max(0, v.y) * 0.6 + 6, 10, TUNE.wallUp), -nz * 2)
    else {
      const s = Math.sign(along) * clamp(Math.hypot(along, into) * 0.97, 11, this.flowCap())
      this.vel.set(tx * s - nx * 2, clamp(v.y * 0.25 + 5.5, 3.5, 8), tz * s - nz * 2)
      // is the wall on his right (+1) or his left (-1)?
      this.wall.side = Math.sign(-nx * (-tz * s) + -nz * (tx * s)) || 1
    }
    this.state = 'wall'
    this.coyote = 0
    this.flow = Math.min(1, this.flow + 0.05)
    this.emit('wall')
  }

  leaveWall(cool) {
    this.state = 'air'
    this.wall = null
    this.wallCool = cool
    this.hop = false
  }

  stepWall(dt, jump, cam) {
    const w = this.wall
    w.t += dt
    if (jump) {
      cam.flatForward(_f)
      // out from the wall, up, and toward where he's looking (never back into it)
      const into = Math.min(0, _f.x * w.nx + _f.z * w.nz)
      const keep = w.up ? 0 : 0.85
      this.vel.set(
        this.vel.x * keep + w.nx * TUNE.wallKickOut + (_f.x - w.nx * into) * 5,
        TUNE.wallKickUp,
        this.vel.z * keep + w.nz * TUNE.wallKickOut + (_f.z - w.nz * into) * 5,
      )
      this.leaveWall(0.3)
      this.flow = Math.min(1, this.flow + 0.08)
      this.emit('wallkick')
      return
    }
    if (this.mz <= 0 || w.t > (w.up ? TUNE.wallTimeUp : TUNE.wallTimeSide)) {
      this.vel.x += w.nx * 4
      this.vel.z += w.nz * 4
      this.leaveWall(0.45)
      return
    }
    // the climb runs out of puff; along the wall he sags slowly
    this.vel.y -= (w.up ? 11 : 6.5) * dt
    this.vel.x += (-w.nx * 2 - w.nx * (this.vel.x * w.nx + this.vel.z * w.nz)) * Math.min(1, 20 * dt)
    this.vel.z += (-w.nz * 2 - w.nz * (this.vel.x * w.nx + this.vel.z * w.nz)) * Math.min(1, 20 * dt)
    this.wallHit = null
    const vy = this.vel.y
    this.move(dt)
    if (this.grounded) {
      // over the lip and running, or back down on the street
      this.wall = null
      this.land()
      if (vy > 2) {
        this.vel.x = -w.nx * 7
        this.vel.z = -w.nz * 7
      }
      return
    }
    if (w.up) this.heading = wrap(this.heading + wrap(Math.atan2(w.nx, w.nz) - this.heading) * (1 - Math.exp(-14 * dt)))
    else this.faceVelocity(dt, 14)
    if (!this.wallHit) {
      w.off = (w.off ?? 0) + dt
      if (w.off > 0.07) {
        // ran out of wall: over the top with a vault, or off the corner with all his speed
        if (w.up) this.vel.set(-w.nx * 7, 8, -w.nz * 7)
        this.leaveWall(0.2)
        if (w.up) this.emit('launch')
      }
    } else w.off = 0
  }

  // ---------------- glide ----------------
  enterGlide(cam) {
    const h = Math.hypot(this.vel.x, this.vel.z)
    this.heading = h > 3 ? Math.atan2(-this.vel.x, -this.vel.z) : cam.yaw
    this.glide.s = Math.max(this.vel.length(), 10)
    this.glide.pitch = clamp(Math.atan2(this.vel.y, Math.max(h, 0.001)), -1.3, 0.6)
    this.bank = 0
    this.state = 'glide'
    this.perched = false
    this.emit('wings')
  }

  stepGlide(dt, mx, mz, jump, boost, dive, cam) {
    if (jump) {
      this.state = 'air'
      this.coyote = 0
      this.emit('fold')
      return
    }
    if (boost) this.doBoost(cam)
    const gl = this.glide

    // Heading chases the camera, A/D lean the turn further. Momentum is kept: turning is rate-limited.
    const wantYaw = cam.yaw - mx * 0.7
    const dy = wrap(wantYaw - this.heading)
    const turn = TUNE.turnRate * dt
    this.heading = wrap(this.heading + clamp(dy, -turn, turn))
    this.bank += (clamp(dy, -1, 1) - this.bank) * (1 - Math.exp(-6 * dt))

    // Pitch follows the camera: the normal over-the-shoulder view (about -0.2) cruises,
    // look down to dive, look up to climb. Forward adds thrust, back pulls up, dive tips you over.
    let pt = clamp(TUNE.cruisePitch + (cam.pitch + 0.2) * 1.35, -1.25, 0.55)
    if (mz > 0 && gl.s < TUNE.thrustMax) gl.s += TUNE.glideThrust * dt
    if (mz < 0) pt = Math.max(pt + 0.45, TUNE.pullPitch * 0.6)
    if (dive) pt = TUNE.divePitch
    if (gl.s < TUNE.stallSpeed && !dive) pt = Math.min(pt, -0.45) // stall: the nose drops
    const pr = dive ? 3.0 : 1.8
    gl.pitch += clamp(pt - gl.pitch, -pr * dt, pr * dt)

    // Energy: going down speeds you up, going up costs speed, drag caps it.
    const c = dive ? TUNE.diveDrag : mz < 0 ? TUNE.pullDrag : TUNE.drag
    gl.s += (-TUNE.glideGravity * Math.sin(gl.pitch) - c * gl.s * gl.s) * dt
    gl.s = Math.max(gl.s, 3)

    const cp = Math.cos(gl.pitch)
    this.vel.set(-Math.sin(this.heading) * cp * gl.s, Math.sin(gl.pitch) * gl.s, -Math.cos(this.heading) * cp * gl.s)
    if (gl.s < TUNE.stallSpeed) this.vel.y -= (TUNE.stallSpeed - gl.s) * 1.2

    this.move(dt)
    if (this.grounded) {
      this.land()
      return
    }
    if (this.hitWall) {
      const ns = this.vel.length()
      if (ns < gl.s * 0.7) {
        this.state = 'air'
        this.emit('bonk', gl.s)
      } else {
        gl.s = ns
        const h = Math.hypot(this.vel.x, this.vel.z)
        if (h > 1) this.heading = Math.atan2(-this.vel.x, -this.vel.z)
      }
    }
  }

  doBoost(cam) {
    if (this.boost < 1) {
      this.emit('noboost')
      return
    }
    this.boost -= 1
    cam.forward(_cf)
    if (this.state === 'glide') {
      this.glide.s += TUNE.boost
      this.heading = cam.yaw
      this.glide.pitch = clamp(Math.max(this.glide.pitch, cam.pitch * 0.5), -0.5, 0.35)
    } else {
      this.vel.y = Math.max(this.vel.y, 0)
      this.vel.addScaledVector(_cf, TUNE.boost)
      this.vel.y += 3
    }
    this.emit('boost')
  }

  // ---------------- grapple ----------------
  startGrapple(t) {
    if (t.wall || t.swing) t = { p: t.p.clone(), n: t.n.clone(), aim: t.aim.clone(), perch: false, wall: !!t.wall, swing: !!t.swing }
    this.chest(_c)
    this.grapple = {
      t,
      phase: 'fire',
      len: 0,
      dist: _c.distanceTo(t.aim),
      queued: false,
      perfect: false,
      time: 0,
      eta: 9,
      stuck: 0,
      mode: t.swing ? 'swing' : 'zip',
      down: true,
      pressAge: 0,
    }
    this.emit('fire')
  }

  releaseGrapple() {
    const g = this.grapple
    this.grapple = null
    if (g.phase === 'fire' || this.state !== 'grapple') {
      this.emit('cancel')
      return
    }
    this.state = 'air'
    this.coyote = 0
    this.vel.y += TUNE.releaseLift
    this.emit('release')
  }

  stepGrapple(dt, cam, held) {
    const g = this.grapple
    g.time += dt
    g.held = held
    this.chest(_c)
    _to.subVectors(g.t.aim, _c)
    const d = _to.length()
    _to.divideScalar(Math.max(d, 1e-4))

    // The zip: an eased pull straight to the ledge with a slight upward arc. No rope physics here,
    // so nothing drags you into the wall; you arrive and go over the lip (or launch).
    const want = Math.min(TUNE.pullMax, 16 + g.time * TUNE.pullRamp)
    _d.copy(_to).multiplyScalar(want)
    _d.y += Math.min(5, d * 0.12)
    this.vel.lerp(_d, 1 - Math.exp(-dt * 7))
    const along = this.vel.dot(_to)
    g.eta = d / Math.max(along, 1)
    if (Math.hypot(_to.x, _to.z) > 0.2) this.heading = Math.atan2(-_to.x, -_to.z)

    this.move(dt)
    this.chest(_c)
    const d2 = _c.distanceTo(g.t.aim)
    g.stuck = d - d2 < 0.01 ? g.stuck + dt : 0
    if (d2 < 2.5 || g.time > 5 || g.stuck > 0.4) this.finishGrapple(cam)
  }

  // One tick on the swing line.
  stepLine(dt, cam) {
    const g = this.grapple
    let steer = 0.4
    const steering = _wish.lengthSq() > 0.01
    if (steering) {
      _h.copy(_wish).normalize()
      steer = this.lean
    } else cam.flatForward(_h)
    const assist = this.assist ?? 1
    // façades beside you push you gently away before you touch them
    const hs = Math.hypot(this.vel.x, this.vel.z)
    if (hs > 4 && assist > 0) {
      this.chest(_c)
      const near = this.world.query(_c.x - 6, _c.z - 6, _c.x + 6, _c.z + 6)
      for (const sgn of [-1, 1]) {
        _d.set((-this.vel.z / hs) * sgn, 0, (this.vel.x / hs) * sgn)
        const hit = raycast(near, _c, _d, 5)
        if (hit) this.vel.addScaledVector(_d, -14 * assist * (1 - hit.t / 5) * dt)
      }
    }
    // no steering: the arc straightens along the way you set off
    if (!steering && assist > 0 && g.course) {
      const along = this.vel.x * g.course.x + this.vel.z * g.course.z
      const k = 1 - Math.exp(-dt * 0.9 * assist)
      this.vel.x -= (this.vel.x - g.course.x * along) * k
      this.vel.z -= (this.vel.z - g.course.z * along) * k
    }
    // the legs drive the swing unless you hold back
    const ok = stepSwing(g, this.world, this.pos, this.vel, this.chest(_c), _h, steer, this.mz >= 0, cam.pitch, dt, this.flowCap())
    this.faceVelocity(dt, 10)
    this.smack = false
    this.move(dt)
    // smacking a wall knocks you off the line (you bounce clear instead of grinding along it)
    if (this.smack) return this.letGo(false)
    g.tick = (g.tick || 0) + 1
    // a line that something now cuts lets go
    if (!ok || (g.tick % 8 === 0 && occluded(this.world, this.chest(_c), g.t.aim))) this.letGo(false)
  }

  letGo(manual) {
    const g = this.grapple
    this.grapple = null
    if (g.phase === 'fire' || this.state !== 'grapple') {
      this.emit('cancel')
      return
    }
    const rel = releaseSwing(g, this.vel, manual)
    const q = rel.quality
    this.follow = rel.turn || rel.boost ? rel : null
    this.lastGrip = g.t.aim.clone()
    this.hand = g.hand
    this.state = 'air'
    this.coyote = 0
    // flow: good releases raise the speed limit, a perfect one most
    this.flow = Math.min(1, (this.flow ?? 0) + (q > 0.6 ? 0.22 : q > 0.25 ? 0.1 : 0.03))
    this.emit(q > 0.6 ? 'perfect' : 'release', q)
  }

  finishGrapple(cam) {
    const g = this.grapple
    this.grapple = null
    this.state = 'air'
    this.coyote = 0
    if (g.queued || g.held) {
      // Launch: thrown up and out over the ledge, toward where you're looking.
      cam.flatForward(_f)
      const h = Math.hypot(this.vel.x, this.vel.z)
      const carry = Math.max(h * 0.9, TUNE.launchCarry) * (g.perfect ? 1.15 : 1)
      this.vel.set(_f.x * carry, g.perfect ? TUNE.launchUpPerfect : TUNE.launchUp, _f.z * carry)
      this.heading = Math.atan2(-_f.x, -_f.z)
      this.emit(g.perfect ? 'perfect' : 'launch')
    } else if (g.t.wall) {
      // kicked up and off the wall, ready to hook the next thing
      this.vel.set(g.t.n.x * 5, TUNE.wallKick, g.t.n.z * 5)
      this.emit('launch')
    } else if (g.t.perch) {
      // Settle onto the post.
      this.vel.set((g.t.p.x - this.pos.x) * 6, 3, (g.t.p.z - this.pos.z) * 6)
    } else {
      // Hop over the lip onto the roof.
      this.vel.set(-g.t.n.x * 5, 8, -g.t.n.z * 5)
    }
  }

  // ---------------- landing ----------------
  // Momentum: the faster you're allowed to go depends on flow, built by chaining good swings.
  flowCap() {
    return 27 + 15 * (this.flow ?? 0) + 5 * (this.heat ?? 0)
  }

  land() {
    const impact = -this.impactVy
    const wasGlide = this.state === 'glide'
    let h = Math.hypot(this.vel.x, this.vel.z)
    if (wasGlide && h > 18) {
      this.vel.x *= 18 / h
      this.vel.z *= 18 / h
      h = 18
    }
    this.state = 'ground'
    this.perched = !!this.groundBox && this.groundBox.kind === 'post'
    if (this.perched) {
      const b = this.groundBox
      this.pos.x = (b.min[0] + b.max[0]) / 2
      this.pos.z = (b.min[2] + b.max[2]) / 2
      this.vel.set(0, 0, 0)
      this.rollTime = 0
      this.emit('perch')
    } else if (this.jumpBuffer > 0) {
      // Space on the way in: straight back up, speed kept
      this.jumpBuffer = 0
      this.vel.y = TUNE.jump
      this.hop = true
      this.state = 'air'
      this.emit('hop')
    } else if (impact > TUNE.hardLanding && _wish.lengthSq() < 0.01 && h < 12) {
      // a long drop with nowhere to run to: one knee, one fist, and the street feels it
      this.vel.set(0, 0, 0)
      this.stun = 0.5
      this.rollTime = 0
      this.model.slam()
      this.emit('slam', impact)
    } else if (impact > 15 || h > 15) {
      // rolling turns part of the drop into speed along the ground
      this.rollTime = 0.5
      const run = Math.min(16, Math.max(h, impact * 0.42))
      if (_wish.lengthSq() > 0.01) this.vel.set(_wish.x * run, 0, _wish.z * run)
      this.emit('roll', impact)
    } else {
      this.emit('land', impact)
    }
  }

  faceVelocity(dt, rate) {
    const h = Math.hypot(this.vel.x, this.vel.z)
    if (h < 0.5) return
    const want = Math.atan2(-this.vel.x, -this.vel.z)
    this.heading = wrap(this.heading + wrap(want - this.heading) * (1 - Math.exp(-rate * dt)))
  }

  // ---------------- collision ----------------
  // Swept in substeps of <= 0.3 m, one axis at a time, against an upright box (radius RAD, height HEIGHT).
  move(dt) {
    this.grounded = false
    this.hitWall = false
    this.groundBox = null
    this.impactVy = 0
    const dx = this.vel.x * dt
    const dy = this.vel.y * dt
    const dz = this.vel.z * dt
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / 0.3))
    const p = this.pos
    const boxes = this.world.query(
      Math.min(p.x, p.x + dx) - RAD - 1,
      Math.min(p.z, p.z + dz) - RAD - 1,
      Math.max(p.x, p.x + dx) + RAD + 1,
      Math.max(p.z, p.z + dz) + RAD + 1,
    )
    // moving cars nearby are solid too
    for (const c of this.world.carBoxes?.() ?? []) {
      if (c.max[0] < Math.min(p.x, p.x + dx) - 2 || c.min[0] > Math.max(p.x, p.x + dx) + 2) continue
      if (c.max[2] < Math.min(p.z, p.z + dz) - 2 || c.min[2] > Math.max(p.z, p.z + dz) + 2) continue
      boxes.push(c)
    }
    this.carHit = Math.max(0, (this.carHit ?? 0) - dt)
    for (let i = 0; i < n; i++) {
      p.x += dx / n
      this.resolve(0, dx, boxes)
      p.z += dz / n
      this.resolve(2, dz, boxes)
      p.y += dy / n
      this.resolve(1, dy, boxes)
    }
  }

  resolve(axis, d, boxes) {
    const p = this.pos
    for (const b of boxes) {
      if (
        p.x + RAD <= b.min[0] || p.x - RAD >= b.max[0] ||
        p.y + HEIGHT <= b.min[1] || p.y >= b.max[1] ||
        p.z + RAD <= b.min[2] || p.z - RAD >= b.max[2]
      ) continue

      if (axis === 1) {
        if (d <= 0) {
          p.y = b.max[1]
          this.grounded = true
          this.groundBox = b
          if (this.vel.y < 0) {
            this.impactVy = Math.min(this.impactVy, this.vel.y)
            this.vel.y = 0
          }
        } else {
          p.y = b.min[1] - HEIGHT - 1e-4
          if (this.vel.y > 0) this.vel.y = 0
        }
        continue
      }

      // Step up small lips on foot; mantle anything up to chest height in the air.
      const rise = b.max[1] - p.y
      const maxRise = this.state === 'ground' ? 0.55 : 1.4
      if (rise > 0 && rise <= maxRise) {
        p.y = b.max[1] + 1e-4
        continue
      }

      // a moving car that hits you knocks you up and along its way
      if (b.kind === 'car' && (b.vx || b.vz) && this.carHit === 0 && this.state !== 'grapple') {
        const sp = Math.hypot(b.vx, b.vz)
        this.vel.set(b.vx * 0.9, 7.5, b.vz * 0.9)
        this.state = 'air'
        this.carHit = 0.6
        this.emit('bonk', sp * 2)
      }
      const a = axis
      const dir = d !== 0 ? Math.sign(d) : Math.sign((b.min[a] + b.max[a]) / 2 - p.getComponent(a))
      p.setComponent(a, dir > 0 ? b.min[a] - RAD - 1e-4 : b.max[a] + RAD + 1e-4)
      const va = this.vel.getComponent(a)
      this.wallHit = { nx: a === 0 ? -dir : 0, nz: a === 2 ? -dir : 0, box: b }
      // smack into a wall fast while flying or swinging and you bounce off it
      const flying = (this.state === 'air' && !(this.mz > 0 && this.wallCool === 0)) || (this.state === 'grapple' && this.grapple && this.grapple.mode === 'swing')
      if (flying && Math.abs(va) > 6) {
        // slide along it and push off: the speed along the wall is kept
        this.vel.setComponent(a, -Math.sign(va) * Math.min(5, Math.abs(va) * 0.18))
        if (Math.abs(va) > 14) this.emit('bounce', Math.abs(va))
        // only a dead-on slam at real speed knocks you off the line
        if (Math.abs(va) > 30 && Math.abs(va) > 0.85 * this.vel.length() + 1) this.smack = true
      } else this.vel.setComponent(a, 0)
      this.hitWall = true
    }
  }

  // ---------------- drawing ----------------
  render(dt, alpha) {
    this.renderPos.lerpVectors(this.prev, this.pos, alpha)
    const gy = groundBelow(this.world, this.renderPos.x, this.renderPos.y + 0.3, this.renderPos.z)
    const hgt = this.renderPos.y - gy
    this.model.update(dt, this, this.renderPos, hgt)
    this.blob.position.set(this.renderPos.x, gy + 0.04, this.renderPos.z)
    this.blob.scale.setScalar(Math.max(0.5, 1 - hgt / 30))
    this.blobFade.value = 0.65 * Math.max(0, 1 - hgt / 25)

    const g = this.grapple
    if (!g) {
      this.line.visible = false
      return
    }
    if (this.model.handOk) _a.copy(this.model.hand)
    else _a.set(this.renderPos.x, this.renderPos.y + 1.55, this.renderPos.z)
    _b.subVectors(g.t.aim, _a)
    const full = _b.length()
    const len = g.phase === 'fire' ? Math.min(g.len, full) : full
    _b.divideScalar(full)
    this.line.visible = true
    this.line.position.copy(_a)
    this.line.quaternion.setFromUnitVectors(_up, _b)
    this.line.scale.set(1, len, 1)
    this.lineLen.value = len
    const want = g.phase === 'fire' ? Math.min(0.9, 0.12 + len * 0.02) : 0
    this.ripple.value += (want - this.ripple.value) * (1 - Math.exp(-(want ? 40 : 14) * dt))
  }
}
