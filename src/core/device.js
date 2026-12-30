// Is this a phone or tablet: something whose main pointer is a finger? Decided once, at load, because
// the city is built lighter for it (merge.js, chunks.js). A laptop with a touch screen is not one.
// ?phone=1 or ?phone=0 in the address forces it, to try the phone version on a computer.
const forced = new URLSearchParams(location.search).get('phone')
export const phone = forced ? forced === '1' : matchMedia('(pointer: coarse)').matches
if (phone) document.body.classList.add('touch') // before anything is shown, so the loading screen fits too
