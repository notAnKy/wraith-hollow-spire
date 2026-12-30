import * as THREE from 'three/webgpu'
import {
  pass, mrt, output, normalView, packNormalToRGB, unpackRGBToNormal, sample, velocity,
  vec2, vec3, vec4, float, uniform, screenUV, smoothstep, mix, length, fract, sin, dot, time,
  convertToTexture, abs, max, min, screenSize, clamp, log2, exp2, floor, sqrt, step, atan, perspectiveDepthToViewZ, viewZToOrthographicDepth, cameraNear, cameraFar,
} from 'three/tsl'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { traa } from 'three/addons/tsl/display/TRAANode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { fsr1 } from 'three/addons/tsl/display/FSR1Node.js'
import { fxaa } from 'three/addons/tsl/display/FXAANode.js'

// Quality presets. `maxScale` is the internal 3D resolution; FSR 1 upscales it to the full screen
// with edge-aware sharpening, so the picture stays crisp instead of turning into stretched pixels.
export const QUALITY = {
  // temporal: TRAA + FSR sharpening (several full-screen passes); otherwise one FXAA pass
  high: { label: 'HIGH', maxScale: 1.0, ao: true, temporal: true },
  medium: { label: 'MEDIUM', maxScale: 1.0, ao: false, temporal: false },
  low: { label: 'LOW', maxScale: 0.9, ao: false, temporal: false },
}

export async function makeRenderer(canvas) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.3
  // The city is drawn in ink (render/ink.js): its own banded light and the nearest neon lights,
  // no shadow maps and no light clusters.
  renderer.shadowMap.enabled = false
  await renderer.init()
  return renderer
}

// A painted comic look, not a photoreal one:
// scene pass -> soft contact shadows -> INK outlines -> TRAA -> soft bloom -> FSR 1 upscale
// -> violet-lifted shadows, colour slip, vignette, grain -> ACES.
export function makePipeline(renderer, scene, camera, preset) {
  const scenePass = pass(scene, camera)
  scenePass.setMRT(preset.temporal ? mrt({ output, normal: packNormalToRGB(normalView), velocity }) : mrt({ output, normal: packNormalToRGB(normalView) }))
  scenePass.getTexture('normal').type = THREE.UnsignedByteType
  scenePass.setResolutionScale(preset.maxScale)

  const color = scenePass.getTextureNode('output')
  const depth = scenePass.getTextureNode('depth')
  const normalTex = scenePass.getTextureNode('normal')
  const vel = preset.temporal ? scenePass.getTextureNode('velocity') : null
  const sceneNormal = sample((uv) => unpackRGBToNormal(normalTex.sample(uv)))

  let lit = color
  if (preset.ao) {
    const aoPass = ao(depth, sceneNormal, camera)
    aoPass.resolutionScale = 0.5
    aoPass.radius.value = 1.4
    lit = lit.mul(mix(float(1), aoPass.getTextureNode().r, 0.7))
  }

  // ---- ink: lines where depth jumps (silhouettes) or the surface turns (corners, ledges, frames) ----
  // ink about two pixels wide at 1080p, whatever the screen
  const px = vec2(1.0).div(screenSize).mul(max(float(1.0), screenSize.y.div(700.0)))
  const depthAt = (o) => viewZToOrthographicDepth(perspectiveDepthToViewZ(depth.sample(screenUV.add(o)).r, cameraNear, cameraFar), cameraNear, cameraFar)
  const nAt = (o) => unpackRGBToNormal(normalTex.sample(screenUV.add(o)))
  const d0 = depthAt(vec2(0))
  const dl = depthAt(vec2(px.x.negate(), 0)), dr = depthAt(vec2(px.x, 0))
  const du = depthAt(vec2(0, px.y)), dd = depthAt(vec2(0, px.y.negate()))
  const lap = abs(dl.add(dr).add(du).add(dd).sub(d0.mul(4.0))).div(max(d0, 1e-4))
  const depthEdge = smoothstep(0.012, 0.03, lap)
  const n0 = nAt(vec2(0))
  const turn = max(max(float(1).sub(dot(n0, nAt(vec2(px.x, 0)))), float(1).sub(dot(n0, nAt(vec2(0, px.y))))),
    max(float(1).sub(dot(n0, nAt(vec2(px.x.negate(), 0)))), float(1).sub(dot(n0, nAt(vec2(0, px.y.negate()))))))
  const normalEdge = smoothstep(0.25, 0.6, turn)
  // lines thin out with distance so the far city stays soft and painterly
  const near = smoothstep(0.35, 0.02, d0)
  const ink = clamp(max(depthEdge, normalEdge).mul(near), 0.0, 1.0)
  const inked = mix(lit, vec4(lit.rgb.mul(0.06).add(vec3(0.01, 0.004, 0.018)), 1.0), ink.mul(0.95))

  // TRAA's history must match the scene's internal resolution, or its depth copy fails.
  const inkedTex = convertToTexture(inked)
  inkedTex.setResolutionScale(preset.maxScale)
  const smooth = preset.temporal ? traa(inkedTex, depth, vel, camera) : fxaa(inkedTex)
  // tighter bloom (less haze over everything); the temporal path also gets contrast-adaptive sharpening
  const glow = bloom(smooth, 0.32, 0.32, 0.95)
  const sharp = convertToTexture(preset.temporal ? fsr1(smooth.add(glow), 0.1) : smooth.add(glow))

  // Colour slip: red and blue plates drift apart toward the edges, more at speed.
  const speed = uniform(0)
  // only at speed, and it can be switched off in settings: at rest the image stays crisp
  const slipOn = uniform(1)
  const off = screenUV.sub(0.5).mul(speed.mul(0.007)).mul(slipOn)
  const rgb = vec3(sharp.sample(screenUV.add(off)).r, sharp.sample(screenUV).g, sharp.sample(screenUV.sub(off)).b)
  // painted grade: shadows lift into violet instead of going black, highlights stay warm
  // Tone grouping: shade leans to one violet-blue family whatever it's made of, light to peach.
  // The darkest tones are lifted into that violet, never grey or black.
  // ---- comic: light snaps into flat tone bands (about 1.25 stops apart); neon and lit windows stay hot ----
  const lum0 = dot(rgb, vec3(0.2126, 0.7152, 0.0722)).max(1e-5)
  const stops = log2(lum0).div(1.25)
  const band = floor(stops).add(smoothstep(0.42, 0.58, fract(stops)))
  const celL = exp2(band.mul(1.25)).mul(0.92)
  const cel = mix(rgb.mul(celL.div(lum0)), rgb, smoothstep(0.7, 1.6, lum0))
  const luma = dot(cel, vec3(0.2126, 0.7152, 0.0722))
  const toneTint = mix(vec3(0.78, 0.76, 1.04), vec3(1.12, 0.98, 0.9), smoothstep(0.03, 0.4, luma))
  // S-curve: crush the shade toward near-black purple, keep the neon hot
  const contrast = smoothstep(0.0, 0.5, luma).mul(0.38).add(0.82)
  // vibrance: push colour away from grey so the neon and brick pop
  // more pop: colours pushed further from grey
  const vivid = mix(vec3(luma), cel, 1.5)
  const graded = vivid.mul(toneTint).mul(contrast).add(vec3(0.02, 0.01, 0.035).mul(float(1).sub(smoothstep(0.0, 0.15, luma))))
  const vignette = smoothstep(0.95, 0.35, length(screenUV.sub(0.5)).mul(1.2))
  const grain = fract(sin(dot(screenUV.mul(1000.0).add(fract(time.mul(17.0)).mul(91.0)), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5)
  // ---- printed: halftone dots in the shade, ink hatching in the deepest shadow ----
  const pix = screenUV.mul(screenSize)
  const cellPx = screenSize.y.div(1080.0).mul(5.0).max(3.0)
  const rot = vec2(pix.x.add(pix.y), pix.y.sub(pix.x)).mul(0.7071).div(cellPx)
  const dotD = length(fract(rot).sub(0.5))
  const gl = dot(graded, vec3(0.2126, 0.7152, 0.0722))
  const shade = float(1).sub(smoothstep(0.012, 0.17, gl))
  const rad = sqrt(shade).mul(0.43)
  const aa = float(1.2).div(cellPx)
  const dots = float(1).sub(smoothstep(rad.sub(aa), rad.add(aa), dotD)).mul(step(0.03, shade))
  const hatch = smoothstep(0.68, 0.8, fract(pix.x.sub(pix.y).div(cellPx.mul(0.85)))).mul(float(1).sub(smoothstep(0.003, 0.03, gl)))
  const toned = graded.mul(float(1).sub(dots.mul(0.45))).mul(float(1).sub(hatch.mul(0.4)))
  // speed lines: thin white streaks round the edges of the screen once you're really moving
  const linesOn = uniform(1)
  const cuv = screenUV.sub(0.5).mul(vec2(screenSize.x.div(screenSize.y), 1.0))
  const ang = atan(cuv.y, cuv.x)
  const rr = length(cuv)
  // thin, short dashes near the edges, racing outward; the middle of the view stays clear
  const laneF = ang.mul(150.0 / 3.14159)
  const lane = floor(laneF)
  const across = abs(fract(laneF).sub(0.5))
  const pick = fract(sin(lane.mul(91.7).add(floor(time.mul(6.0)).mul(13.1))).mul(43758.5453))
  const dash = step(fract(rr.mul(2.6).add(pick.mul(7.0)).sub(time.mul(3.5))), 0.28)
  const streak = step(0.95, pick).mul(step(across, 0.2)).mul(dash).mul(smoothstep(0.42, 0.7, rr)).mul(float(1).sub(smoothstep(0.92, 1.08, rr)))
  const lines = streak.mul(smoothstep(0.22, 0.65, speed)).mul(linesOn).mul(0.38)
  // at speed the edges close in on the view (in here rather than as a page element: the browser stalled
  // for a moment the first time it had to draw one that size)
  const rush = uniform(0)
  const close = clamp(length(screenUV.sub(0.5)).mul(1.4142).sub(0.45).div(0.55), 0.0, 1.0).mul(0.85).mul(rush)
  const open = float(1).sub(close)
  const edged = toned.mul(mix(float(0.7), float(1), vignette)).mul(open.pow(1.6)).add(vec3(0.016, 0.009, 0.034).mul(close))
  const finished = vec4(edged.mul(grain.mul(0.015).add(1.0)).add(vec3(0.92, 0.88, 1.0).mul(lines).mul(open.pow(1.6))), 1)

  const pipeline = new THREE.RenderPipeline(renderer, finished)
  return {
    pipeline,
    update(v) {
      speed.value = Math.min(Math.max((v - 15) / 40, 0), 1)
      rush.value = Math.min(Math.max((v - 14) / 30, 0), 1)
    },
    setLines(on) {
      linesOn.value = on ? 1 : 0
    },
    setSlip(on) {
      slipOn.value = on ? 1 : 0
    },
    setScale(s) {
      scenePass.setResolutionScale(s)
      inkedTex.setResolutionScale(s)
    },
    render() {
      pipeline.render()
    },
    // builds the shaders of whatever is visible, for the very image the game draws into
    // (renderer.compileAsync(scene) would build them for the bare canvas: other shaders, never used)
    prepare() {
      return scenePass.compileAsync(renderer)
    },
    dispose() {
      pipeline.dispose?.()
    },
  }
}
