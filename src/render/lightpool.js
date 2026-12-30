import { INK_LIGHTS, setInkLights } from './ink.js'

// Every streetlamp and neon sign is a light source, but only the few that matter most where the
// camera stands reach the ink shader (ink.js). Re-picked a few times a second.
export function makeLightPool(sources) {
  let timer = 0
  const order = sources.map((_, i) => i)
  const d2 = new Float32Array(sources.length)
  const near = []
  return {
    update(dt, camPos) {
      timer -= dt
      if (timer > 0) return
      timer = 0.2
      // neon signs get priority over streetlamps: they count as if they were nearer
      for (let i = 0; i < sources.length; i++) d2[i] = sources[i].p.distanceToSquared(camPos) / (sources[i].priority ?? 1) ** 2
      order.sort((a, b) => d2[a] - d2[b])
      near.length = 0
      for (let i = 0; i < INK_LIGHTS && i < sources.length; i++) near.push(sources[order[i]])
      setInkLights(near)
    },
  }
}
