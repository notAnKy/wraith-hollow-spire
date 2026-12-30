import { key } from './keys.js'
import { ROUTES } from '../race/routes.js'
import { clock, medalFor, MEDALS } from '../race/race.js'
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
  constructor({ settings, onApply, onPlay, onResume, onRestart, onQuit, onRace, onRetry, onNext }) {
    this.el = document.getElementById('menu')
    this.main = document.getElementById('mainList')
    this.pause = document.getElementById('pauseList')
    this.results = document.getElementById('resultList')
    this.cards = document.getElementById('raceCards')
    this.card = 0
    this.panels = { races: 'panel-races', result: 'panel-result', settings: 'panel-settings', controls: 'panel-controls', credits: 'panel-credits' }
    this.settings = settings
    this.cb = { onApply, onPlay, onResume, onRestart, onQuit, onRace, onRetry, onNext }
    this.mode = 'loading'
    this.panel = null
    this.index = 0

    for (const nav of [this.main, this.pause, this.results]) {
      nav.querySelectorAll('button').forEach((b) => {
        b.addEventListener('mouseenter', () => this.focus(this.buttons().indexOf(b)))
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

  activeList() {
    return this.mode === 'pause' ? this.pause : this.mode === 'result' ? this.results : this.main
  }

  buttons() {
    return [...this.activeList().querySelectorAll('button')].filter((b) => !b.hidden)
  }

  open(mode) {
    this.mode = mode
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
    this.panel = name
    for (const [key, id] of Object.entries(this.panels)) document.getElementById(id).hidden = key !== name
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
      [k('KeyR'), 'Back to the Spire · in a race: start again'],
      ['G', 'Cycle graphics quality'],
      ['ESC', 'Pause'],
    ]
    document.getElementById('keys').innerHTML = rows.map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join('')
  }
}
