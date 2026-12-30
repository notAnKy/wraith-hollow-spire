import * as THREE from 'three/webgpu'
import { addStatic, addFar } from './merge.js'
import { still } from './still.js'

// Split one big instanced batch into map tiles, each with its own bounding sphere, so the renderer
// can skip every tile that isn't in view. One city-wide InstancedMesh can't be culled at all: the
// GPU pays for all of it every frame.
// far: { geo } gives the batch a cheap stand-in for the distance: near the camera a tile is drawn in
// detail, beyond that all its cars and trees together are one plain mesh (flushFar in merge.js).
// Tiles are large (220 m): each tile is one draw call, and small props in many small tiles cost more
// in draw calls than culling saves.
export function chunked(geo, material, matrices, colors = null, { cell, castShadow = true, receiveShadow = true, far = null } = {}) {
  // nothing to swap and nothing per-instance in its material: merge it with the rest (merge.js)
  // Big batches (thousands of copies) stay instanced: baked out they would cost far more memory than
  // the draw call they save. The long tail of small, varied batches is what merging is for.
  const bulk = geo.attributes.position.count * matrices.length
  if (!far && !material.userData?.noMerge && bulk <= 50000) return addStatic(geo, material, matrices, colors, { castShadow, receiveShadow })
  cell = cell ?? 220
  const group = new THREE.Group()
  const make = (g, mat, idx) => {
    const mesh = new THREE.InstancedMesh(g, mat, idx.length)
    idx.forEach((i, k) => {
      mesh.setMatrixAt(k, matrices[i])
      if (colors) mesh.setColorAt(k, colors[i])
    })
    mesh.computeBoundingSphere()
    mesh.frustumCulled = true
    mesh.castShadow = castShadow
    mesh.receiveShadow = receiveShadow
    return mesh
  }
  if (far) return addFar((idx) => make(geo, material, idx), matrices, colors, far.geo, material.isNodeMaterial ? null : material.color)
  const buckets = new Map()
  const p = new THREE.Vector3()
  matrices.forEach((m, i) => {
    p.setFromMatrixPosition(m)
    const key = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`
    let list = buckets.get(key)
    if (!list) buckets.set(key, (list = []))
    list.push(i)
  })
  for (const idx of buckets.values()) group.add(still(make(geo, material, idx)))
  return group
}
