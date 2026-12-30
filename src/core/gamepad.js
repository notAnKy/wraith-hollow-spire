// A gamepad, read once a frame. While playing, its buttons press the same keys the keyboard does
// (input.js), so the rest of the game cannot tell them apart; only the sticks are something new.
// In a menu, the same buttons move and choose instead.
//
// Nothing here runs until the browser reports a gamepad, and a gamepad lying on the desk with a
// drifting stick is ignored until someone really uses it.
export const PLAY_KEYS = {
  0: 'Space', // A: jump, wings
  1: 'KeyQ', // B: dive
  2: 'KeyF', // X: trick
  4: 'ShiftLeft', // left shoulder and trigger: boost, sprint
  6: 'ShiftLeft',
  5: 'KeyE', // right shoulder and trigger: swing
  7: 'KeyE',
  8: 'KeyR', // view: start the race again, back to the Spire
}
const A = 0, B = 1, START = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15
const MOVE_DEAD = 0.18, LOOK_DEAD = 0.12, FULL = 0.95 // sticks rarely reach a clean 0 or 1
const TOUCHED = 0.35 // how far a stick must go to count as picking the gamepad up
const PULL = 0.35, RELEASE = 0.2 // triggers: let go a little after they start to rise, not on the way down
const REPEAT_AFTER = 0.4, REPEAT = 0.13

const kindOf = (id) => (/054c|dualshock|dualsense|playstation|^wireless controller/i.test(id) ? 'ps' : /057e|nintendo|pro controller|joy-?con/i.test(id) ? 'switch' : 'xbox')

// A stick with its dead middle and worn edge taken out, keeping the direction. curve > 1: finer near the middle.
function stick(x, y, dead, curve, out) {
  const l = Math.hypot(x, y)
  const k = l <= dead ? 0 : Math.min(1, (l - dead) / (FULL - dead)) ** curve / l
  out.x = x * k
  out.y = y * k
}

export class Gamepad {
  // on: { device(kind or null), menu(what) -> bool, pause(), lost() }
  constructor(input, on) {
    this.input = input
    this.on = on
    this.using = false // the last thing touched was the gamepad
    this.vibrate = true
    this.index = -1
    this.kind = 'xbox'
    this.held = new Set() // buttons down
    this.stale = new Set() // still down from the menu: no use in play until let go, or A on PLAY would make him jump
    this.nav = null
    this.navIn = 0
    this.mouse = 0
    this.there = [...(navigator.getGamepads?.() ?? [])].some(Boolean) // one already awake while loading
    addEventListener('gamepadconnected', () => (this.there = true))
    addEventListener('gamepaddisconnected', (e) => {
      if (e.gamepad.index !== this.index) return
      const was = this.using
      this.drop()
      if (was) this.on.lost()
    })
    // back to the keyboard and mouse the moment they are used
    addEventListener('keydown', () => this.using && this.drop())
    addEventListener('mousedown', () => this.using && this.drop())
    addEventListener('pointerdown', (e) => e.pointerType !== 'mouse' && this.using && this.drop(), true) // before touch.js hears it
    addEventListener('mousemove', (e) => {
      if (!this.using || this.held.size) return
      this.mouse += Math.abs(e.movementX) + Math.abs(e.movementY)
      if (this.mouse > 40) this.drop() // not for a bumped desk
    })
  }

  drop() {
    if (!this.using) return
    this.using = false
    this.release()
    this.on.device(null)
  }

  release() {
    const i = this.input
    i.pad.clear()
    i.moveX = i.moveY = i.lookX = i.lookY = 0
    this.nav = null
  }

  // The gamepad being used: stay with it until another one is.
  find() {
    let found = null
    for (const p of navigator.getGamepads?.() ?? []) {
      if (!p?.connected || p.buttons.length < 10 || p.axes.length < 4) continue
      if (this.using && p.index === this.index) return p
      if (p.buttons.some((b) => b.pressed && b.value > 0.5) || p.axes.slice(0, 4).some((a) => Math.abs(a) > TOUCHED)) found ??= p
    }
    return found
  }

  // playing: false in every menu
  poll(dt, playing) {
    if (!this.there) return
    this.mouse = Math.max(0, this.mouse - 60 * dt)
    const p = this.find()
    if (!p) return
    if (!this.using || p.index !== this.index) {
      this.using = true
      this.index = p.index
      this.kind = kindOf(p.id)
      this.mouse = 0
      this.held.clear()
      this.on.device(this.kind)
    }
    const input = this.input, before = this.held, now = new Set()
    p.buttons.forEach((b, i) => {
      const v = b.value || (b.pressed ? 1 : 0) // browsers call a trigger pressed at the lightest touch
      if (v > (before.has(i) ? RELEASE : PULL)) now.add(i)
    })
    this.held = now
    const fresh = (i) => now.has(i) && !before.has(i)

    if (!playing) {
      this.steerMenu(p, now, fresh, dt)
      return
    }
    this.nav = null
    stick(p.axes[0], p.axes[1], MOVE_DEAD, 1, _s)
    input.moveX = _s.x
    input.moveY = -_s.y
    stick(p.axes[2], p.axes[3], LOOK_DEAD, 1.7, _s)
    input.lookX = _s.x
    input.lookY = _s.y
    const keys = new Set()
    for (const i of this.stale) if (!now.has(i)) this.stale.delete(i)
    for (const i of now) if (PLAY_KEYS[i] && !this.stale.has(i)) keys.add(PLAY_KEYS[i])
    for (const k of keys) if (!input.pad.has(k)) input.pressed.add(k)
    input.pad = keys
    if (fresh(START)) this.on.pause()
  }

  steerMenu(p, now, fresh, dt) {
    const nav = this.nav, navIn = this.navIn
    this.release()
    this.stale = new Set(now)
    // the directional pad or the left stick, repeating while it is held
    const x = p.axes[0], y = p.axes[1], tilt = 0.55
    const way = now.has(UP) ? 'up' : now.has(DOWN) ? 'down' : now.has(LEFT) ? 'left' : now.has(RIGHT) ? 'right'
      : Math.max(Math.abs(x), Math.abs(y)) < tilt ? null : Math.abs(y) >= Math.abs(x) ? (y < 0 ? 'up' : 'down') : x < 0 ? 'left' : 'right'
    this.nav = way
    if (way && way !== nav) {
      this.navIn = REPEAT_AFTER
      this.on.menu(way)
    } else if (way && (this.navIn = navIn - dt) <= 0) {
      this.navIn = REPEAT
      this.on.menu(way)
    }
    if (fresh(A)) this.on.menu('ok')
    else if (fresh(B)) this.on.menu('back')
    else if (fresh(START)) this.on.menu('start')
  }

  // strong: the deep motor, weak: the light one, 0..1
  rumble(strong, weak, ms) {
    if (!this.using || !this.vibrate) return
    const p = navigator.getGamepads()[this.index]
    p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })?.catch?.(() => {})
  }
}
const _s = { x: 0, y: 0 }
