import * as THREE from 'three/webgpu'
import { btn, key, moveKeys, onLayout, padKind } from './ui/keys.js'

const _p = new THREE.Vector3()
const LABEL = { ground: 'ground', air: 'falling', glide: 'gliding', grapple: 'grapple', wall: 'wall run' }

export class Hud {
  constructor() {
    this.el = (id) => document.getElementById(id)
    this.speed = this.el('speed')
    this.alt = this.el('alt')
    this.state = this.el('state')
    this.marker = this.el('marker')
    this.flashEl = this.el('flash')
    this.help = this.el('help')
    this.pips = [...document.querySelectorAll('.pip i')]
    this.flashTimer = 0
    this.renderHelp()
    onLayout(() => this.renderHelp())
    addEventListener('keydown', (e) => {
      if (e.code === 'KeyH') this.help.style.display = this.help.style.display === 'none' ? '' : 'none'
    })
  }

  // The key card: the few things you need while playing, printed for this keyboard or gamepad (keys.js).
  renderHelp() {
    const pad = padKind()
    const rows = pad ? [
      ['L STICK', 'move'],
      [btn('swing'), 'swing · zip up'],
      [btn('jump'), 'jump · wings'],
      [btn('boost'), 'boost'],
      [btn('dive'), 'dive'],
      [btn('trick'), 'trick'],
    ] : [
      [moveKeys(), 'move'],
      [key('KeyE'), 'swing · zip up'],
      ['SPACE', 'jump · wings'],
      ['SHIFT', 'boost'],
      [key('KeyQ'), 'dive'],
      [key('KeyF'), 'trick'],
    ]
    const more = pad ? [[btn('again'), 'back to the Spire'], [btn('pause'), 'pause']]
      : [[key('KeyR'), 'back to the Spire'], ['ESC', 'pause'], [key('KeyH'), 'hide this']]
    const caps = (list) => list.map(([k, t]) => `<kbd>${k}</kbd><span>${t}</span>`).join('')
    this.help.innerHTML = `${caps(rows)}<hr>${caps(more)}`
  }

  flash(text) {
    this.flashEl.textContent = text
    this.flashEl.classList.add('on')
    this.flashTimer = 0.35
  }

  update(dt, player, camera) {
    const v = player.vel.length()
    this.speed.firstChild.nodeValue = v.toFixed(0)
    this.alt.textContent = `${player.pos.y.toFixed(0)} M`
    let label = LABEL[player.state]
    if (player.state === 'glide' && player.diving) label = 'diving'
    if (player.perched) label = 'perched'
    if (player.grapple && player.grapple.mode === 'swing') label = 'swinging'
    else if (player.grapple && (player.grapple.queued || player.grapple.held)) label = 'launch ready'
    this.state.textContent = label
    this.pips.forEach((pip, i) => (pip.style.width = `${Math.min(1, Math.max(0, player.boost - i)) * 100}%`))

    const t = player.grapple ? null : player.target
    if (t) {
      _p.copy(t.aim).project(camera)
      if (_p.z < 1) {
        this.marker.style.display = 'block'
        this.marker.classList.toggle('perch', t.perch)
        this.marker.classList.toggle('wall', !!t.wall)
        this.marker.style.left = `${((_p.x + 1) / 2) * innerWidth}px`
        this.marker.style.top = `${((1 - _p.y) / 2) * innerHeight}px`
      } else this.marker.style.display = 'none'
    } else this.marker.style.display = 'none'

    if (this.flashTimer > 0) {
      this.flashTimer -= dt
      if (this.flashTimer <= 0) this.flashEl.classList.remove('on')
    }
  }
}
