// Fingers. The left thumb gets a stick wherever it lands, the right thumb drags to look around, and
// the buttons press the same keys the keyboard does (input.js). A thumb holding a button can still
// drag to look, so you can steer the view while you swing.
import { phone } from './device.js'

const REACH = 50 // how far the stick travels, in screen pixels
const DEAD = 0.16
const SPRINT = 1.45 // pushed well past the ring: he runs
const LOOK = 3.4 // a finger crosses far fewer pixels than a mouse
const SLIP = 7 // a thumb pressing a button wobbles: this much of that is ignored

export class Touch {
  // on: { device(using), pause() }
  constructor(input, on) {
    this.input = input
    this.on = on
    this.using = false
    this.vibrate = true
    this.layer = document.getElementById('touch')
    this.ring = document.getElementById('stick')
    this.knob = this.ring.firstElementChild
    this.jump = this.layer.querySelector('[data-key=Space]')
    this.swing = this.layer.querySelector('[data-key=KeyE]')
    this.fingers = new Map() // what each finger on the glass is doing
    this.stick = null

    addEventListener('pointerdown', (e) => this.use(e.pointerType !== 'mouse'), true)
    addEventListener('pointermove', (e) => e.pointerType === 'mouse' && (e.movementX || e.movementY) && this.use(false), true)
    addEventListener('keydown', () => this.use(false))
    const hear = (type, f) => this.layer.addEventListener(type, f)
    hear('pointerdown', (e) => this.press(e))
    hear('pointermove', (e) => this.drag(e))
    for (const type of ['pointerup', 'pointercancel']) hear(type, (e) => this.lift(e))
    hear('contextmenu', (e) => e.preventDefault())
    // another app, a call, the screen going dark
    document.addEventListener('visibilitychange', () => document.hidden && this.using && on.pause())
    if (phone) this.use(true)
  }

  use(yes) {
    if (yes === this.using) return
    this.using = yes
    this.release()
    this.on.device(yes)
  }

  press(e) {
    if (e.pointerType === 'mouse') return
    e.preventDefault()
    const button = e.target.closest('button')
    if (button?.dataset.act === 'pause') return this.on.pause()
    this.layer.setPointerCapture(e.pointerId)
    const f = { x: e.clientX, y: e.clientY, role: 'look', button: null, slip: 0 }
    if (button) {
      f.button = button
      f.slip = SLIP
      button.classList.add('on')
      this.input.pressed.add(button.dataset.key)
    } else if (e.clientX < innerWidth * 0.45 && !this.stick) {
      f.role = 'stick'
      this.stick = f
      f.cx = e.clientX
      f.cy = e.clientY
      this.ring.classList.add('on')
    }
    this.fingers.set(e.pointerId, f)
    this.apply()
  }

  drag(e) {
    const f = this.fingers.get(e.pointerId)
    if (!f) return
    const dx = e.clientX - f.x, dy = e.clientY - f.y
    if (f.role === 'look') {
      if (f.slip > 0) {
        if (Math.hypot(dx, dy) < f.slip) return
        f.slip = 0
      } else {
        this.input.mouseDX += dx * LOOK
        this.input.mouseDY += dy * LOOK * 0.8
      }
    }
    f.x = e.clientX
    f.y = e.clientY
    if (f.role === 'stick') this.apply()
  }

  lift(e) {
    const f = this.fingers.get(e.pointerId)
    if (!f) return
    this.fingers.delete(e.pointerId)
    f.button?.classList.remove('on')
    if (f === this.stick) {
      this.stick = null
      this.ring.classList.remove('on')
    }
    this.apply()
  }

  // what the fingers add up to, handed to input.js
  apply() {
    const input = this.input, s = this.stick
    const keys = new Set()
    for (const f of this.fingers.values()) if (f.button) keys.add(f.button.dataset.key)
    let x = 0, y = 0, far = 0
    if (s) {
      x = (s.x - s.cx) / REACH
      y = (s.y - s.cy) / REACH
      far = Math.hypot(x, y)
      const k = far > DEAD ? Math.min(1, (far - DEAD) / (1 - DEAD)) / far : 0
      const show = far > 1 ? REACH / far : REACH
      this.ring.style.transform = `translate(${s.cx}px, ${s.cy}px)`
      this.knob.style.transform = `translate(${x * show}px, ${y * show}px)`
      x *= k
      y *= k
    }
    const run = far > SPRINT
    this.ring.classList.toggle('run', run)
    if (run) keys.add('ShiftLeft') // held, not pressed: running, never a boost
    input.pad = keys
    input.moveX = x
    input.moveY = y ? -y : 0
  }

  release() {
    for (const f of this.fingers.values()) f.button?.classList.remove('on')
    this.fingers.clear()
    this.stick = null
    this.ring.classList.remove('on', 'run')
    this.input.pad.clear()
    this.input.moveX = this.input.moveY = 0
  }

  // once a frame: let go of everything in the menus; the two big buttons say what they do right now
  update(playing, player) {
    if (!this.using) return
    if (!playing) {
      if (this.fingers.size) this.release()
      return
    }
    const s = player.state
    this.say(this.jump, s === 'air' ? 'WINGS' : s === 'glide' ? 'FOLD' : 'JUMP')
    this.say(this.swing, s === 'ground' ? 'ZIP' : 'SWING')
  }

  say(button, word) {
    if (button.textContent !== word) button.textContent = word
  }

  // phones have one motor and no strength to set, so only the length counts (iPhones have no vibration here)
  buzz(ms) {
    if (this.using && this.vibrate) navigator.vibrate?.(Math.round(ms))
  }

  // the whole screen, sideways. Only on a tap, and only where the browser can (not on iPhones).
  fill() {
    const el = document.documentElement
    if (document.fullscreenElement || !el.requestFullscreen) return
    el.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {})
  }
}
