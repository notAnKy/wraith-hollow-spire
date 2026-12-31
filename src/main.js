import * as THREE from 'three/webgpu'
import { Input } from './core/input.js'
import { Gamepad } from './core/gamepad.js'
import { Touch } from './core/touch.js'
import { phone } from './core/device.js'
import { hideFar } from './render/chunks.js'
import { CameraRig, tall } from './core/camera.js'
import { buildCourse } from './world/course.js'
import { inkScene } from './render/ink.js'
import { Player, TUNE } from './move/player.js'
import { Hud } from './hud.js'
import { Fx } from './render/fx.js'
import { letStillThingsBe } from './render/still.js'
import { makeRenderer, makePipeline, QUALITY } from './render/pipeline.js'
import { loadAssets } from './render/assets.js'
import { makeLoading } from './ui/loading.js'
import { Sound } from './audio/sound.js'
import { btn, detectLayout, padKind, setLayout, setPad, setTouch, onLayout } from './ui/keys.js'
import { paintSurfaces } from './render/painter.js'
import { Menu, loadSettings } from './ui/menu.js'
import { RaceHud } from './ui/racehud.js'
import { Race, clock } from './race/race.js'
import { Combo } from './race/combo.js'
import { ROUTES } from './race/routes.js'
import { City } from './city/events.js'
import { CityHud } from './ui/cityhud.js'

const canvas = document.getElementById('game')
// Loading, in stages with a share of the bar each (ui/loading.js). The menu only opens at the end.
const loading = makeLoading()
// the download starts at once and runs beside the first stages
const downloading = loadAssets(loading.download)
downloading.catch(() => {}) // a failure is thrown where it is awaited
loading.stage('WAKING THE GRAPHICS CARD', 0, 0.03)

const renderer = await makeRenderer(canvas)
letStillThingsBe(renderer)
// The canvas always runs at the screen's native resolution (crisp HUD and edges);
// only the 3D scene's internal resolution changes, and FSR 1 upscales it.
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))

// Hand-painted surfaces, generated in code (no photo textures).
// the city is inked in its shaders now; only props and the cathedral still use painted sheets
loading.stage('PAINTING THE CITY', 0.03, 0.06)
let painted = 0
const surfaces = await paintSurfaces(() => loading.at(++painted / 3), ['castle', 'church', 'metal'])
loading.stage('DOWNLOADING THE CITY', 0.06, 0.55)
const { models, hero } = await downloading
loading.downloaded()
loading.stage('BUILDING HOLLOW SPIRE', 0.55, 0.62)
// let the bar draw before the (blocking) city build
await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 3000)
await new Promise((r) => setTimeout(r, 0))
const world = buildCourse(scene, surfaces, models, hero)
const input = new Input(canvas)
const rig = new CameraRig(camera, world)
const player = new Player(scene, world, hero)
const fx = new Fx(scene)
// races (src/race): gates, clock and ghost; and the style meter, which runs everywhere
const raceHud = new RaceHud()
const combo = new Combo(world)
combo.onMove = (label, points, mult) => raceHud.move(label, points, mult)
let slow = 1 // time runs slow for a moment at the finish
let ending = 0
let result = null
const race = new Race(scene, world, hero, player, combo, {
  count: (n) => {
    raceHud.shout(n)
    sound.play('count')
  },
  go: () => {
    raceHud.shout('GO')
    sound.play('go')
  },
  gate: (i, n, delta, how) => {
    raceHud.gate(delta, how)
    if (how === 'miss') return sound.play('noboost')
    rig.punch(how === 'bullseye' ? 8 : 5)
    pad.rumble(0.15, how === 'bullseye' ? 0.8 : 0.5, 110)
    sound.play('gate', i / Math.max(1, n - 1))
  },
  finish: (r) => {
    result = r
    slow = 0.25
    ending = 1.3
    raceHud.shout('FINISH')
    sound.play('finish')
    menu.fillRaces((x) => race.bestOf(x))
  },
})
// the living city (src/city): a signal in the sky, and what waits under it
const cityHud = new CityHud()
let linger = 0 // seconds of slow motion left after the last blow
const city = new City(scene, world, player, {
  lit: () => {
    cityHud.say('A SIGNAL IS UP · GO TO THE RED MARK', false)
    sound.play('signal')
  },
  start: (kind) => {
    cityHud.say(kind === 'chase' ? 'DROP ON THE CAR · THREE HITS STOP IT' : 'TOUCH THE DRONE · IT DODGES TWICE')
    sound.play('go')
    if (kind === 'chase') sound.siren(0.03, 6)
  },
  corner: (near) => near > 0.05 && sound.play('screech', near),
  hit: (at) => dent(at),
  dodge: () => {
    sound.play('dodge')
    rig.kick(0.25)
  },
  won: ({ kind, time, best, at }) => {
    raceHud.shout(kind === 'chase' ? 'STOPPED' : 'CAUGHT')
    cityHud.say(`${kind === 'chase' ? 'CAR STOPPED' : 'DRONE CAUGHT'} IN ${clock(time)}${best ? ' · YOUR BEST' : ''}`)
    combo.add(kind === 'chase' ? 'stopped' : 'caught')
    dent(at, true)
    sound.play('finish')
    pad.rumble(0.7, 0.8, 300)
    touch.buzz(60)
    if (!calm()) {
      slow = 0.3
      linger = 0.5
    }
  },
  lost: () => {
    cityHud.say('IT GOT AWAY · THE SIGNAL WILL BE BACK', false)
    sound.play('lost')
  },
})
function dent(at, last) {
  fx.ring(at, last ? 7.5 : 5.5, 0.4)
  fx.dust(at, 7, 1)
}
const hands = [new THREE.Vector3(), new THREE.Vector3()]
// redraw every lit surface in ink: one cheap banded light instead of physically based shading
loading.stage('INKING THE STREETS', 0.62, 0.65)
inkScene(scene)
const hud = new Hud()
// Sound (all synthesized, audio/sound.js). Browsers only allow audio after a click or key press.
const sound = new Sound()
const wake = () => sound.start()
addEventListener('pointerdown', wake)
for (const type of ['pointerup', 'touchend']) addEventListener(type, wake) // iPhones only count the finger leaving
addEventListener('keydown', wake)
addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') hud.flash(sound.toggleMute() ? 'MUTED' : 'SOUND ON')
})
// menu ticks and clicks
document.getElementById('menu').addEventListener('mouseover', (e) => {
  if (e.target.closest?.('button') && !e.target.closest('button').contains(e.relatedTarget)) sound.uiTick()
})
document.getElementById('menu').addEventListener('click', (e) => {
  if (e.target.closest?.('button')) sound.uiSelect()
})
addEventListener('keydown', (e) => {
  if (!document.body.classList.contains('in-menu') || document.body.classList.contains('loading')) return
  if (['ArrowUp', 'ArrowDown'].includes(e.code)) sound.uiTick()
  else if (e.code === 'Enter') sound.uiSelect()
})
let stepIn = 0
// tricks pay: a finished trick refills some boost and builds flow, more for one you didn't just do
let lastTrick = null
const TRICK_NAMES = { frontflip: 'FRONT FLIP', backflip: 'BACKFLIP', corkscrew: 'CORKSCREW', twist: 'TWIST' }
function payTricks() {
  const k = player.model.trickDone
  if (!k) return
  player.model.trickDone = null
  const fresh = k !== lastTrick
  lastTrick = k
  player.boost = Math.min(2, player.boost + 0.35)
  player.flow = Math.min(1, (player.flow ?? 0) + (fresh ? 0.1 : 0.04))
  combo.add('trick', TRICK_NAMES[k])
  sound.tone({ dur: 0.25, type: 'triangle', f0: fresh ? 990 : 740, gain: 0.03 })
}
rig.yaw = world.spawnYaw

// ---- touch ----
const touch = new Touch(input, {
  device: (yes) => {
    document.body.classList.toggle('touch', yes)
    setTouch(yes)
  },
  pause: () => state === 'playing' && pause(),
})
// a page in the background keeps playing its sound: hush until the next tap
document.addEventListener('visibilitychange', () => document.hidden && touch.using && sound.ctx?.suspend())

// ---- gamepad ----
const pad = new Gamepad(input, {
  device: (kind) => {
    if (kind) touch.use(false)
    setPad(kind)
    document.body.classList.toggle('pad', !!kind) // no mouse pointer over the game
    if (kind) wake()
  },
  menu: (what) => {
    wake()
    if (menu.pad(what)) what === 'ok' || what === 'back' ? sound.uiSelect() : sound.uiTick()
    // some browsers do not count a gamepad button as permission to play sound
    if (what === 'ok' && state === 'playing') setTimeout(() => sound.ctx?.state === 'suspended' && hud.flash('CLICK ONCE FOR SOUND'), 900)
  },
  pause: () => pause(),
  lost: () => state === 'playing' && pause(), // unplugged, or its battery died
})
// what each moment feels like in the hands: deep motor, light motor, milliseconds
const FEEL = { catch: [0.25, 0.35, 90], perfect: [0.45, 0.8, 170], release: [0, 0.25, 60], launch: [0.4, 0.5, 130], boost: [0.35, 0.6, 160], wall: [0.2, 0.3, 70], wallkick: [0.4, 0.4, 100], bonk: [0.8, 0.5, 180], strike: [0.9, 0.7, 200], roll: [0.5, 0.3, 200], splash: [0.7, 0.4, 260], slam: [1, 0.9, 380] }
function feel(e) {
  if (e.type === 'land') {
    if (e.v > 8) {
      pad.rumble(Math.min(0.7, e.v * 0.025), 0.2, 120)
      touch.buzz(18)
    }
  } else if (FEEL[e.type]) {
    pad.rumble(...FEEL[e.type])
    touch.buzz(FEEL[e.type][2] * 0.2)
  }
}

// ---- settings ----
const settings = loadSettings()
const PRESETS = ['low', 'medium', 'high']
let preset = QUALITY[settings.quality] ?? QUALITY.medium
let post = makePipeline(renderer, scene, camera, preset)
let sceneScale = preset.maxScale
const fpsEl = document.getElementById('fps')
// WebGPU in Chrome and Edge; browsers without it fall back to WebGL 2, which is slower here
const BACKEND = renderer.backend?.isWebGPUBackend ? 'WEBGPU' : 'WEBGL 2'
const qualityEl = document.getElementById('quality')

function applySettings(s, changed) {
  if (changed === 'quality' || !changed) {
    const next = QUALITY[s.quality] ?? QUALITY.medium
    if (next !== preset || !changed) {
      if (changed) post.dispose()
      preset = next
      if (changed) post = makePipeline(renderer, scene, camera, preset)
      sceneScale = preset.maxScale
    }
  }
  world.setRain(s.rain === 'on')
  sound.setRain(s.rain === 'on')
  sound.setVolume(s.volume ?? 0.8)
  post.setSlip(s.slip === 'on')
  rig.invertY = s.invert === 'on'
  setLayout(s.keys)
  city.enabled = s.events !== 'off'
  if (!city.enabled) city.stop()
  rig.sens = 0.0022 * s.sens
  rig.distScale = s.cam ?? 1
  rig.padSens = s.padSens ?? 1
  pad.vibrate = touch.vibrate = s.rumble !== 'off'
  // assist: wall push, arc straightening and street centring all scale with it; reduced motion
  // turns off shake, roll, FOV kicks, the colour split and the speed lines
  player.assist = s.assist ?? 1
  rig.reduced = s.motion === 'on'
  post.setLines(s.motion !== 'on')
  if (s.motion === 'on') post.setSlip(false)
  fpsEl.style.display = qualityEl.style.display = s.fps === 'on' ? '' : 'none'
  qualityEl.textContent = `GRAPHICS ${preset.label}${phone ? '' : ' · G'}`
}
applySettings(settings)

// ---- game states: menu (city flyover), playing, paused ----
let state = 'menu'
// the browser may refuse the lock (clicked too soon after Esc, or inside a frame): not an error
// (a gamepad needs no mouse, and the browser would refuse it anyway; fingers get the whole screen instead)
const lockMouse = () => (touch.using ? touch.fill() : pad.using || canvas.requestPointerLock?.()?.catch?.(() => {}))
function pause() {
  state = 'paused' // before the mouse is let go, so that doesn't read as a second pause
  document.exitPointerLock?.()
  menu.showPause(race.active)
}
const menu = new Menu({
  settings,
  onApply: applySettings,
  onPlay: () => {
    leaveRace()
    city.stop()
    state = 'playing'
    menu.hide()
    rig.snap()
    lockMouse()
  },
  onResume: () => {
    state = 'playing'
    menu.hide()
    lockMouse()
  },
  onRestart: () => {
    leaveRace()
    player.reset()
    state = 'playing'
    menu.hide()
    lockMouse()
  },
  onRace: (id) => startRace(id),
  onRetry: () => startRace(race.route.id),
  onNext: () => startRace(ROUTES[(ROUTES.indexOf(race.route) + 1) % ROUTES.length].id),
  onQuit: () => {
    leaveRace()
    city.stop()
    state = 'menu'
    player.reset()
    menu.showMain()
  },
})
function startRace(id) {
  slow = 1
  result = null
  city.stop()
  cityHud.hush()
  race.start(id)
  handleEvents() // turns the camera to the first gate
  input.consumePressed()
  state = 'playing'
  menu.hide()
  if (document.pointerLockElement !== canvas) lockMouse()
}
function leaveRace() {
  slow = 1
  race.leave()
  combo.reset()
}
function showResult() {
  slow = 1
  state = 'result' // before the mouse is let go, so that doesn't read as a pause
  race.leave()
  document.exitPointerLock?.()
  menu.showResult(result)
}
menu.fillRaces((r) => race.bestOf(r))
// key labels follow the keyboard: the controls page and the in-game card redraw when it changes
menu.fillControls()
const hint = document.getElementById('hint'), hintKeys = hint.innerHTML
onLayout(() => {
  menu.fillControls()
  const kind = padKind()
  hint.innerHTML = kind ? `<kbd>D-PAD</kbd><span>choose</span><kbd>${btn('jump')}</kbd><span>select</span><kbd>${btn('dive')}</kbd><span>back</span>` : hintKeys
  if (menu.panel === 'settings') menu.pickRow(menu.row)
})
detectLayout()
document.addEventListener('pointerlockchange', () => {
  // Esc releases the mouse: that's the pause button
  if (document.pointerLockElement !== canvas && state === 'playing') {
    state = 'paused'
    menu.showPause(race.active)
  }
})
// clicking the game while playing re-captures the mouse
// where the browser refused to hold the mouse, Esc has nothing to release: pause on the key itself
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || e.defaultPrevented || state !== 'playing' || document.pointerLockElement === canvas) return
  state = 'paused'
  menu.showPause(race.active)
})
canvas.addEventListener('click', () => state === 'playing' && document.pointerLockElement !== canvas && lockMouse())

addEventListener('keydown', (e) => {
  if (e.code !== 'KeyG' || e.repeat || state !== 'playing') return
  menu.set('quality', PRESETS[(PRESETS.indexOf(settings.quality) + 1) % PRESETS.length])
  hud.flash(`GRAPHICS ${preset.label}`)
})

function resize() {
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
resize()

const STEP = 1 / 120
const calm = () => settings.motion === 'on'
const _fwd = new THREE.Vector3()
const _look = new THREE.Vector3()
let acc = 0
let last = performance.now()

// Dynamic resolution: hold ~60 fps by lowering the 3D scene's internal resolution (never the HUD).
let fpsFrames = 0
let fpsTime = 0
function governResolution(dt) {
  if (document.hidden) return
  fpsFrames++
  fpsTime += dt
  if (fpsTime < 1) return
  const fps = fpsFrames / fpsTime
  fpsFrames = 0
  fpsTime = 0
  let next = sceneScale
  if (phone) next = phoneScale(fps)
  else if (fps < 40) next = Math.max(0.85, sceneScale - 0.05) // never below 85%: lower the preset instead
  else if (fps > 57) next = Math.min(preset.maxScale, sceneScale + 0.03)
  if (Math.abs(next - sceneScale) > 0.001) {
    sceneScale = next
    post.setScale(sceneScale)
  }
  fpsEl.textContent = `${fps.toFixed(0)} fps · 3D ${Math.round(sceneScale * 100)}% · ${BACKEND}`
}

// A phone has no lower preset to go to, and a small dense screen that hides a lot: go down to 55%, then
// once more by drawing the whole screen coarser. If all that gained nothing, pixels were never the
// problem (a battery saver holding it at 30, say): put the sharp picture back and leave it.
let fpsFirst = 0, given = false
function phoneScale(fps) {
  if (given || state !== 'playing' || fps >= 50) return !given && fps > 57 && !fpsFirst ? Math.min(preset.maxScale, sceneScale + 0.03) : sceneScale
  fpsFirst ||= fps
  if (sceneScale > 0.56) return Math.max(0.55, sceneScale - 0.1)
  if (renderer.getPixelRatio() > 1.15) {
    renderer.setPixelRatio(1.15)
    resize()
    return 0.75
  }
  given = true
  if (fps > fpsFirst * 1.12) return sceneScale
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
  resize()
  return preset.maxScale
}

function handleEvents() {
  for (const e of player.events) {
    sound.play(e.type, e.v)
    feel(e)
    combo.event(e)
    // acrobatics: a perfect release always throws one, a good release now and then, a launch often
    const TRICKS = ['frontflip', 'backflip', 'corkscrew', 'twist']
    const pick = (list) => list[Math.floor(Math.random() * list.length)]
    let trick = null
    if (e.type === 'perfect') trick = pick(TRICKS)
    else if (e.type === 'release' && (e.v || 0) > 0.3 && Math.random() < 0.45) trick = pick(['frontflip', 'corkscrew', 'twist'])
    else if (e.type === 'launch' && Math.random() < 0.6) trick = 'backflip'
    else if (e.type === 'strike') trick = 'backflip'
    if (e.type === 'trickRequest') trick = pick(TRICKS.filter((k) => k !== lastTrick))
    if (trick && player.model.startTrick(trick)) sound.play('flip')
    switch (e.type) {
      case 'catch': rig.kick(0.25); rig.punch(4); break
      case 'release': rig.kick(0.35); rig.punch(3 + 5 * (e.v || 0)); break
      case 'launch': rig.kick(0.4); break
      case 'perfect': rig.kick(0.6); rig.punch(9); break
      case 'boost': rig.kick(0.5); rig.punch(6); break
      case 'roll': rig.kick(0.5); fx.ring(player.pos, 3 + e.v * 0.1, 0.35); fx.dust(player.pos, 8, 0.9, player.vel.clone().setY(0).multiplyScalar(0.15)); break
      case 'land': rig.kick(Math.min(0.5, e.v * 0.025)); if (e.v > 8) fx.dust(player.pos, 5, 0.6); break
      case 'slam':
        rig.kick(1.15)
        rig.punch(8)
        fx.ring(player.pos, 9, 0.5)
        fx.dust(player.pos, 14, 1.5)
        break
      case 'hop': fx.dust(player.pos, 4, 0.45); break
      case 'wall': rig.kick(0.3); fx.dust(player.pos, 5, 0.6); break
      case 'wallkick': rig.kick(0.4); rig.punch(5); fx.dust(player.pos, 7, 0.9); break
      case 'bonk': rig.kick(0.9); break
      case 'strike': rig.kick(0.8); rig.punch(8); break
      case 'bounce': rig.kick(Math.min(0.7, e.v * 0.03)); break
      case 'flip': rig.kick(0.25); break
      case 'reset': player.model.cape.fresh = true; rig.yaw = player.heading; rig.pitch = -0.38; rig.snap(); break
    }
  }
  player.events.length = 0
}

// The menu's backdrop: a slow cinematic orbit round the Spire and the cathedral.
function flyover(time) {
  const t = time * 0.035
  camera.position.set(Math.sin(t) * 210, 120 + Math.sin(t * 0.6) * 25, Math.cos(t) * 210)
  _look.set(20, 70, 30)
  camera.up.set(0, 1, 0)
  camera.lookAt(_look)
  const fov = tall(55, camera.aspect)
  if (camera.fov !== fov) {
    camera.fov = fov
    camera.updateProjectionMatrix()
  }
}

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1)
  last = now
  const time = now / 1000
  pad.poll(dt, state === 'playing')
  touch.update(state === 'playing', player)

  if (state === 'playing') {
    rig.look(input, dt)
    if (race.active && input.wasPressed('KeyR')) startRace(race.route.id)
    if (race.state === 'count') {
      race.count(dt)
      input.consumePressed()
      acc = 0
    } else {
      if (!player.grapple) player.findTarget(camera.position, rig.forward(_fwd))
      acc += dt * slow
      while (acc >= STEP) {
        player.step(STEP, input, rig)
        race.step(STEP)
        if (!race.active) city.step(STEP)
        input.consumePressed()
        acc -= STEP
      }
      handleEvents()
      combo.update(dt * slow, player)
      if (linger > 0 && (linger -= dt) <= 0) slow = 1
    }
    if (race.state === 'done' && (ending -= dt) <= 0) showResult()
  } else {
    input.consumePressed()
    acc = 0
  }

  player.render(state === 'playing' ? dt * slow : dt, state === 'playing' ? acc / STEP : 1)
  race.update(state === 'playing' ? dt * slow : 0, calm())
  if (state === 'menu') flyover(time)
  else rig.follow(dt, player, player.renderPos)
  const quick = player.vel.length()
  fx.update(dt, camera, player.model.hands(hands), state === 'playing' && player.state !== 'ground' && !calm() ? Math.min(1, Math.max(0, (quick - 24) / 14)) : 0)
  if (phone) hideFar(camera.position)
  city.update(state === 'playing' ? dt * slow : 0, state === 'playing' ? acc / STEP : 1, time, camera, calm())
  world.update(camera.position, time, player.vel, state === 'menu' ? camera.position : player.renderPos)
  hud.update(dt, player, camera)
  raceHud.update(race, combo, camera, city)
  cityHud.update(city)
  payTricks()
  // footsteps at the pace of the stride; the wind and the city every frame
  const ground = Math.hypot(player.vel.x, player.vel.z)
  if (state === 'playing' && player.state === 'wall') {
    stepIn -= dt * 6.5
    if (stepIn <= 0) {
      stepIn = 1
      sound.step(1.1)
    }
  }
  if (state === 'playing' && player.state === 'ground' && ground > 1.5 && !player.perched) {
    stepIn -= (dt * ground) / (ground > 9 ? 2.4 : 1.5)
    if (stepIn <= 0) {
      stepIn = 1
      sound.step(ground > 9 ? 1.2 : 0.8)
    }
  }
  sound.quarry = city.noise > 0 ? { kind: city.kind, near: city.noise, speed: city.thing.v } : null
  sound.update(dt, player.vel.length(), player.pos.y, state !== 'playing')
  input.endFrame()

  // the sun-and-moon shadow map redraws every other frame: half the cost, barely visible
  post.update(state === 'playing' ? player.vel.length() : 0)
  post.render()
  governResolution(dt)
}
// Everything is built and drawn once behind the loading bar, so nothing is left to do mid-game.
// Whatever a player sees for the first time otherwise costs a pause right then: its shaders are built
// (a fifth of a second for the first puff of dust) and its shape is sent to the graphics card.
// So hidden things are shown too, and nothing is skipped for being off screen.
// In 16 batches: few enough pauses to be quick, short enough that the page never freezes.
{
  const leaves = [], groups = []
  scene.traverse((o) => {
    if (o.isMesh || o.isLine || o.isPoints || o.isSprite) leaves.push(o)
    else if (!o.visible) groups.push(o)
  })
  const was = leaves.map((o) => [o.visible, o.frustumCulled, o.count])
  for (const g of groups) g.visible = true
  for (const o of leaves) {
    o.frustumCulled = false
    if (o.count === 0) o.count = 1
  }
  const BATCHES = 16
  loading.stage('PREPARING SHADERS', 0.65, 0.94)
  for (let k = 0; k < BATCHES; k++) {
    const lo = Math.floor((k * leaves.length) / BATCHES), hi = Math.floor(((k + 1) * leaves.length) / BATCHES)
    leaves.forEach((o, i) => (o.visible = i >= lo && i < hi))
    try {
      await post.prepare()
      post.update(60) // with the effects of speed on, so those are ready too
      post.render()
    } catch (e) {
      console.warn('preparing shaders', e)
    }
    loading.at((k + 1) / BATCHES)
    await new Promise((r) => setTimeout(r, 0))
  }
  leaves.forEach((o, i) => {
    ;[o.visible, o.frustumCulled] = was[i]
    if (was[i][2] === 0) o.count = 0
  })
  for (const g of groups) g.visible = false
}
// Draw a few frames behind the title screen (the post-processing builds on its first frame), and
// only then open the menu: PLAY can never start on a black screen.
loading.stage('DRAWING THE FIRST FRAME', 0.94, 0.995)
let drawn = 0
renderer.setAnimationLoop((now) => {
  frame(now)
  drawn++
})
while (drawn < 4) await new Promise((r) => setTimeout(r, 30))
race.leave()
await loading.finish()
menu.ready()

// Handy in the browser console while tuning: __wraith.TUNE.pullMax = 45
window.__wraith = { frame, player, rig, world, TUNE, input, renderer, scene, sound, race, combo, city, pad, touch, startRace, get post() { return post }, menu, settings, get state() { return state }, set state(v) { state = v } }
