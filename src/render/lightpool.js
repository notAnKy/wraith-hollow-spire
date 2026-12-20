import * as THREE from 'three/webgpu'
import { INK_LIGHTS, setInkLights } from './ink.js'

const MAX = 256

// Every streetlamp and neon sign is a light source, but only the ones nearest the camera get a real
// point light (clustered lighting makes a few hundred cheap). Re-picked a few times a second.
export function makeLightPool(scene, sources) {
  const lights = []
  for (let i = 0; i < MAX; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 16, 2)
    l.visible = false
    scene.add(l)
    lights.push(l)
  }
  let count = 128
  let timer = 0
  const order = sources.map((_, i) => i)
  const d2 = new Float32Array(sources.length)
  const near = []
  const inkOnly = true
  for (const l of lights) l.visible = false

  return {
    setCount(n) {
      count = Math.min(MAX, n)
      timer = 0
    },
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
      if (inkOnly) return
      for (let i = 0; i < MAX; i++) {
        const l = lights[i]
        if (i >= count || i >= sources.length) {
          l.visible = false
          continue
        }
        const s = sources[order[i]]
        l.visible = true
        l.position.copy(s.p)
        l.color.copy(s.color)
        l.intensity = s.intensity
        l.distance = s.distance
      }
    },
  }
}
