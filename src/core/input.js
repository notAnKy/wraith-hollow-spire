// Keyboard + mouse state, and what a gamepad (gamepad.js) or fingers (touch.js) add to it. "pressed" edges survive until a physics step consumes them,
// so a quick tap is never lost between fixed steps.
const BLOCK = new Set(['Space', 'KeyQ', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])
const MOUSE = ['Mouse0', 'Mouse1', 'Mouse2']

export class Input {
  constructor(el) {
    this.el = el
    this.down = new Set()
    this.pressed = new Set()
    this.mouseDX = 0
    this.mouseDY = 0
    this.locked = false
    this.pad = new Set() // keys held through the buttons of a gamepad or the screen
    this.moveX = this.moveY = 0 // left stick, -1..1, forward and right positive
    this.lookX = this.lookY = 0 // right stick, right and down positive

    addEventListener('keydown', (e) => {
      if (BLOCK.has(e.code)) e.preventDefault()
      if (!e.repeat) this.pressed.add(e.code)
      this.down.add(e.code)
    })
    addEventListener('keyup', (e) => this.down.delete(e.code))
    addEventListener('blur', () => this.down.clear())

    el.addEventListener('mousedown', (e) => {
      if (!this.locked) {
        el.requestPointerLock?.()?.catch?.(() => {})
        return
      }
      const code = MOUSE[e.button]
      if (!code) return
      this.down.add(code)
      this.pressed.add(code)
    })
    addEventListener('mouseup', (e) => this.down.delete(MOUSE[e.button]))
    el.addEventListener('contextmenu', (e) => e.preventDefault())
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === el
      if (!this.locked) this.down.clear()
    })
    addEventListener('mousemove', (e) => {
      if (!this.locked) return
      this.mouseDX += e.movementX
      this.mouseDY += e.movementY
    })
  }

  isDown(...codes) {
    for (const c of codes) if (this.down.has(c) || this.pad.has(c)) return true
    return false
  }

  wasPressed(...codes) {
    for (const c of codes) if (this.pressed.has(c)) return true
    return false
  }

  consumePressed() {
    this.pressed.clear()
  }

  endFrame() {
    this.mouseDX = 0
    this.mouseDY = 0
  }
}
