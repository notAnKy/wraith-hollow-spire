// What the city's events show while they run (src/city): a name, the seconds left and three marks to
// fill, in the place a race keeps its clock; and one short line on a strip of paper when something changes.

const el = (id) => document.getElementById(id)
const NAME = { chase: 'GETAWAY CAR', drone: 'RUNAWAY DRONE' }

export class CityHud {
  constructor() {
    this.box = el('city')
    this.time = el('cityTime')
    this.name = el('cityName')
    this.pips = el('cityPips')
    this.tip = el('cityTip')
    this.shown = ''
  }

  say(text, clock = true) {
    this.tip.textContent = text
    this.tip.classList.toggle('up', !clock)
    this.tip.classList.remove('on')
    void this.tip.offsetWidth // restart the animation
    this.tip.classList.add('on')
  }

  hush() {
    this.tip.classList.remove('on')
  }

  update(city) {
    const on = city.running
    this.box.classList.toggle('on', on)
    if (!on) return
    const left = Math.ceil(city.left), text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
    if (this.time.textContent !== text) this.time.textContent = text
    this.box.classList.toggle('late', left <= 15)
    const now = `${city.kind}${city.thing.done}`
    if (now === this.shown) return
    this.shown = now
    this.name.textContent = NAME[city.kind]
    this.pips.innerHTML = Array.from({ length: city.thing.goal }, (_, i) => `<i class="${i < city.thing.done ? 'on' : ''}"></i>`).join('')
  }
}
