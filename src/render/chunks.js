import * as THREE from 'three/webgpu'
import { addStatic, addFar } from './merge.js'
import { still } from './still.js'
import { phone } from '../core/device.js'

// On a phone: tiles of thin things (railings, sills, pipes) are left out from where they would be
// about a pixel thick. Checked a few times a second.
const thin = []
let beat = 0
export function hideFar(cam) {
  if (beat++ % 8) return
  for (const t of thin) t.mesh.visible = t.at.distanceTo(cam) - t.r < t.far
}
// how thick the thickest of these copies is: the middle one of its three sizes
function thickness(geo, matrices) {
  geo.computeBoundingBox()
  const box = geo.boundingBox.getSize(new THREE.Vector3()), s = new THREE.Vector3()
  let most = 0
  for (const m of matrices) {
    s.setFromMatrixScale(m).multiply(box)
    most = Math.max(most, [Math.abs(s.x), Math.abs(s.y), Math.abs(s.z)].sort((a, b) => a - b)[1])
  }
  return most
}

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
  const wide = phone && !far ? thickness(geo, matrices) : 9
  const small = wide < 2
  cell = cell ?? (small ? 110 : 220) // small tiles drop out of sight sooner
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
  for (const idx of buckets.values()) {
    const mesh = still(make(geo, material, idx))
    group.add(mesh)
    if (small) thin.push({ mesh, at: mesh.boundingSphere.center, r: mesh.boundingSphere.radius, far: Math.max(110, wide * 170) })
  }
  return group
}
