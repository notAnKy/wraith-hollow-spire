// The loading bar on the title screen. Work is split into stages, each owning a slice of the bar;
// the bar eases toward where the work is and creeps forward a little inside a stage, so it always
// moves and never jumps back. finish() resolves once the bar has visibly reached 100%.
//
// Under it, the time left: what remains of the download at this connection's speed, plus the work
// after it, which takes as long as it did last time on this computer.
const WORK = 'wraith.loadwork'
const DEFAULT_WORK = 6

export function makeLoading() {
  const bar = document.getElementById('loadbar')
  const label = document.getElementById('loadlabel')
  const pct = document.getElementById('loadpct')
  const leftText = document.getElementById('loadleft')
  let from = 0, to = 0, target = 0, shown = 0
  let running = true
  let onFull = null
  let downloadStage = false

  let work = DEFAULT_WORK
  try {
    work = Math.min(60, Math.max(1, Number(localStorage.getItem(WORK)) || DEFAULT_WORK))
  } catch { /* storage is blocked: use the default */ }
  const now = () => performance.now() / 1000
  const began = now()
  let share = 0 // of the download
  // Speed is measured from a moment after the start: what the browser fetched before this script ran
  // arrives all at once and would make the connection look far too fast.
  let mark = null
  let workBegan = null
  let stageBegan = 0, step = 0 // the current stage: when it began, how far it is
  let lastSaid = 0
  // Seconds left, or null while there is too little to go on.
  const left = () => {
    if (workBegan !== null) {
      // a first visit builds every shader and can take three times the guess: trust the pace so far
      const pace = step > 0.3 ? ((now() - stageBegan) / step) * (1 - step) : 0
      return Math.max(pace, work - (now() - workBegan))
    }
    if (share >= 1) return work
    if (!mark) {
      if (now() - began > 0.7) mark = { t: now(), share }
      return null
    }
    const t = now() - mark.t, got = share - mark.share
    return t < 1 || got <= 0 ? null : (t / got) * (1 - share) + work
  }
  const sayLeft = () => {
    const s = left()
    if (s === null || now() - lastSaid < 1) return // once a second, or it flickers
    lastSaid = now()
    if (s < 1.5) leftText.textContent = target > 0.85 ? 'ALMOST READY' : 'A FEW MORE SEC'
    else if (s < 90) leftText.textContent = `ABOUT ${s > 20 ? Math.ceil(s / 5) * 5 : Math.ceil(s)} SEC LEFT`
    else leftText.textContent = `ABOUT ${Math.ceil(s / 60)} MIN LEFT`
  }

  const tick = () => {
    // creep: slow, and it never reaches the end of the stage on its own. Not while downloading: that
    // progress is real, and creeping past it left the bar stuck at the end of its slice
    if (!downloadStage) target = Math.max(target, Math.min(to - 0.004, target + 0.0005))
    shown += (target - shown) * 0.12
    if (target >= 1 && shown > 0.995) shown = 1
    bar.style.width = `${(shown * 100).toFixed(2)}%`
    pct.textContent = `${Math.floor(shown * 100)}%`
    if (target < 1) sayLeft()
    if (shown >= 1 && onFull) {
      onFull()
      onFull = null
      running = false
    }
    if (running) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  const at = (k) => {
    step = k
    target = Math.max(target, from + (to - from) * Math.min(1, k))
  }
  return {
    stage(text, a, b) {
      label.textContent = text
      from = a
      to = b
      stageBegan = now()
      step = 0
      target = Math.max(target, a)
      downloadStage = text.startsWith('DOWNLOADING')
      if (downloadStage) at(share)
    },
    // how far through the current stage, 0..1
    at,
    // how much of the download is in, 0..1 (it runs beside the first stages)
    download(k) {
      share = k
      if (downloadStage) at(k)
    },
    downloaded() {
      share = 1
      workBegan = now()
    },
    finish() {
      label.textContent = 'READY'
      leftText.textContent = ''
      try {
        localStorage.setItem(WORK, (now() - workBegan).toFixed(1))
      } catch { /* storage is blocked */ }
      from = to = target = 1
      return new Promise((resolve) => (onFull = resolve))
    },
  }
}
