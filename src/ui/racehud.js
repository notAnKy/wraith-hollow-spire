import * as THREE from 'three/webgpu'
import { clock, MISS } from '../race/race.js'
import { MULT_MAX } from '../race/combo.js'

// What a race shows while you fly: the clock and gate count at the top, an arrow to the next gate,
// and the style meter on the right. Everything stays at the edges, clear of Wraith.

const el = (id) => document.getElementById(id)
const _p = new THREE.Vector3()
const MEDAL_NAME = { gold: 'GOLD', silver: 'SILVER', bronze: 'BRONZE' }
const replay = (node, cls) => {
  node.classList.remove(cls)
  void node.offsetWidth // restart the animation
  node.classList.add(cls)
}

export class RaceHud {
  constructor() {
    this.box = el('race')
    this.time = el('raceTime')
    this.count = el('raceGates')
    this.goal = el('raceGoal')
    this.split = el('raceSplit')
    this.big = el('raceBig')
    this.arrow = el('gateArrow')
    this.dist = el('gateDist')
    this.style = el('style')
    this.mult = el('styleMult')
    this.bar = el('styleBar')
    this.moves = el('styleMoves')
    this.shown = 1
  }

  // one big word in the middle: 3, 2, 1, GO
  shout(text) {
    this.big.textContent = text
    replay(this.big, 'on')
  }

  gate(delta, how) {
    if (how === 'miss') {
      this.split.textContent = `MISSED +${MISS}`
      this.split.className = 'bad'
    } else if (delta === null) {
      this.split.textContent = how === 'bullseye' ? 'BULLSEYE' : ''
      this.split.className = 'good'
    } else {
      this.split.textContent = `${delta <= 0 ? '−' : '+'}${Math.abs(delta).toFixed(2)}`
      this.split.className = delta <= 0 ? 'good' : 'bad'
    }
    if (this.split.textContent) replay(this.split, 'on')
  }

  move(label, points, mult) {
    const row = document.createElement('div')
    row.innerHTML = `<b>${label}</b> +${points}`
    this.moves.prepend(row)
    while (this.moves.children.length > 3) this.moves.lastChild.remove()
    setTimeout(() => row.remove(), 1500)
    if (mult > this.shown) replay(this.mult, 'up')
  }

  // elsewhere: something to point at when there is no race (src/city)
  update(race, combo, camera, elsewhere) {
    const on = race.active
    this.box.classList.toggle('on', on)
    if (on) {
      this.time.textContent = clock(race.clock)
      this.count.textContent = `GATE ${Math.min(race.i + 1, race.path.length)} / ${race.path.length}`
      // the medal still within reach
      const k = race.route.medals.findIndex((m) => race.clock <= m)
      const name = ['gold', 'silver', 'bronze'][k]
      this.goal.textContent = name ? `${MEDAL_NAME[name]} ${clock(race.route.medals[k])}` : 'FINISH IT'
      this.goal.className = name ?? 'none'
    }
    this.arrow.classList.toggle('city', !race.active && !!elsewhere?.running)
    this.arrow.classList.toggle('page', !race.active && !!elsewhere?.page)
    this.pointTo(race.target ?? elsewhere?.target, camera)

    this.style.classList.toggle('on', combo.heat > 0.02)
    if (combo.mult !== this.shown || !this.mult.textContent) {
      this.shown = combo.mult
      this.mult.textContent = `×${this.shown}`
      this.style.dataset.m = this.shown
    }
    const part = combo.heat >= 1 ? 1 : (combo.heat * MULT_MAX) % 1
    this.bar.style.transform = `scaleX(${part.toFixed(3)})`
  }

  // on screen: a small tag above the gate. Off screen: an arrow at the edge, pointing the way to turn.
  pointTo(at, camera) {
    this.arrow.style.display = at ? 'block' : 'none'
    if (!at) return
    const far = camera.position.distanceTo(at)
    _p.copy(at).applyMatrix4(camera.matrixWorldInverse)
    const behind = _p.z > 0
    _p.copy(at).project(camera)
    let x = _p.x, y = _p.y
    if (behind) {
      x = -x
      y = -y
    }
    const off = behind || Math.abs(x) > 0.86 || Math.abs(y) > 0.8
    this.arrow.classList.toggle('off', off)
    if (off) {
      const k = Math.max(Math.abs(x) / 0.86, Math.abs(y) / 0.72, 1e-3)
      x /= k
      y /= k
      this.arrow.style.setProperty('--turn', `${Math.atan2(x * innerWidth, y * innerHeight)}rad`)
    }
    this.arrow.style.left = `${((x + 1) / 2) * innerWidth}px`
    this.arrow.style.top = `${((1 - y) / 2) * innerHeight}px`
    this.arrow.style.opacity = off ? 1 : Math.min(1, Math.max(0, (far - 14) / 20))
    this.dist.textContent = `${far.toFixed(0)} M`
  }
}
