// Key labels for the player's keyboard. The game reads physical key positions (e.code), so on
// AZERTY the "W" key is the one printed Z. This prints what is on the player's keys.
// AUTO asks the browser for the layout (Chrome and Edge can); where it can't (Firefox), a French or
// Belgian browser language means AZERTY. The setting can always force QWERTY or AZERTY.
const LAYOUTS = {
  qwerty: { KeyW: 'W', KeyA: 'A', KeyS: 'S', KeyD: 'D', KeyQ: 'Q', KeyE: 'E', KeyR: 'R', KeyF: 'F', KeyG: 'G', KeyH: 'H' },
  azerty: { KeyW: 'Z', KeyA: 'Q', KeyS: 'S', KeyD: 'D', KeyQ: 'A', KeyE: 'E', KeyR: 'R', KeyF: 'F', KeyG: 'G', KeyH: 'H' },
}
let mode = 'auto'
let detected = /^(fr|be)/i.test(navigator.language || '') ? 'azerty' : 'qwerty'
const listeners = []

export async function detectLayout() {
  const map = await navigator.keyboard?.getLayoutMap?.().catch(() => null)
  if (map) detected = (map.get('KeyQ') || '').toLowerCase() === 'a' ? 'azerty' : 'qwerty'
  listeners.forEach((f) => f())
}

export function setLayout(m) {
  mode = m === 'qwerty' || m === 'azerty' ? m : 'auto'
  listeners.forEach((f) => f())
}

export const layout = () => (mode === 'auto' ? detected : mode)
export const key = (code) => LAYOUTS[layout()][code] ?? code.replace('Key', '')
export const moveKeys = () => key('KeyW') + key('KeyA') + key('KeyS') + key('KeyD')
export const onLayout = (f) => listeners.push(f)

// ---- gamepad ----
// Which gamepad is in the player's hands (null: keyboard and mouse), and what is printed on it.
const PADS = {
  xbox: { jump: 'A', dive: 'B', trick: 'X', swing: 'RT', boost: 'LT', again: 'VIEW', pause: 'MENU' },
  ps: { jump: '✕', dive: '○', trick: '□', swing: 'R2', boost: 'L2', again: 'CREATE', pause: 'OPTIONS' },
  switch: { jump: 'B', dive: 'A', trick: 'Y', swing: 'ZR', boost: 'ZL', again: '−', pause: '+' },
}
let pad = null, lastPad = 'xbox'
export const padKind = () => pad
// playing with fingers: no keys to name
let touching = false
export const isTouch = () => touching
export function setTouch(yes) {
  touching = yes
  listeners.forEach((f) => f())
}
export const btn = (what) => PADS[lastPad][what]
export function setPad(kind) {
  pad = kind
  if (kind) lastPad = kind
  listeners.forEach((f) => f())
}
