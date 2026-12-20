import * as THREE from 'three/webgpu'
import { addStatic } from './merge.js'

// Split one big instanced batch into map tiles, each with its own bounding sphere, so the renderer
// can skip every tile that isn't in view. One city-wide InstancedMesh can't be culled at all: the
// GPU pays for all of it every frame.
// far: { geo, dist } swaps each tile to a cheap stand-in once the camera is `dist` metres away
// from it (a THREE.LOD per tile; the renderer picks the level every frame).
// Tiles are large (220 m) unless the batch swaps to a far stand-in: each tile is one draw call, and
// small props in many small tiles cost more in draw calls than culling saves. Batches with a far
// stand-in keep small tiles, because the swap is decided per tile.
export function chunked(geo, material, matrices, colors = null, { cell, castShadow = true, receiveShadow = true, far = null, farMaterial = null } = {}) {
  // nothing to swap and nothing per-instance in its material: merge it with the rest (merge.js)
  // Big batches (thousands of copies) stay instanced: baked out they would cost far more memory than
  // the draw call they save. The long tail of small, varied batches is what merging is for.
  const bulk = geo.attributes.position.count * matrices.length
  if (!far && !material.userData?.noMerge && bulk <= 50000) return addStatic(geo, material, matrices, colors, { castShadow, receiveShadow })
  cell = cell ?? (far ? 96 : 220)
  const buckets = new Map()
  const p = new THREE.Vector3()
  matrices.forEach((m, i) => {
    p.setFromMatrixPosition(m)
    const key = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`
    let list = buckets.get(key)
    if (!list) buckets.set(key, (list = []))
    list.push(i)
  })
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
  for (const idx of buckets.values()) {
    const near = make(geo, material, idx)
    if (!far) {
      group.add(near)
      continue
    }
    // the LOD sits at the tile's centre; its levels are shifted back so instances keep world positions
    const c = near.boundingSphere.center.clone()
    const lod = new THREE.LOD()
    lod.position.copy(c)
    const farMesh = make(far.geo, farMaterial ?? material, idx)
    for (const m of [near, farMesh]) m.position.copy(c).negate()
    lod.addLevel(near, 0)
    lod.addLevel(farMesh, far.dist)
    group.add(lod)
  }
  return group
}
