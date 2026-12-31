import * as THREE from 'three/webgpu'

// Style. Moves score points; doing different ones without a break builds heat. Heat multiplies the
// points and makes him faster (player.heat: a higher speed limit and quicker boosts), and it burns
// away on its own, so you have to keep feeding it.

const MOVES = {
  perfect: ['PERFECT', 100, 0.2],
  release: ['CLEAN RELEASE', 40, 0.08],
  launch: ['LAUNCH', 50, 0.09],
  wall: ['WALL RUN', 60, 0.13],
  wallkick: ['WALL KICK', 80, 0.15],
  trick: ['TRICK', 80, 0.12],
  close: ['CLOSE CALL', 90, 0.16],
  fall: ['FREE FALL', 80, 0.14],
  roll: ['ROLL', 40, 0.08],
  gate: ['GATE', 50, 0.08],
  bullseye: ['BULLSEYE', 120, 0.16],
  strike: ['DIRECT HIT', 150, 0.2],
  stopped: ['STOPPED', 300, 0.35],
  caught: ['CAUGHT', 300, 0.35],
  page: ['TORN PAGE', 100, 0.12],
}
const LOSE = { bonk: 0.5, slam: 0.5, splash: 1, bounce: 0.2 }
export const MULT_MAX = 5
const _c = new THREE.Vector3()

export class Combo {
  constructor(world) {
    this.world = world
    this.onMove = null // (label, points, multiplier)
    this.reset()
  }

  reset() {
    this.heat = 0
    this.score = 0
    this.top = 1
    this.recent = []
    this.hold = 0 // seconds before heat starts to burn away
    this.near = null
    this.nearCool = 0
    this.fell = false
  }

  get mult() {
    return Math.min(MULT_MAX, 1 + Math.floor(this.heat * MULT_MAX))
  }

  add(kind, label) {
    const [name, points, heat] = MOVES[kind]
    // the same move again and again is worth less and less
    const id = label ?? kind
    const stale = this.recent.filter((k) => k === id).length
    const worth = [1, 0.7, 0.45, 0.25][Math.min(3, stale)]
    this.recent.push(id)
    if (this.recent.length > 4) this.recent.shift()
    this.heat = Math.min(1, this.heat + heat * worth)
    this.hold = 1.6
    const won = Math.round((points * worth * this.mult) / 5) * 5
    this.score += won
    this.top = Math.max(this.top, this.mult)
    this.onMove?.(label ?? name, won, this.mult)
  }

  // what the player's own events are worth
  event(e) {
    if (e.type === 'release') {
      if (e.v > 0.25) this.add('release')
    } else if (LOSE[e.type]) this.heat *= 1 - LOSE[e.type]
    else if (e.type !== 'gate' && MOVES[e.type]) this.add(e.type)
  }

  update(dt, player) {
    const ground = player.state === 'ground'
    this.hold = Math.max(0, this.hold - dt)
    if (ground) this.heat = Math.max(0, this.heat - 0.45 * dt)
    else if (this.hold === 0) this.heat = Math.max(0, this.heat - 0.09 * dt)

    const v = player.vel.length()
    // a long head-first drop, once per fall
    if (player.state === 'air' && player.vel.y < -44) {
      if (!this.fell) this.add('fall')
      this.fell = true
    } else if (player.vel.y > -10) this.fell = false

    // passing a wall by a hand's breadth at speed, without touching it
    this.nearCool -= dt
    if (ground || player.state === 'wall' || v < 24) this.near = null
    else if (this.nearCool <= 0) {
      player.chest(_c)
      let best = 9
      for (const b of this.world.query(_c.x - 3, _c.z - 3, _c.x + 3, _c.z + 3)) {
        if (b.kind === 'ground' || b.max[1] - b.min[1] < 3) continue
        const dx = Math.max(b.min[0] - _c.x, 0, _c.x - b.max[0])
        const dy = Math.max(b.min[1] - _c.y, 0, _c.y - b.max[1])
        const dz = Math.max(b.min[2] - _c.z, 0, _c.z - b.max[2])
        best = Math.min(best, Math.hypot(dx, dy, dz))
      }
      if (best < 1.7) this.near = best
      else if (this.near !== null && best > 2.4) {
        this.near = null
        this.nearCool = 1.2
        this.add('close')
      }
    }
    player.heat = this.heat
  }
}
