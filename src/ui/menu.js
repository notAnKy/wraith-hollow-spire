import { btn, isTouch, key, padKind } from './keys.js'
import { phone } from '../core/device.js'
import { ROUTES } from '../race/routes.js'
import { clock, medalFor, MEDALS } from '../race/race.js'
// The game's menus: main menu over a live city flyover, the pause menu, and settings that persist.

const DEFAULTS = { quality: 'medium', rain: 'off', slip: 'on', invert: 'off', fps: 'on', sens: 1, keys: 'auto', volume: 0.8, cam: 1, assist: 1, motion: 'off', padSens: 1, rumble: 'on', events: 'on', music: 0.5 }
// a phone starts light, with a clean screen; everything can still be turned up
if (phone) Object.assign(DEFAULTS, { quality: 'low', fps: 'off' })

export function loadSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('wraith.settings') || '{}') }
  } catch {
    return { ...DEFAULTS }
  }
}

export class Menu {
  constructor({ settings, onApply, onPlay, onResume, onRestart, onQuit, onRace, onRetry, onNext, wardrobe }) {
    this.el = document.getElementById('menu')
    this.main = document.getElementById('mainList')
    this.pause = document.getElementById('pauseList')
    this.results = document.getElementById('resultList')
    this.cards = document.getElementById('raceCards')
    this.card = 0
    this.wardrobe = wardrobe
    this.panels = { races: 'panel-races', wardrobe: 'panel-wardrobe', result: 'panel-result', settings: 'panel-settings', controls: 'panel-controls', credits: 'panel-credits' }
    this.settings = settings
    this.cb = { onApply, onPlay, onResume, onRestart, onQuit, onRace, onRetry, onNext }
    this.mode = 'loading'
    this.panel = null
    this.index = 0
    this.row = 0 // the settings line a gamepad is on
    this.shown = null // which controls page was picked by hand

    for (const nav of [this.main, this.pause, this.results]) {
      nav.querySelectorAll('button').forEach((b) => {
        b.addEventListener('mouseenter', () => this.focus(this.buttons().indexOf(b)))
        b.addEventListener('click', () => this.act(b.dataset.act))
      })
    }
    // settings chips and slider
    this.el.querySelectorAll('.chips[data-set]').forEach((chips) => {
      chips.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => this.set(chips.dataset.set, b.dataset.v)))
    })
    for (const slider of this.el.querySelectorAll('input[type=range][data-set]')) {
      slider.addEventListener('input', () => this.set(slider.dataset.set, parseFloat(slider.value)))
    }
    // on a phone a panel covers the list, so it needs its own way out
    for (const [name, id] of Object.entries(this.panels)) {
      if (name === 'result') continue
      const b = document.createElement('button')
      b.className = 'close'
      b.textContent = '✕'
      b.setAttribute('aria-label', 'Close')
      b.addEventListener('click', () => this.openPanel(this.mode === 'result' ? 'result' : null))
      document.getElementById(id).prepend(b)
    }
    this.refresh()

    addEventListener('keydown', (e) => {
      if (this.mode === 'hidden' || this.mode === 'loading') return
      // the race list takes the keys while it's open
      if (this.panel === 'races') {
        const n = ROUTES.length
        if (e.code === 'ArrowDown' || e.code === 'KeyS') this.pickCard((this.card + 1) % n)
        else if (e.code === 'ArrowUp' || e.code === 'KeyW') this.pickCard((this.card + n - 1) % n)
        else if (e.code === 'Enter' || e.code === 'Space') this.cb.onRace(ROUTES[this.card].id)
        else if (e.code === 'Escape' || e.code === 'Backspace') this.openPanel(this.mode === 'result' ? 'result' : null)
        else return
        e.preventDefault()
        return
      }
      if (this.panel === 'wardrobe') {
        const way = { ArrowDown: 'down', KeyS: 'down', ArrowUp: 'up', KeyW: 'up', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Enter: 'ok', Space: 'ok' }[e.code]
        if (way) this.wardrobe.move(way)
        else if (e.code === 'Escape' || e.code === 'Backspace') this.openPanel(null)
        else return
        e.preventDefault()
        return
      }
      const n = this.buttons().length
      if (e.code === 'ArrowDown' || e.code === 'KeyS') this.focus((this.index + 1) % n)
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') this.focus((this.index + n - 1) % n)
      else if (e.code === 'Enter' || e.code === 'Space') this.act(this.buttons()[this.index].dataset.act)
      else if (e.code === 'KeyR' && this.mode === 'result') this.act('retry')
      else if (e.code === 'Escape' || e.code === 'Backspace') {
        if (this.mode === 'result') this.panel === 'result' ? this.act('free') : this.openPanel('result')
        else if (this.panel) this.openPanel(null)
        else if (this.mode === 'pause') this.act('resume')
      } else return
      e.preventDefault()
    })
  }

  // The menu on a gamepad: up, down, left, right, ok, back, start. True if something moved or was chosen.
  pad(what) {
    if (this.mode === 'hidden' || this.mode === 'loading') return false
    if (what === 'start') return this.mode === 'pause' ? (this.act('resume'), true) : false
    const step = what === 'down' ? 1 : what === 'up' ? -1 : 0
    if (this.panel === 'races') {
      const n = ROUTES.length
      if (step) this.pickCard((this.card + step + n) % n)
      else if (what === 'ok') this.cb.onRace(ROUTES[this.card].id)
      else if (what === 'back') this.openPanel(this.mode === 'result' ? 'result' : null)
      else return false
      return true
    }
    if (this.panel === 'wardrobe') {
      if (what !== 'back') return this.wardrobe.move(what)
      this.openPanel(null)
      return true
    }
    if (this.panel === 'settings') {
      const rows = this.rows()
      if (step) this.pickRow((this.row + step + rows.length) % rows.length)
      else if (what === 'back') this.openPanel(this.mode === 'result' ? 'result' : null)
      else return this.turn(rows[this.row], what === 'left' ? -1 : 1, what === 'ok')
      return true
    }
    if (this.panel === 'controls' && (what === 'left' || what === 'right')) {
      const pages = ['keyboard', 'gamepad', 'touch'], at = pages.indexOf(this.shown)
      this.showControls(pages[Math.min(2, Math.max(0, at + (what === 'left' ? -1 : 1)))])
      return true
    }
    const n = this.buttons().length
    if (step) this.focus((this.index + step + n) % n)
    else if (what === 'ok') this.act(this.buttons()[this.index].dataset.act)
    else if (what === 'back') {
      if (this.mode === 'result') this.panel === 'result' ? this.act('free') : this.openPanel('result')
      else if (this.panel) this.openPanel(null)
      else if (this.mode === 'pause') this.act('resume')
      else return false
    } else return false
    return true
  }

  rows() {
    return [...document.querySelectorAll('#panel-settings .row')].filter((r) => r.offsetParent)
  }

  pickRow(i) {
    this.row = i
    this.rows().forEach((r, k) => r.classList.toggle('on', k === i && !!padKind()))
    if (padKind()) this.rows()[i].scrollIntoView({ block: 'nearest' })
  }

  // one step along a settings line; round: past the last choice, start again (the A button)
  turn(row, by, round) {
    const chips = row.querySelector('.chips'), slider = row.querySelector('input')
    if (chips) {
      const all = [...chips.querySelectorAll('button')].map((b) => b.dataset.v)
      const at = all.indexOf(this.settings[chips.dataset.set])
      const to = round ? (at + 1) % all.length : Math.min(all.length - 1, Math.max(0, at + by))
      if (to === at) return false
      this.set(chips.dataset.set, all[to])
      return true
    }
    if (round) return false
    const min = +slider.min, max = +slider.max
    const v = Math.min(max, Math.max(min, this.settings[slider.dataset.set] + by * Math.max(+slider.step, (max - min) / 20)))
    this.set(slider.dataset.set, +v.toFixed(2))
    return true
  }

  activeList() {
    return this.mode === 'pause' ? this.pause : this.mode === 'result' ? this.results : this.main
  }

  buttons() {
    return [...this.activeList().querySelectorAll('button')].filter((b) => !b.hidden)
  }

  open(mode) {
    this.mode = this.el.dataset.mode = mode
    this.el.classList.remove('hidden')
    document.body.classList.add('in-menu')
    for (const nav of [this.main, this.pause, this.results]) nav.hidden = nav !== this.activeList()
    this.openPanel(null)
    this.focus(0)
  }

  focus(i) {
    this.index = i
    this.buttons().forEach((b, k) => b.classList.toggle('on', k === i))
  }

  ready() {
    document.getElementById('loading').classList.add('done')
    document.getElementById('loadtext').classList.add('done')
    document.body.classList.remove('loading')
    this.showMain()
  }

  showMain() {
    this.open('main')
  }

  showPause(racing) {
    document.getElementById('pauseRetry').hidden = !racing
    this.open('pause')
  }

  // r: what race.js hands over at the finish
  showResult(r) {
    this.open('result')
    document.getElementById('resultName').textContent = r.route.name
    const k = r.medal ? MEDALS.indexOf(r.medal) : 3
    const chase = k > 0 ? `${(r.time - r.route.medals[k - 1]).toFixed(2)} s from ${MEDALS[k - 1]}` : 'Nothing left to win but your own time'
    const gap = r.old === null ? '' : r.record ? `${(r.old - r.time).toFixed(2)} s faster than before` : `${(r.time - r.old).toFixed(2)} s behind your best`
    document.getElementById('result').innerHTML = `
      <div class="medal ${r.medal ?? 'none'}">${r.medal ? r.medal.toUpperCase() : 'NO MEDAL'}</div>
      <div><div class="big">${clock(r.time)}</div>
        <div class="note ${r.record ? 'record' : ''}">${r.old === null ? 'First time set. Now beat your ghost.' : r.record ? 'New best. ' + gap : gap}</div></div>
      <div class="rows">
        <div class="row"><span>NEXT</span><span>${chase}</span></div>
        <div class="row"><span>STYLE</span><span>${r.style.toLocaleString('en')}${r.styleRecord ? ' · best yet' : ''}</span></div>
        <div class="row"><span>HIGHEST MULTIPLIER</span><span>×${r.top}</span></div>
        ${r.unlocked ? `<div class="row"><span>IN YOUR WARDROBE</span><span>${r.unlocked}</span></div>` : ''}
      </div>`
    this.openPanel('result')
  }

  // times: the saved bests, by race id
  fillRaces(bestOf) {
    this.cards.innerHTML = ROUTES.map((r) => {
      const best = bestOf(r), won = best ? medalFor(r, best.time) : null
      const from = won ? MEDALS.indexOf(won) : 9
      return `<button class="card" data-race="${r.id}"><h4>${r.name}</h4><span class="best">${best ? clock(best.time) : 'NOT RUN'}</span><p>${r.about}</p><p></p>
        <div class="goals">${MEDALS.map((m, i) => `<span class="${m} ${i >= from ? 'won' : ''}"><i></i>${clock(r.medals[i])}</span>`).join('')}</div></button>`
    }).join('')
    ;[...this.cards.children].forEach((c, i) => {
      c.addEventListener('mouseenter', () => this.pickCard(i))
      c.addEventListener('click', () => this.cb.onRace(c.dataset.race))
    })
    this.pickCard(this.card)
  }

  pickCard(i) {
    this.card = i
    ;[...this.cards.children].forEach((c, k) => c.classList.toggle('on', k === i))
  }

  hide() {
    this.mode = 'hidden'
    this.el.classList.add('hidden')
    document.body.classList.remove('in-menu')
    this.openPanel(null)
  }

  openPanel(name) {
    if (this.panel === 'wardrobe' && name !== 'wardrobe') this.wardrobe.close()
    this.panel = name
    this.el.dataset.panel = name ?? ''
    for (const [key, id] of Object.entries(this.panels)) document.getElementById(id).hidden = key !== name
    if (name === 'settings') this.pickRow(0)
    if (name === 'wardrobe') this.wardrobe.open()
    if (name === 'controls') this.showControls(padKind() ? 'gamepad' : isTouch() ? 'touch' : 'keyboard')
  }

  act(what) {
    if (what === 'play') this.cb.onPlay()
    else if (what === 'resume') this.cb.onResume()
    else if (what === 'restart') this.cb.onRestart()
    else if (what === 'free') this.cb.onRestart()
    else if (what === 'retry') this.cb.onRetry()
    else if (what === 'next') this.cb.onNext()
    else if (what === 'quit') this.cb.onQuit()
    else if (this.panels[what]) this.openPanel(this.panel !== what ? what : this.mode === 'result' ? 'result' : null)
  }

  set(key, value) {
    this.settings[key] = value
    localStorage.setItem('wraith.settings', JSON.stringify(this.settings))
    this.refresh()
    this.cb.onApply(this.settings, key)
  }

  refresh() {
    document.querySelectorAll('#controlTabs button').forEach((b) => (b.onclick ??= () => this.showControls(b.dataset.v)))
    this.el.querySelectorAll('.chips[data-set]').forEach((chips) => {
      const v = this.settings[chips.dataset.set]
      chips.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v))
    })
    for (const slider of this.el.querySelectorAll('input[type=range][data-set]')) slider.value = this.settings[slider.dataset.set]
  }

  showControls(which) {
    this.shown = which
    this.fillControls()
  }

  // the controls page, with the labels printed on this keyboard (AZERTY shows ZQSD) or gamepad
  fillControls() {
    const k = (code) => key(code)
    const page = this.shown ?? 'keyboard'
    document.querySelectorAll('#controlTabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === page))
    const rows = page === 'touch' ? [
      ['LEFT THUMB', 'Put it down anywhere on the left and push: move, steer the glide. Push far to run'],
      ['RIGHT THUMB', 'Drag to look around. Dragging on a button works too'],
      ['SWING', 'In the air: hold to swing, let go on the upswing to fly'],
      ['ZIP', 'The same button on the ground: zip up to the ledge you aim at'],
      ['JUMP', 'Hold for higher. In the air it opens and folds the wings'],
      ['BOOST', 'A burst of speed in the air and gliding'],
      ['DIVE', 'Dive with the wings open'],
      ['TRICK', 'A trick in the air'],
      ['INTO A WALL', 'Push the stick at it: run up it, or along it at an angle'],
      ['LOOK DOWN FALLING', 'Plunge head first, faster'],
      ['PULL BACK', 'Falling: brake. Gliding: pull up, trade speed for height'],
    ] : page === 'gamepad' ? [
      ['RIGHT STICK', 'Look around'],
      ['LEFT STICK', 'Move · steer the glide'],
      [btn('swing'), 'In the air: hold to swing, let go on the upswing to fly. On the ground: zip up to the ledge you aim at'],
      [btn('jump'), 'Jump, hold for higher · open and close the wings · spring off the swing line or a wall'],
      [btn('boost'), 'Boost in the air and gliding · hold to sprint on foot'],
      [btn('dive'), 'Dive'],
      [btn('trick'), 'Trick'],
      ['STICK INTO A WALL', 'Run up it, or along it at an angle'],
      ['LOOK DOWN FALLING', 'Plunge head first, faster'],
      ['STICK BACK', 'Falling: brake. Gliding: pull up, trade speed for height'],
      [btn('again'), 'Back to the Spire · in a race: start again'],
      [btn('pause'), 'Pause'],
    ] : [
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
      [k('KeyR'), 'Back to the Spire · in a race: start again'],
      ['G', 'Cycle graphics quality'],
      ['ESC', 'Pause'],
    ]
    document.getElementById('keys').innerHTML = rows.map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join('')
  }
}
