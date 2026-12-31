import { TOTAL } from '../city/pages.js'
import { CUTS } from '../hero/looks.js'

// The wardrobe panel: a row of capes, a row of suits, and Wraith himself beside it trying on whatever
// is picked. Pieces he hasn't earned can be tried on too, so you can see what you are working toward;
// only his own can be worn out of the door.

const el = (id) => document.getElementById(id)
const INK = '#0b0710'
const SHORT = { pages: ['PAGE', 'PAGES'], cars: ['CAR', 'CARS'], drones: ['DRONE', 'DRONES'], golds: ['GOLD', 'GOLDS'] }

function capePicture(o) {
  const hem = CUTS[o.cut].map((l, i) => `${7 + i * 5.75},${(14 + l * 30).toFixed(1)}`)
  const folds = [20, 30, 40].map((x) => `M${30 + (x - 30) * 0.45} 14L${x} 44`).join('')
  return `<path d="M21 8Q30 13 39 8L${hem.slice().reverse().join('L')}Z" fill="${o.chip[0]}"/>
    <path d="M33 11L39 8L${hem.slice(5).reverse().join('L')}Z" fill="${o.chip[1]}"/>
    <path d="${folds}" stroke="${INK}" stroke-width="1.3" fill="none"/>
    <path d="M21 8Q30 13 39 8L${hem.slice().reverse().join('L')}Z" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>`
}
function suitPicture(o) {
  const body = 'M8 60L11 38Q13 30 24 28L36 28Q47 30 49 38L52 60Z'
  return `<path d="${body}" fill="${o.chip[0]}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M20 17Q20 5 30 5Q40 5 40 17L37 26Q30 31 23 26Z" fill="${o.chip[0]}" stroke="${INK}" stroke-width="2.6"/>
    <path d="M22 19Q30 24 38 19" stroke="${o.chip[1]}" stroke-width="2.2" fill="none"/>
    <path d="M24 15.5L28.5 17M36 15.5L31.5 17" stroke="#fff" stroke-width="2.2"/>
    <path d="M24 41Q30 34 36 41M30 36L30 49" stroke="${o.chip[1]}" stroke-width="2.4" fill="none"/>`
}

export class WardrobePanel {
  constructor(wardrobe) {
    this.w = wardrobe
    this.box = el('panel-wardrobe')
    this.rows = { cape: el('pegsCape'), suit: el('pegsSuit') }
    this.kind = 'cape'
    this.at = { cape: 0, suit: 0 }
    el('pieceWear').addEventListener('click', () => this.wear())
    this.badge()
  }

  open() {
    this.kind = 'cape'
    for (const kind of ['cape', 'suit']) this.at[kind] = this.w.list(kind).findIndex((o) => o.id === this.w.worn[kind])
    this.draw()
    this.pick('cape', this.at.cape)
  }

  close() {
    this.w.show()
    this.badge()
  }

  draw() {
    const { pages } = this.w.stats()
    el('tallyCount').textContent = `${pages} / ${TOTAL}`
    el('tallyBar').style.width = `${(pages / TOTAL) * 100}%`
    for (const kind of ['cape', 'suit']) {
      this.rows[kind].innerHTML = this.w.list(kind).map((o) => {
        const mine = this.w.has(o), [what, n] = Object.entries(o.needs ?? { pages: 0 })[0]
        const fresh = mine && !this.w.seen.has(o.id)
        return `<button class="peg ${mine ? '' : 'locked'} ${this.w.worn[kind] === o.id ? 'worn' : ''}" data-id="${o.id}" aria-label="${o.name}">
          <svg viewBox="0 0 60 66">${kind === 'cape' ? capePicture(o) : suitPicture(o)}</svg>${mine ? (fresh ? '<b>NEW</b>' : '') : `<i>${n} ${SHORT[what][n === 1 ? 0 : 1]}</i>`}</button>`
      }).join('')
      ;[...this.rows[kind].children].forEach((b, i) => {
        b.addEventListener('mouseenter', () => this.pick(kind, i))
        b.addEventListener('click', () => {
          this.pick(kind, i)
          this.wear()
        })
      })
    }
  }

  get piece() {
    return this.w.list(this.kind)[this.at[this.kind]]
  }

  // show a piece: on him, and in words
  pick(kind, i) {
    this.kind = kind
    this.at[kind] = i
    const o = this.piece, missing = this.w.missing(o)
    for (const k of ['cape', 'suit']) [...this.rows[k].children].forEach((b, n) => b.classList.toggle('on', k === kind && n === i))
    this.w.show(kind, o.id)
    this.w.look(o.id)
    el('pieceName').textContent = o.name
    el('pieceAbout').textContent = o.about
    const worn = this.w.worn[kind] === o.id, b = el('pieceWear')
    b.textContent = missing ?? (worn ? 'WEARING IT' : 'WEAR IT')
    b.className = missing ? 'locked' : worn ? 'worn' : ''
  }

  wear() {
    if (!this.w.wear(this.kind, this.piece.id)) return false
    this.draw()
    this.pick(this.kind, this.at[this.kind])
    return true
  }

  // up, down, left, right, ok. True if something moved or was put on.
  move(what) {
    const n = this.w.list(this.kind).length, at = this.at[this.kind]
    if (what === 'left' || what === 'right') this.pick(this.kind, (at + (what === 'left' ? n - 1 : 1)) % n)
    else if (what === 'up' || what === 'down') {
      const to = this.kind === 'cape' ? 'suit' : 'cape'
      this.w.show()
      this.pick(to, this.w.list(to).findIndex((o) => o.id === this.w.worn[to]))
    } else if (what === 'ok') return this.wear()
    else return false
    return true
  }

  // a mark on the menu's own button while something new hangs there
  badge() {
    const n = this.w.unseen
    document.querySelectorAll('[data-act=wardrobe]').forEach((b) => b.classList.toggle('new', n > 0))
  }
}
