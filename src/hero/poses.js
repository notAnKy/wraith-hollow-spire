// Wraith's airborne poses. A pose is a set of directions, one per limb segment, in the body's own
// space (x to his right, y toward the head, -z the way his chest faces), plus how far the spine
// curls (- forward, + arched back) and the head tips. Directions blend cleanly, so the actor
// (actor.js) can mix any of these by weight instead of cutting between animation clips.
//        upper arm            forearm              thigh                calf
const P = (uaR, laR, uaL, laL, thR, caR, thL, caL, spine, head) => ({ d: [uaR, laR, uaL, laL, thR, caR, thL, caL], spine, head })
const mirror = (v) => [-v[0], v[1], v[2]]
const both = (ua, la, th, ca, spine, head) => P(ua, la, mirror(ua), mirror(la), th, ca, mirror(th), mirror(ca), spine, head)

export const POSES = {
  // off the ledge: one knee driven up, the other leg trailing, the lead arm thrown forward
  leap: P([0.45, 0.72, -0.55], [0.12, 0.9, -0.42], [-0.62, -0.5, 0.6], [-0.5, -0.35, 0.8],
    [0.14, -0.3, -0.95], [0.05, -1, 0.3], [-0.12, -0.92, 0.38], [-0.05, -0.6, 0.8], 0.15, 0.1),
  // the top of the arc: everything opens, weightless
  float: P([0.92, 0.28, 0.12], [0.8, 0.55, -0.25], [-0.9, 0.05, 0.3], [-0.85, 0.35, -0.1],
    [0.22, -0.7, -0.62], [0.1, -0.75, 0.65], [-0.22, -0.95, 0.12], [-0.12, -0.55, 0.85], 0.3, 0.15),
  // belly to the wind: chest low, arms bent and lifted by the air, knees bent, one leg wider
  sky: P([0.86, 0.2, 0.42], [0.42, 0.78, 0.4], [-0.82, 0.32, 0.36], [-0.5, 0.7, 0.5],
    [0.36, -0.86, 0.22], [0.16, -0.42, 0.9], [-0.44, -0.82, 0.05], [-0.2, -0.62, 0.75], 0.5, 0.55),
  // head first: arms swept back like a falcon's, one knee cocked
  dive: P([0.5, -0.78, 0.36], [0.34, -0.9, 0.26], [-0.5, -0.78, 0.36], [-0.34, -0.9, 0.26],
    [0.07, -1, 0.1], [0.04, -0.96, 0.24], [-0.12, -0.86, -0.42], [-0.04, -0.62, 0.78], 0.18, 0.6),
  // braking: chest up, a big star, palms out, the cape a parachute
  flare: P([0.84, 0.5, -0.12], [0.7, 0.72, -0.05], [-0.84, 0.5, -0.12], [-0.7, 0.72, -0.05],
    [0.5, -0.72, -0.5], [0.34, -0.93, 0.12], [-0.5, -0.72, -0.5], [-0.34, -0.93, 0.12], 0.25, 0.1),
  // the ground is coming: feet down and reaching for it, arms up for balance
  brace: P([0.82, 0.3, 0.3], [0.62, 0.78, -0.05], [-0.78, 0.05, 0.45], [-0.75, 0.6, 0.1],
    [0.2, -0.68, -0.7], [0.1, -0.98, 0.12], [-0.22, -0.88, -0.4], [-0.12, -0.9, 0.42], -0.2, -0.35),
  // a ball, for the flips
  tuck: both([0.32, -0.5, -0.8], [-0.25, -0.55, -0.75], [0.14, 0.2, -0.97], [0.06, -0.92, 0.4], -0.75, -0.5),
  // a straight line, arms crossed on the chest, for twists and corkscrews
  pencil: both([0.42, -0.72, -0.5], [-0.7, 0.35, -0.6], [0.05, -1, 0.02], [0.03, -1, 0.06], 0.1, 0),
  // on the line, dropping: legs together and trailing, the free arm back
  hang: P([0.55, -0.55, 0.62], [0.45, -0.45, 0.76], [-0.55, -0.55, 0.62], [-0.45, -0.45, 0.76],
    [0.1, -0.9, 0.42], [0.05, -0.62, 0.78], [-0.1, -0.96, 0.22], [-0.05, -0.7, 0.7], 0.28, 0.1),
  // through the bottom: knees up, coiled
  coil: P([0.6, -0.6, 0.4], [0.3, -0.75, -0.3], [-0.6, -0.6, 0.4], [-0.3, -0.75, -0.3],
    [0.12, -0.35, -0.93], [0.06, -0.93, 0.35], [-0.14, -0.55, -0.82], [-0.06, -0.85, 0.52], -0.25, 0),
  // up the far side: the legs kicked out in front, throwing him forward
  kick: P([0.75, -0.1, 0.62], [0.65, 0.2, 0.7], [-0.75, -0.1, 0.62], [-0.65, 0.2, 0.7],
    [0.1, -0.35, -0.93], [0.05, -0.42, -0.9], [-0.14, -0.62, -0.77], [-0.06, -0.95, -0.2], 0.2, 0.2),
  // down from a great height: one knee, one fist to the ground, the other arm flung back
  slam: P([0.42, -0.72, -0.55], [0.12, -0.98, -0.12], [-0.72, 0.15, 0.68], [-0.6, 0.45, 0.66],
    [0.32, -0.3, -0.9], [0.1, -0.98, 0.12], [-0.3, -0.72, -0.4], [-0.15, -0.28, 0.95], -0.45, 0.7),
}
export const POSE_NAMES = Object.keys(POSES)
