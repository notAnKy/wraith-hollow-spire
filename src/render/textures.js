import * as THREE from 'three/webgpu'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'

// Poly Haven CC0 surfaces (see CREDITS.md). Each set: colour, OpenGL normal, roughness.
const SETS = {
  church: ['church_bricks_02', 'jpg'], // gothic stone
  castle: ['castle_brick_07', 'jpg'],
  brick: ['brick_wall_10', 'jpg'],
  concrete: ['brushed_concrete', 'jpg'],
  chipped: ['chipped_concrete', 'jpg'],
  asphalt: ['asphalt_02', 'jpg'],
  cobble: ['cobblestone_02', 'jpg'],
  paving: ['brick_pavement', 'jpg'],
  metal: ['box_profile_metal_sheet', 'jpg'],
}

export async function loadSurfaces(renderer, onProgress) {
  const loader = new THREE.TextureLoader()
  const aniso = Math.min(8, renderer.getMaxAnisotropy?.() ?? 8)
  const load = (url, srgb) =>
    loader.loadAsync(url).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = aniso
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
      onProgress?.()
      return t
    })
  const out = {}
  await Promise.all(
    Object.entries(SETS).map(async ([key, [id, ext]]) => {
      const base = `/assets/textures/${id}`
      const [diff, nor, rough] = await Promise.all([
        load(`${base}/diff.${ext}`, true),
        load(`${base}/nor.jpg`, false),
        load(`${base}/rough.jpg`, false),
      ])
      out[key] = { diff, nor, rough }
    }),
  )
  return out
}

// The night HDRI lights the city softly from everywhere and fills reflections where SSR has no data.
export async function loadEnvironment(renderer) {
  const hdr = await new HDRLoader().loadAsync('/assets/hdri/modern_buildings_night_2k.hdr')
  hdr.mapping = THREE.EquirectangularReflectionMapping
  return hdr
}

// Poly Haven CC0 street furniture (glTF, real-world metres).
export const MODELS = ['fire_hydrant', 'metal_trash_can', 'exterior_aircon_unit', 'street_lamp_02', 'gothic_statue', 'modular_industrial_pipes_01', 'security_light']

export async function loadModels(onProgress) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
  const loader = new GLTFLoader()
  const out = {}
  await Promise.all(
    MODELS.map(async (id) => {
      const gltf = await loader.loadAsync(`/assets/models/${id}/${id}.gltf`)
      out[id] = gltf.scene
      onProgress?.()
    }),
  )
  return out
}

// Wraith's body: Quaternius CC0 Superhero base, plus the Universal Animation Library on the same rig.
export async function loadHero(onProgress) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
  const loader = new GLTFLoader()
  const [body, anims] = await Promise.all([
    loader.loadAsync('/assets/hero/Superhero_Male_FullBody.gltf').then((g) => (onProgress?.(), g)),
    loader.loadAsync('/assets/hero/UAL1_Standard.glb').then((g) => (onProgress?.(), g)),
  ])
  return { scene: body.scene, animations: anims.animations }
}

export const SURFACE_COUNT = Object.keys(SETS).length * 3 + MODELS.length + 2
