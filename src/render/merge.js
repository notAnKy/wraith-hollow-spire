import * as THREE from 'three/webgpu'

// Static props, merged. Everything that never moves (rooftop clutter, ledges, lamps, railings,
// fire escapes, cranes, bridge parts) is collected here by material, then baked per map tile into
// one mesh: positions and normals transformed into the world, each piece's colour stored per
// vertex. A tile then costs one draw per material instead of one per kind of prop: thousands of
// draws become a few hundred for the same picture.

const pending = new Map()
const CELL = 128

// Queue instances of one shape for merging; returns an empty group in its place.
export function addStatic(geo, material, matrices, colors, { castShadow = false, receiveShadow = false } = {}) {
  const key = material.uuid + (castShadow ? ':s' : '') + (receiveShadow ? ':r' : '')
  let entry = pending.get(key)
  if (!entry) pending.set(key, (entry = { material, castShadow, receiveShadow, items: [] }))
  entry.items.push({ geo, matrices, colors })
  return new THREE.Group()
}

const _p = new THREE.Vector3()
const _n = new THREE.Vector3()
const _nm = new THREE.Matrix3()

// Bake everything queued into merged meshes; call once, after the city is built.
export function flushStatic() {
  const group = new THREE.Group()
  let vertices = 0, meshes = 0
  for (const entry of pending.values()) {
    // a copy of the material that reads colour from the vertices
    const mat = entry.material.clone()
    mat.vertexColors = true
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
        list.push([geo, m, item.colors ? item.colors[i] : null])
      })
    }
    for (const list of tiles.values()) {
      let nv = 0, ni = 0
      for (const [geo] of list) {
        nv += geo.attributes.position.count
        ni += geo.index ? geo.index.count : geo.attributes.position.count
      }
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3)
      const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni)
      let vo = 0, io = 0
      for (const [geo, m, c] of list) {
        const P = geo.attributes.position, N = geo.attributes.normal
        _nm.getNormalMatrix(m)
        const r = c ? c.r : 1, g = c ? c.g : 1, b = c ? c.b : 1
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
          col[o] = r
          col[o + 1] = g
          col[o + 2] = b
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
      const mesh = new THREE.Mesh(merged, mat)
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
