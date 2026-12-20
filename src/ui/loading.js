// The loading bar on the title screen. Work is split into stages, each owning a slice of the bar;
// the bar eases toward where the work is and creeps forward a little inside a stage, so it always
// moves and never jumps back. finish() resolves once the bar has visibly reached 100%.
export function makeLoading() {
  const bar = document.getElementById('loadbar')
  const label = document.getElementById('loadlabel')
  const pct = document.getElementById('loadpct')
  let from = 0, to = 0, target = 0, shown = 0
  let running = true
  let onFull = null
  const tick = () => {
    // creep: slow, and it never reaches the end of the stage on its own
    target = Math.max(target, Math.min(to - 0.004, target + 0.0005))
    shown += (target - shown) * 0.12
    if (target >= 1 && shown > 0.995) shown = 1
    bar.style.width = `${(shown * 100).toFixed(2)}%`
    pct.textContent = `${Math.floor(shown * 100)}%`
    if (shown >= 1 && onFull) {
      onFull()
      onFull = null
      running = false
    }
    if (running) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  return {
    stage(text, a, b) {
      label.textContent = text
      from = a
      to = b
      target = Math.max(target, a)
    },
    // how far through the current stage, 0..1
    at(k, text) {
      if (text) label.textContent = text
      target = Math.max(target, from + (to - from) * Math.min(1, k))
    },
    finish() {
      label.textContent = 'READY'
      from = to = target = 1
      return new Promise((resolve) => (onFull = resolve))
    },
  }
}
