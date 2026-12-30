import cityUrl from '../assets/city.glb?url'
import heroUrl from '../assets/hero.glb?url'
import SIZES from '../assets/sizes.json'

// Everything the game downloads besides its code, packed by tools/pack-assets.py:
//   city.glb  Poly Haven CC0 street furniture (real-world metres), colour only
//   hero.glb  Quaternius CC0 body and the clips he plays, on one rig
const TOTAL = SIZES.city + SIZES.hero

async function download(url, onBytes) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  const reader = res.body.getReader()
  const chunks = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    onBytes(value.length)
  }
  return new Blob(chunks).arrayBuffer()
}

// onProgress(share): how much of the download is in, 0..1
export async function loadAssets(onProgress) {
  let got = 0
  const onBytes = (n) => onProgress(Math.min(1, (got += n) / TOTAL))
  const [{ GLTFLoader }, cityData, heroData] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'), download(cityUrl, onBytes), download(heroUrl, onBytes)])
  const loader = new GLTFLoader()
  const [city, hero] = await Promise.all([loader.parseAsync(cityData, ''), loader.parseAsync(heroData, '')])
  const models = {}
  for (const kit of city.scene.children) models[kit.name.replace('kit_', '')] = kit
  return { models, hero: { scene: hero.scene, animations: hero.animations } }
}
