// Things that never move, told to the renderer once.
//
// Before every draw Three.js re-reads and compares everything the draw depends on: matrices, colours,
// lights. For a parked car or a wall the answer is always "nothing changed", and asking a thousand
// times a frame was most of the game's frame time (the processor's, not the graphics card's).
// Meshes marked still() are asked for their first few draws and then left alone. What they share with
// everything else (the camera, the clock, the lights) is refreshed once a frame per material.
//
// The rule for anything marked still: its position, materials and geometry never change, and every
// uniform its material reads that does change is in the shared group (see ink.js: .setGroup(renderGroup)).

const FIRST = 3

export function still(mesh) {
  mesh.userData.still = true
  mesh.updateMatrixWorld(true)
  mesh.matrixAutoUpdate = false
  return mesh
}

export function letStillThingsBe(renderer) {
  const nodes = renderer._nodes
  // a private corner of Three (pinned in package.json): if it ever moves, the game runs as before
  if (typeof nodes?.needsRefresh !== 'function') return
  const ask = nodes.needsRefresh.bind(nodes)
  const draws = new WeakMap()
  const shared = new WeakMap()
  nodes.needsRefresh = (ro) => {
    if (ro.object.userData.still !== true) return ask(ro)
    const n = draws.get(ro) ?? 0
    if (n < FIRST) {
      draws.set(ro, n + 1)
      return ask(ro)
    }
    // the first draw of each kind this frame brings the shared values up to date for the rest
    const kind = ro.getNodeBuilderState(), id = nodes.nodeFrame.renderId
    if (shared.get(kind) !== id) {
      shared.set(kind, id)
      return ask(ro)
    }
    return 0
  }
}
