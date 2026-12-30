import { key } from './keys.js'
// The game's menus: main menu over a live city flyover, the pause menu, and settings that persist.

const DEFAULTS = { quality: 'medium', rain: 'off', slip: 'on', invert: 'off', fps: 'on', sens: 1, keys: 'auto', volume: 0.8, cam: 1, assist: 1, motion: 'off' }

export function loadSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('wraith.settings') || '{}') }
  } catch {
    return { ...DEFAULTS }
  }
}

export class Menu {
  constructor({ settings, onApply, onPlay, onResume, onRestart, onQuit }) {
    this.el = document.getElementById('menu')
    this.main = document.getElementById('mainList')
    this.pause = document.getElementById('pauseList')
    this.panels = { settings: 'panel-settings', controls: 'panel-controls', credits: 'panel-credits' }
    this.settings = settings
    this.cb = { onApply, onPlay, onResume, onRestart, onQuit }
    this.mode = 'loading'
    this.panel = null
    this.index = 0

    for (const nav of [this.main, this.pause]) {
      nav.querySelectorAll('button').forEach((b, i) => {
        b.addEventListener('mouseenter', () => this.focus(i))
        b.addEventListener('click', () => this.act(b.dataset.act))
      })
    }
    // settings chips and slider
    this.el.querySelectorAll('.chips').forEach((chips) => {
      chips.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => this.set(chips.dataset.set, b.dataset.v)))
    })
    for (const slider of this.el.querySelectorAll('input[type=range][data-set]')) {
      slider.addEventListener('input', () => this.set(slider.dataset.set, parseFloat(slider.value)))
    }
    this.refresh()

    addEventListener('keydown', (e) => {
      if (this.mode === 'hidden' || this.mode === 'loading') return
      const list = this.activeList()
      const n = list.querySelectorAll('button').length
      if (e.code === 'ArrowDown' || e.code === 'KeyS') this.focus((this.index + 1) % n)
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') this.focus((this.index + n - 1) % n)
      else if (e.code === 'Enter' || e.code === 'Space') this.act(list.querySelectorAll('button')[this.index].dataset.act)
      else if (e.code === 'Escape' || e.code === 'Backspace') {
        if (this.panel) this.openPanel(null)
        else if (this.mode === 'pause') this.act('resume')
      } else return
      e.preventDefault()
    })
  }

  activeList() {
    return this.mode === 'pause' ? this.pause : this.main
  }

  focus(i) {
    this.index = i
    this.activeList().querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i))
  }

  ready() {
    document.getElementById('loading').classList.add('done')
    document.getElementById('loadtext').classList.add('done')
    document.body.classList.remove('loading')
    this.showMain()
  }

  showMain() {
    this.mode = 'main'
    this.el.classList.remove('hidden')
    document.body.classList.add('in-menu')
    this.main.hidden = false
    this.pause.hidden = true
    this.openPanel(null)
    this.focus(0)
  }

  showPause() {
    this.mode = 'pause'
    this.el.classList.remove('hidden')
    document.body.classList.add('in-menu')
    this.main.hidden = true
    this.pause.hidden = false
    this.openPanel(null)
    this.focus(0)
  }

  hide() {
    this.mode = 'hidden'
    this.el.classList.add('hidden')
    document.body.classList.remove('in-menu')
    this.openPanel(null)
  }

  openPanel(name) {
    this.panel = name
    for (const [key, id] of Object.entries(this.panels)) document.getElementById(id).hidden = key !== name
  }

  act(what) {
    if (what === 'play') this.cb.onPlay()
    else if (what === 'resume') this.cb.onResume()
    else if (what === 'restart') this.cb.onRestart()
    else if (what === 'quit') this.cb.onQuit()
    else if (this.panels[what]) this.openPanel(this.panel === what ? null : what)
  }

  set(key, value) {
    this.settings[key] = value
    localStorage.setItem('wraith.settings', JSON.stringify(this.settings))
    this.refresh()
    this.cb.onApply(this.settings, key)
  }

  refresh() {
    this.el.querySelectorAll('.chips').forEach((chips) => {
      const v = this.settings[chips.dataset.set]
      chips.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v))
    })
    for (const slider of this.el.querySelectorAll('input[type=range][data-set]')) slider.value = this.settings[slider.dataset.set]
  }

  // the controls page, with the labels printed on this keyboard (AZERTY shows ZQSD)
  fillControls() {
    const k = (code) => key(code)
    const rows = [
      ['MOUSE', 'Look around'],
      [k('KeyW') + k('KeyA') + k('KeyS') + k('KeyD'), 'Move · steer the glide'],
      [k('KeyE') + ' / RIGHT MOUSE', 'In the air: hold to swing, let go on the upswing to fly. On the ground: zip up to the ledge you aim at'],
      ['SPACE', 'Jump, hold for higher · open and close the wings · spring off the swing line or a wall'],
      [k('KeyW') + ' INTO A WALL', 'Run up it, or along it at an angle'],
      ['LOOK DOWN FALLING', 'Plunge head first, faster'],
      [k('KeyS') + ' FALLING', 'Spread out and brake'],
      [k('KeyW') + ' WHILE GLIDING', 'Tap to boost ahead · hold to thrust'],
      [k('KeyS') + ' WHILE GLIDING', 'Pull up: trade speed for height'],
      [k('KeyQ'), 'Dive'],
      ['SHIFT', 'Boost in the air · sprint on foot'],
      [k('KeyR'), 'Back to the Spire'],
      ['G', 'Cycle graphics quality'],
      ['ESC', 'Pause'],
    ]
    document.getElementById('keys').innerHTML = rows.map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join('')
  }
}
