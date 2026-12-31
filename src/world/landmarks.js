import * as THREE from 'three/webgpu'
import { STYLE } from './style.js'
import { propMaterial } from '../render/props.js'

// Hand-authored places. Each one replaces an ordinary block with something built piece by piece.

// ---- The Cathedral of Hollow Spire ----
// Nave and aisles, twin west towers with spires, a crossing tower, pitched roofs, a rose window.
// The masses are ordinary 'gothic' boxes, so they get the city's stone, arched windows, buttresses,
// ledges and grapple points; the roofs, spires and glass are added here.
export function buildCathedral(boxes, centered, surfaces, cx, cz) {
  // clear whatever stood on this block
  const H = 15
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i]
    if (b.kind === 'ground') continue
    const mx = (b.min[0] + b.max[0]) / 2, mz = (b.min[2] + b.max[2]) / 2
    if (Math.abs(mx - cx) < H && Math.abs(mz - cz) < H) boxes.splice(i, 1)
  }

  // entrance faces -z (toward the Spire); local z grows toward the apse
  const tint = [0.36, 0.3, 0.4]
  const seedFor = (b) => {
    b.surfSeed = 0.1 // church stone
    return b
  }
  const parts = {
    nave: seedFor(centered(cx, cz + 1, 10, 24, 0, 26, 'gothic', STYLE.stone, tint)),
    aisleL: seedFor(centered(cx - 7, cz + 3, 4, 20, 0, 14, 'gothic', STYLE.stone, tint)),
    aisleR: seedFor(centered(cx + 7, cz + 3, 4, 20, 0, 14, 'gothic', STYLE.stone, tint)),
    towerL: seedFor(centered(cx - 6, cz - 10, 6, 6, 0, 46, 'gothic', STYLE.stone, tint)),
    towerR: seedFor(centered(cx + 6, cz - 10, 6, 6, 0, 46, 'gothic', STYLE.stone, tint)),
    crossing: seedFor(centered(cx, cz + 4, 8, 8, 26, 12, 'gothic', STYLE.stone, tint)),
    apse: seedFor(centered(cx, cz + 13.5, 7, 3, 0, 20, 'gothic', STYLE.stone, tint)),
  }

  const group = new THREE.Group()
  const stone = propMaterial(surfaces.church, 1.6, 1.7) // brighter than this and the spires burn out in moonlight
  const colliders = []
  const solid = (x0, y0, z0, x1, y1, z1) => colliders.push({ min: [x0, y0, z0], max: [x1, y1, z1], kind: 'prop' })

  // pitched roof: a triangular prism along z, slate-dark
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x241f2e, roughness: 0.7, metalness: 0.2 })
  const prism = (x, y, z, w, len, rise) => {
    const shape = new THREE.Shape([new THREE.Vector2(-w / 2 - 0.4, 0), new THREE.Vector2(w / 2 + 0.4, 0), new THREE.Vector2(0, rise)])
    const geo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false }).translate(0, 0, -len / 2)
    const mesh = new THREE.Mesh(geo, roofMat)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    solid(x - w / 4, y, z - len / 2, x + w / 4, y + rise * 0.6, z + len / 2)
  }
  prism(cx, 26, cz + 1, 10, 24, 7)
  prism(cx - 7, 14, cz + 3, 4, 20, 2.5)
  prism(cx + 7, 14, cz + 3, 4, 20, 2.5)

  // spires: tall four-sided needles on the towers, the tallest on the crossing
  const needle = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0)
  const spire = (x, y, z, s, h) => {
    const mesh = new THREE.Mesh(needle, stone)
    mesh.position.set(x, y, z)
    mesh.scale.set(s, h, s)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    for (let k = 0; k < 3; k++) {
      const half = (s * (1 - (k + 0.5) / 3)) / 2
      solid(x - half, y + (h * k) / 3, z - half, x + half, y + (h * (k + 1)) / 3, z + half)
    }
    // corner pinnacles at the base of the spire
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const pin = new THREE.Mesh(needle, stone)
      pin.position.set(x + sx * s * 0.42, y, z + sz * s * 0.42)
      pin.scale.set(1, 6, 1)
      pin.castShadow = true
      group.add(pin)
    }
  }
  spire(cx - 6, 46, cz - 10, 6, 30)
  spire(cx + 6, 46, cz - 10, 6, 30)
  spire(cx, 38, cz + 4, 8, 42)

  // the rose window: stained glass glowing out over the square, between the towers
  const rose = new THREE.CanvasTexture(roseWindow())
  rose.colorSpace = THREE.SRGBColorSpace
  const roseMat = new THREE.MeshBasicMaterial({ map: rose, color: new THREE.Color(2.6, 2.6, 2.6) })
  const roseMesh = new THREE.Mesh(new THREE.CircleGeometry(3.6, 48), roseMat)
  roseMesh.position.set(cx, 17, cz - 11.06)
  roseMesh.rotation.y = Math.PI
  group.add(roseMesh)
  // a stone ring round it
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.75, 0.35, 8, 48), stone)
  ring.position.copy(roseMesh.position)
  group.add(ring)

  // the great west door: a pointed arch of warm light
  const door = new THREE.Shape()
  door.moveTo(-2.2, 0)
  door.lineTo(-2.2, 4.2)
  door.quadraticCurveTo(-2.2, 6.8, 0, 7.6)
  door.quadraticCurveTo(2.2, 6.8, 2.2, 4.2)
  door.lineTo(2.2, 0)
  const doorMesh = new THREE.Mesh(new THREE.ShapeGeometry(door), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.2, 0.55) }))
  doorMesh.position.set(cx, 0.01, cz - 11.06)
  doorMesh.rotation.y = Math.PI
  group.add(doorMesh)

  const lights = [
    { p: new THREE.Vector3(cx, 17, cz - 14), color: new THREE.Color(0.9, 0.4, 0.9), intensity: 120, distance: 26 },
    { p: new THREE.Vector3(cx, 3, cz - 13.5), color: new THREE.Color(1.0, 0.6, 0.3), intensity: 80, distance: 18 },
  ]
  return { group, colliders, lights, parts }
}

// Stained glass: twelve petals round a hub, lead lines between the panes.
function roseWindow() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d')
  const cx = 256, cy = 256
  g.fillStyle = '#0b0710'
  g.fillRect(0, 0, 512, 512)
  const glass = ['#d6246e', '#2f6fd8', '#e09a2a', '#5a2fb0', '#1aa7a0', '#c43a2a']
  for (let ring = 0; ring < 3; ring++) {
    const r0 = [40, 110, 180][ring], r1 = [105, 175, 250][ring]
    const n = [6, 12, 24][ring]
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2
      g.beginPath()
      g.arc(cx, cy, r1, a0, a1)
      g.arc(cx, cy, r0, a1, a0, true)
      g.closePath()
      g.fillStyle = glass[(k + ring * 2) % glass.length]
      g.fill()
      g.lineWidth = 6
      g.strokeStyle = '#0b0710'
      g.stroke()
    }
  }
  g.beginPath()
  g.arc(cx, cy, 36, 0, Math.PI * 2)
  g.fillStyle = '#f2d27a'
  g.fill()
  // tracery: a quatrefoil in every petal of the outer ring
  g.strokeStyle = '#0b0710'
  g.lineWidth = 5
  for (let k = 0; k < 12; k++) {
    const a = ((k + 0.5) / 12) * Math.PI * 2
    g.beginPath()
    g.arc(cx + Math.cos(a) * 214, cy + Math.sin(a) * 214, 18, 0, Math.PI * 2)
    g.stroke()
  }
  return c
}
