import * as THREE from 'three/webgpu'
import { still } from './still.js'
import { phone } from '../core/device.js'

// Static props, merged. Everything that never moves (rooftop clutter, ledges, lamps, railings,
// fire escapes, cranes, bridge parts) is collected here by material, then baked per map tile into
// one mesh: positions and normals transformed into the world, each piece's colour stored per
// vertex. A tile then costs one draw per material instead of one per kind of prop: thousands of
// draws become a few hundred for the same picture.

const pending = new Map()
// flat colours of a far car's parts: lights, tail lights, underside, glass, tyres, chrome, plates, taxi sign
const PART = [null, [0.7, 0.68, 0.6], [0.5, 0.03, 0.04], [0.05, 0.05, 0.05], [0.03, 0.04, 0.08], [0.03, 0.03, 0.03], [0.62, 0.62, 0.62], [0.7, 0.68, 0.58], [2.4, 1.5, 0.3]]
// a phone's processor is the bottleneck even more: four quarters of the city, a few more triangles, far fewer draws
const CELL = phone ? 480 : 128

// Queue instances of one shape for merging; returns an empty group in its place.
export function addStatic(geo, material, matrices, colors, { castShadow = false, receiveShadow = false } = {}) {
  // plain paints that differ only in colour share one mesh: the colour goes into the vertices
  const plain = !material.isNodeMaterial && !material.map && !material.normalMap && !material.emissiveMap && !material.transparent
  const glow = material.emissive ? material.emissive.getHex() * (material.emissiveIntensity > 0 ? 1 : 0) + '*' + material.emissiveIntensity : ''
  const key = plain ? `${material.type}:${glow}:${material.side}:${!!material.flatShading}:${material.fog}:${material.toneMapped}` : material.uuid
  let entry = pending.get(key)
  if (!entry) pending.set(key, (entry = { material, plain, castShadow, receiveShadow, items: [] }))
  entry.items.push({ geo, matrices, colors, tint: plain && material.color ? material.color : null })
  return new THREE.Group()
}

const _p = new THREE.Vector3()
const _n = new THREE.Vector3()
const _nm = new THREE.Matrix3()

// Many placed shapes into one: positions and normals in the world, colour per vertex.
function bake(list, nv, ni) {
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3)
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni)
  let vo = 0, io = 0
  for (const [geo, m, c, tint] of list) {
    const P = geo.attributes.position, N = geo.attributes.normal
    _nm.getNormalMatrix(m)
    const r = (c ? c.r : 1) * (tint?.r ?? 1), g = (c ? c.g : 1) * (tint?.g ?? 1), b = (c ? c.b : 1) * (tint?.b ?? 1)
    const own = geo.attributes.color, part = geo.attributes.part
    for (let k = 0; k < P.count; k++) {
      _p.fromBufferAttribute(P, k).applyMatrix4(m)
      _n.fromBufferAttribute(N, k).applyMatrix3(_nm).normalize()
      const o = (vo + k) * 3
      pos[o] = _p.x
      pos[o + 1] = _p.y
      pos[o + 2] = _p.z
      nor[o] = _n.x
      nor[o + 1] = _n.y
      nor[o + 2] = _n.z
      // cars carry a part number per vertex (traffic.js): only part 0 wears the paint
      const w = part && part.getX(k) > 0.5 ? PART[Math.round(part.getX(k))] : null
      col[o] = w ? w[0] : r * (own ? own.getX(k) : 1)
      col[o + 1] = w ? w[1] : g * (own ? own.getY(k) : 1)
      col[o + 2] = w ? w[2] : b * (own ? own.getZ(k) : 1)
    }
    if (geo.index) for (let k = 0; k < geo.index.count; k++) idx[io++] = geo.index.getX(k) + vo
    else for (let k = 0; k < P.count; k++) idx[io++] = vo + k
    vo += P.count
  }
  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  merged.setAttribute('color', new THREE.BufferAttribute(col, 3))
  merged.setIndex(new THREE.BufferAttribute(idx, 1))
  merged.computeBoundingSphere()
  return merged
}

// Bake everything queued into merged meshes; call once, after the city is built.
export function flushStatic() {
  const group = new THREE.Group()
  let vertices = 0, meshes = 0
  for (const entry of pending.values()) {
    // a copy of the material that reads colour from the vertices
    const mat = entry.material.clone()
    mat.vertexColors = true
    if (entry.plain) mat.color?.set(0xffffff)
    // sort every instance into its tile
    const tiles = new Map()
    for (const item of entry.items) {
      let geo = item.geo
      if (!geo.attributes.normal) {
        geo = geo.clone()
        geo.computeVertexNormals()
      }
      item.matrices.forEach((m, i) => {
        _p.setFromMatrixPosition(m)
        const key = `${Math.floor(_p.x / CELL)},${Math.floor(_p.z / CELL)}`
        let list = tiles.get(key)
        if (!list) tiles.set(key, (list = []))
        list.push([geo, m, item.colors ? item.colors[i] : null, item.tint])
      })
    }
    for (const list of tiles.values()) {
      let nv = 0, ni = 0
      for (const [geo] of list) {
        nv += geo.attributes.position.count
        ni += geo.index ? geo.index.count : geo.attributes.position.count
      }
      const merged = bake(list, nv, ni)
      const mesh = still(new THREE.Mesh(merged, mat))
      mesh.castShadow = entry.castShadow
      mesh.receiveShadow = entry.receiveShadow
      group.add(mesh)
      vertices += nv
      meshes++
    }
  }
  pending.clear()
  group.userData.stats = { vertices, meshes }
  return group
}

// ---- parked cars and trees: detailed up close, one plain mesh per tile beyond ----
const FAR_CELL = phone ? 128 : 64
const FAR_DIST = phone ? 100 : 82
const batches = []

export function addFar(near, matrices, colors, farGeo, tint) {
  batches.push({ near, matrices, colors, farGeo, tint })
  return new THREE.Group()
}

// near: a function that makes the detailed instanced mesh for a list of instances
export function flushFar() {
  const group = new THREE.Group()
  const tiles = new Map()
  for (const b of batches) b.matrices.forEach((m, i) => {
    _p.setFromMatrixPosition(m)
    const key = `${Math.floor(_p.x / FAR_CELL)},${Math.floor(_p.z / FAR_CELL)}`
    let t = tiles.get(key)
    if (!t) tiles.set(key, (t = new Map()))
    if (!t.has(b)) t.set(b, [])
    t.get(b).push(i)
  })
  const plain = new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true })
  for (const [key, t] of tiles) {
    const [x, z] = key.split(',').map((v) => (Number(v) + 0.5) * FAR_CELL)
    const lod = new THREE.LOD()
    lod.position.set(x, 0, z)
    const near = new THREE.Group()
    let nv = 0, ni = 0
    const list = []
    for (const [b, idx] of t) {
      near.add(b.near(idx))
      for (const i of idx) {
        list.push([b.farGeo, b.matrices[i], b.colors ? b.colors[i] : null, b.tint])
        nv += b.farGeo.attributes.position.count
        ni += b.farGeo.index ? b.farGeo.index.count : b.farGeo.attributes.position.count
      }
    }
    const far = new THREE.Mesh(bake(list, nv, ni), plain)
    near.position.copy(lod.position).negate()
    far.position.copy(near.position)
    lod.addLevel(near, 0)
    lod.addLevel(far, FAR_DIST)
    lod.updateMatrixWorld(true)
    for (const m of [...near.children, far]) still(m)
    group.add(lod)
  }
  batches.length = 0
  return group
}
