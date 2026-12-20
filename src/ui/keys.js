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
