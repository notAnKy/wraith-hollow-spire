import * as THREE from 'three/webgpu'
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js'
import { vec3, float, abs, dot, normalize, normalWorld, positionWorld, positionGeometry, cameraPosition, smoothstep, step, fract, max, mix, uniform } from 'three/tsl'
import { inkKey } from '../render/ink.js'
import { Actor } from './actor.js'
import { Cape } from './cape.js'
import { SUITS } from './looks.js'

const damp = (k, dt) => 1 - Math.exp(-k * dt)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const HIP = 1.0 // pitch/bank pivot height
const _rope = new THREE.Vector3()
const _yUp = new THREE.Vector3(0, 1, 0)
const _sa = new THREE.Vector3()
const _sb = new THREE.Vector3()
const _cur = new THREE.Vector3()
const _want = new THREE.Vector3()
const _qd = new THREE.Quaternion()
const _pq = new THREE.Quaternion()
const _qx = new THREE.Quaternion()
const _qt = new THREE.Quaternion()

// The suit, inked the way comics draw a black costume: near-black with hard blue-violet highlight
// shapes on the side facing the light, a sharp sliver of shine, and a hot red rim where the body
// turns away against the city behind. Unlit (it carries its own light), so it matches the city's ink.
// base, hi: nodes. skin: the look it wears, for the body only (gloves, boots, lines and hatching).
function inkSuit({ base, hi, shine = 0.35, rim = 0.8, side, skin } = {}) {
  const m = new THREE.MeshBasicNodeMaterial(side !== undefined ? { side } : {})
  const N = normalWorld
  const V = normalize(cameraPosition.sub(positionWorld))
  const nl = dot(N, inkKey.dir)
  const fill = N.y.mul(0.5).add(0.5)
  const broad = smoothstep(0.5, 0.56, nl)
  const sliver = smoothstep(0.955, 0.968, dot(N, normalize(inkKey.dir.add(V))))
  const edge = smoothstep(0.74, 0.8, float(1).sub(abs(dot(N, V))))
  if (skin) {
    // the body as it was modelled, arms straight out, in metres: hands past 0.56, boots below 0.44
    const x = abs(positionGeometry.x), y = positionGeometry.y
    const limb = max(max(step(0.56, x), step(y, 0.44)), step(abs(y.sub(0.99)), 0.028))
    base = mix(base, skin.limb, limb)
    hi = mix(hi, skin.limbLight, limb)
    // ink hatching where the light turns away
    const hatch = step(0.74, fract(y.add(x.mul(0.8)).mul(27))).mul(step(nl, 0.2)).mul(limb.oneMinus()).mul(skin.print)
    base = base.mul(hatch.mul(0.86).oneMinus())
    // down the ribs and the legs, along the arms, round the cuffs and the boot tops
    const seam = step(abs(positionGeometry.z.add(0.03)), 0.005).mul(step(0.075, x))
    const cuff = max(step(abs(x.sub(0.56)), 0.007), step(abs(y.sub(0.44)), 0.007))
    m.userData.line = skin.line.mul(max(seam, cuff))
  }
  m.colorNode = base.mul(fill.mul(0.5).add(0.6)).add(hi.mul(broad)).add(vec3(0.5, 0.56, 0.8).mul(sliver).mul(shine))
  // two rims: hot red from the street on the shade side, pale moonlight on the other
  m.emissiveNode = mix(vec3(1.0, 0.12, 0.28), vec3(1.0, 0.8, 0.75), smoothstep(0.0, 0.2, nl)).mul(edge).mul(rim).mul(1.25)
  if (skin) m.emissiveNode = m.emissiveNode.add(m.userData.line)
  return m
}

function wingShape() {
  const s = new THREE.Shape()
  s.moveTo(0, 0.05)
  s.lineTo(2.2, 0.32)
  s.lineTo(1.85, -0.22)
  s.lineTo(1.48, -0.12)
  s.lineTo(1.08, -0.5)
  s.lineTo(0.66, -0.38)
  s.lineTo(0.18, -0.95)
  s.lineTo(0, -0.88)
  s.closePath()
  return s
}

// Wraith: the Quaternius superhero body in a black suit, with our own helmet, emblem and blade wings.
export class WraithModel {
  constructor(scene, hero) {
    this.root = new THREE.Group()
    this.body = new THREE.Group()
    this.body.position.y = HIP
    this.root.add(this.body)
    scene.add(this.root)

    const model = SkeletonUtils.clone(hero.scene)
    model.position.y = -HIP
    this.body.add(model)
    this.model = model

    // what the suit's shaders read: changed by dress(), never rebuilt
    const colour = () => uniform(new THREE.Vector3())
    const skin = (this.skin = { body: colour(), light: colour(), limb: colour(), limbLight: colour(), line: colour(), print: uniform(0) })
    const suit = inkSuit({ base: skin.body, hi: skin.light, skin })
    // everything on him that glows in one colour, and how strongly
    this.glow = []
    const accent = (m, power) => {
      this.glow.push([m, power])
      return m
    }
    model.traverse((o) => {
      if (!o.isMesh) return
      o.frustumCulled = false
      o.castShadow = true
      if (o.isSkinnedMesh && o.name.includes('SuperHero')) {
        o.material = suit
      } else {
        o.visible = false // eyes and brows sit under the helmet
      }
    })

    const bone = (n) => model.getObjectByName(n)
    this.bones = {}
    for (const n of ['Head', 'neck_01', 'spine_01', 'spine_02', 'spine_03', 'pelvis', 'foot_l', 'foot_r', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r']) {
      this.bones[n] = bone(n)
    }
    // Bind pose (a T-pose): arms straight out. Blending arms toward it spreads them along the wings.
    this.bind = {}
    for (const [n, b] of Object.entries(this.bones)) if (b) this.bind[n] = b.quaternion.clone()

    // Which way is the model facing? The chest sits in front of the spine, so measure it.
    this.root.updateMatrixWorld(true)
    const headPos = this.bones.Head.getWorldPosition(new THREE.Vector3())
    const chestPos = this.bones.spine_03.getWorldPosition(new THREE.Vector3())
    const box = new THREE.Box3().setFromObject(model.getObjectByName('SuperHero_Male') ?? model)
    // glTF characters face +Z; our game's forward is -Z, so turn the model round
    model.rotation.y = Math.PI
    this.root.updateMatrixWorld(true)
    const fwd = new THREE.Vector3(0, 0, -1)
    headPos.copy(this.bones.Head.getWorldPosition(new THREE.Vector3()))
    chestPos.copy(this.bones.spine_03.getWorldPosition(new THREE.Vector3()))
    void box

    // ---- helmet: a smooth cowl, swept-back fins, angled white eyes, a cyan line round the visor ----
    const helmetMat = inkSuit({ base: skin.body.mul(vec3(0.8, 0.8, 0.818)), hi: skin.light.mul(vec3(1.143, 1.111, 1.182)), shine: 0.6 })
    const helmet = new THREE.Group()
    const center = headPos.clone().add(new THREE.Vector3(0, 0.085, 0)).addScaledVector(fwd, 0.015)
    helmet.position.copy(center)
    const cowl = new THREE.Mesh(new THREE.SphereGeometry(0.128, 32, 24), helmetMat)
    cowl.scale.set(0.95, 1.12, 1.08)
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 16), helmetMat)
    jaw.scale.set(0.95, 0.8, 1.0)
    jaw.position.set(0, -0.07, -0.025)
    helmet.add(cowl, jaw)
    for (const s of [-1, 1]) {
      // fins sweep back from the temples: a wraith's crest, not ears
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.2, 4), helmetMat)
      fin.position.set(s * 0.09, 0.06, 0.07)
      fin.rotation.set(1.15, 0, -s * 0.35)
      helmet.add(fin)
      const eye = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.016), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 9, 9), side: THREE.DoubleSide }))
      eye.position.set(s * 0.045, 0.005, -0.134)
      eye.rotation.set(0, Math.PI, s * -0.3)
      helmet.add(eye)
    }
    const visor = new THREE.Mesh(
      new THREE.TorusGeometry(0.115, 0.0035, 6, 40, Math.PI * 0.9),
      accent(new THREE.MeshBasicMaterial(), 4),
    )
    visor.position.set(0, -0.012, -0.012)
    visor.rotation.set(Math.PI / 2 - 0.12, 0, Math.PI * 1.05)
    visor.scale.set(1, 1.12, 1)
    helmet.add(visor)
    helmet.traverse((o) => (o.castShadow = true))
    this.root.add(helmet)
    this.root.updateMatrixWorld(true)
    this.bones.Head.attach(helmet)

    // ---- emblem on the chest: an upside-down crescent split by one slash ----
    const accentMat = accent(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 4)
    const emblem = new THREE.Group()
    emblem.position.copy(chestPos).addScaledVector(fwd, 0.17).add(new THREE.Vector3(0, 0.06, 0))
    const crescent = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.068, 20, 1, Math.PI * 0.12, Math.PI * 0.76), accentMat)
    const slash = new THREE.Mesh(new THREE.PlaneGeometry(0.011, 0.14), accentMat)
    emblem.add(crescent, slash)
    this.root.add(emblem)
    this.root.updateMatrixWorld(true)
    this.bones.spine_03.attach(emblem)

    // ---- blade wings from the upper back ----
    const wingGeo = new THREE.ShapeGeometry(wingShape())
    const edgeGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(2.2, 0.32, 0), new THREE.Vector3(1.85, -0.22, 0)])
    const wingMat = inkSuit({ base: skin.body.mul(vec3(1.2, 1, 1.182)), hi: skin.light.mul(vec3(0.857, 0.778, 0.818)), shine: 0.2, rim: 0.5, side: THREE.DoubleSide })
    const edgeMat = accent(new THREE.LineBasicMaterial(), 5)
    // a world-aligned mount on the spine: wing pivots rotate in model axes and follow the back
    const mount = new THREE.Group()
    mount.position.copy(chestPos).addScaledVector(fwd, -0.12).add(new THREE.Vector3(0, 0.12, 0))
    this.root.add(mount)
    this.root.updateMatrixWorld(true)
    this.bones.spine_03.attach(mount)
    this.wings = []
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group()
      pivot.position.x = s * 0.12
      const wing = new THREE.Mesh(wingGeo, wingMat)
      wing.castShadow = true
      wing.add(new THREE.Line(edgeGeo, edgeMat))
      pivot.add(wing)
      pivot.scale.x = s
      mount.add(pivot)
      this.wings.push(pivot)
    }

    // the cape hangs from the same mount
    this.cape = new Cape(scene, mount, this.bones)

    // ---- animation ----
    this.actor = new Actor(this.bones, this.bind)
    this.mixer = new THREE.AnimationMixer(model)
    this.actions = {}
    for (const clip of hero.animations) {
      // keep the body on the spot: our physics moves it, not the clip
      clip.tracks = clip.tracks.filter((t) => !(t.name.startsWith('root.') && t.name.endsWith('.position')))
      this.actions[clip.name] = this.mixer.clipAction(clip)
    }
    const once = ['Roll', 'Jump_Land', 'Jump_Start']
    for (const n of once) {
      const a = this.actions[n]
      if (a) {
        a.setLoop(THREE.LoopOnce, 1)
        a.clampWhenFinished = true
      }
    }
    this.current = null
    // every bone posed on top of the clips, with its rotation as the clip left it
    this.clean = Object.values(this.bones).filter(Boolean).map((b) => [b, b.quaternion.clone()])
    this.play('Idle_Loop')

    this.open = 0
    this.spread = 0
    this.bankY = 0
    this.reach = 0
    // where the line leaves his hand (world space), for the grapple line
    this.hand = new THREE.Vector3()
    this.handOk = false
    this._q = new THREE.Quaternion()
    this.dress(null, SUITS[0])
  }

  // a cape and a suit from looks.js; either may be left out
  dress(cape, suit) {
    if (cape) this.cape.dress(cape)
    if (!suit) return
    const S = this.skin
    S.body.value.fromArray(suit.body)
    S.light.value.fromArray(suit.light)
    S.limb.value.fromArray(suit.limb ?? suit.body)
    S.limbLight.value.fromArray(suit.limbLight ?? suit.light)
    S.line.value.fromArray(suit.line ?? [0, 0, 0])
    S.print.value = suit.print ?? 0
    for (const [m, power] of this.glow) m.color.fromArray(suit.accent).multiplyScalar(power)
  }

  // Point one arm at a world position (a one-bone aim: elbow and wrist straightened to the bind pose).
  reachFor(target, w) {
    const B = this.bones
    if (!B.upperarm_r || !B.upperarm_l) return
    this.root.updateMatrixWorld(true)
    const right = B.upperarm_r.getWorldPosition(_sa).distanceToSquared(target) < B.upperarm_l.getWorldPosition(_sb).distanceToSquared(target)
    const up = right ? B.upperarm_r : B.upperarm_l
    const lo = right ? B.lowerarm_r : B.lowerarm_l
    const hand = right ? B.hand_r : B.hand_l
    lo.quaternion.slerp(this.bind[lo.name], w)
    hand.quaternion.slerp(this.bind[hand.name], w)
    up.updateMatrixWorld(true)
    const sh = up.getWorldPosition(_sa)
    _cur.subVectors(hand.getWorldPosition(_sb), sh).normalize()
    _want.subVectors(target, sh).normalize()
    _qd.setFromUnitVectors(_cur, _want)
    // world-space turn -> the bone's own space: P^-1 * qd * P
    up.parent.getWorldQuaternion(_pq)
    _qx.copy(_pq).invert().multiply(_qd).multiply(_pq)
    _qt.copy(_qx).multiply(up.quaternion)
    up.quaternion.slerp(_qt, w)
    up.updateMatrixWorld(true)
    hand.getWorldPosition(this.hand)
    this.handOk = true
  }

  // Acrobatics: a flip, a corkscrew or a twist, played over whatever he's doing in the air.
  startTrick(kind) {
    if (this.trick) return false
    this.trick = { kind, t: 0, dur: kind === 'corkscrew' ? 0.75 : kind === 'twist' ? 0.65 : 0.6 }
    return true
  }

  play(name, fade = 0.18, speed = 1) {
    const next = this.actions[name]
    if (!next) return
    next.timeScale = speed
    if (this.current === name) return
    const prev = this.actions[this.current]
    next.reset().setEffectiveWeight(1).fadeIn(fade).play()
    if (prev) prev.fadeOut(fade)
    this.current = name
  }

  update(dt, p, pos, ground = 0) {
    this.root.position.copy(pos)
    this.root.rotation.y = p.heading
    const A = this.actor

    const h = Math.hypot(p.vel.x, p.vel.z)
    // where the body leans when it isn't falling (falling belongs to the actor)
    let tPitch = 0
    let tBank = 0
    let tOpen = 0
    let tSpread = 0
    let tRoll = 0
    switch (p.state) {
      case 'glide':
        this.play('Jump_Loop', 0.25)
        tPitch = -Math.PI / 2 + p.glide.pitch + 0.25
        tBank = -p.bank * 0.9
        tOpen = p.diving ? 0.35 : 1
        tSpread = p.diving ? 0.2 : 1
        break
      case 'grapple': {
        this.play('Jump_Loop', 0.15)
        // hang from the rope: the body leans toward the grip, forward and to the side
        const a = p.grapple?.t?.aim
        if (a) {
          _rope.set(a.x - pos.x, a.y - pos.y - HIP, a.z - pos.z).applyAxisAngle(_yUp, -p.heading)
          tPitch = -clamp(Math.atan2(-_rope.z, Math.max(0.5, _rope.y)), -1.0, 1.1)
          tRoll = -clamp(Math.atan2(_rope.x, Math.max(0.5, _rope.y)), -0.85, 0.85)
        } else tPitch = -0.45
        break
      }
      case 'air':
        this.play('Jump_Loop', 0.2)
        break
      case 'wall':
        // running on the wall: feet to it, the body thrown out from it
        this.play('Sprint_Loop', 0.1, clamp(p.vel.length() / 8, 0.9, 1.7))
        tPitch = p.wall.up ? 1.05 : -0.12
        tRoll = p.wall.up ? 0 : p.wall.side * 0.62
        break
      default:
        if (A.slam > 0 && h < 6) this.play('Crouch_Idle_Loop', 0.05)
        else if (p.rollTime > 0) this.play('Roll', 0.08, 1.4)
        else if (p.perched) this.play('Crouch_Idle_Loop', 0.25)
        else if (h < 0.6) this.play('Idle_Loop', 0.25)
        else if (h < 3.5) this.play('Walk_Loop', 0.2, h / 1.6)
        else if (h < 9) this.play('Jog_Fwd_Loop', 0.2, h / 4.5)
        else this.play('Sprint_Loop', 0.2, h / 8.5)
        // leaning into the run and into turns
        tPitch = p.rollTime > 0 ? 0 : -0.012 * h
        tRoll = clamp((p.turning ?? 0) * h * 0.012, -0.3, 0.3)
    }

    if (this.trick && (p.state === 'ground' || p.state === 'grapple' || p.state === 'wall')) this.trick = null
    A.act(dt, p, ground, this.trick)
    if (p.state !== 'air') {
      // whole turns picked up in the air are dropped on the way out
      while (A.pitch.x < -Math.PI) A.pitch.x += Math.PI * 2
      while (A.pitch.x > Math.PI) A.pitch.x -= Math.PI * 2
      A.pitch.step(tPitch, p.state === 'ground' ? 220 : 120, 0.8, dt)
      A.roll.step(tRoll, 120, 0.75, dt)
    }
    this.bankY += (tBank - this.bankY) * damp(8, dt)
    this.open += (tOpen - this.open) * damp(12, dt)
    this.spread += (tSpread - this.spread) * damp(9, dt)
    // an acrobatic trick on top of the pose: a whole turn about one axis, eased in and out
    let tx = 0, ty = 0, tz = 0
    if (this.trick) {
      const tr = this.trick
      tr.t += dt
      const u = Math.min(1, tr.t / tr.dur), e = u * u * (3 - 2 * u), a = e * Math.PI * 2
      if (tr.kind === 'frontflip') tx = -a
      else if (tr.kind === 'backflip') tx = a
      else if (tr.kind === 'corkscrew') tz = a
      else ty = a
      if (u >= 1) {
        // landed clean in the air: the game pays for it (main.js)
        this.trickDone = tr.kind
        this.trick = null
      }
    }
    // leaning means tilting when upright, and turning about his own length when he's face down
    const px = A.pitch.x, lean = A.roll.x
    this.body.rotation.set(px + tx, this.bankY + ty + lean * Math.sin(px), lean * Math.cos(px) + tz)
    // a hard landing drops him onto one knee
    this.body.position.y = HIP - 0.12 * Math.min(1, A.slam * 5)
    // on a wall his feet reach for it, so the body stands off a little
    const onWall = p.state === 'wall' ? 1 : 0
    const ox = onWall && !p.wall.up ? -0.24 * p.wall.side : 0, oz = onWall && p.wall.up ? 0.5 : 0
    this.body.position.x += (ox - this.body.position.x) * damp(14, dt)
    this.body.position.z += (oz - this.body.position.z) * damp(14, dt)

    // The mixer leaves a bone alone when the clip's value has not changed since last frame, so what we
    // bent on top of it must be undone first, or the bends add up and his spine winds round and round.
    for (const [b, q] of this.clean) b.quaternion.copy(q)
    this.mixer.update(dt)
    for (const [b, q] of this.clean) q.copy(b.quaternion)

    // the airborne pose, over the clip
    A.apply(this.body)

    // Glide pose on top of the clip: arms out along the wings, legs straight back.
    if (this.spread > 0.01) {
      for (const n of ['clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r']) {
        const b = this.bones[n]
        if (b) b.quaternion.slerp(this.bind[n], this.spread)
      }
    }

    // With a line out, the arm nearest the grip straightens and reaches along it; the line leaves that hand.
    const grip = p.grapple?.t?.aim
    this.reach += ((grip ? 1 : 0) - this.reach) * damp(grip ? 18 : 8, dt)
    this.handOk = false
    if (grip && this.reach > 0.02) this.reachFor(grip, this.reach)

    // Wings: folded away under the cape -> spread wide.
    const o = this.open
    for (const w of this.wings) {
      w.visible = o > 0.12
      w.rotation.set(0.12 * (1 - o), 0, -1.45 * (1 - o) * w.scale.x)
      w.children[0].scale.set(0.42 + 0.58 * o, 0.28 + 0.72 * o, 1)
    }
    this.root.updateMatrixWorld(true)
    this.cape.floor = 0.03 - ground
    this.cape.update(dt, pos, p.vel)
  }

  // World positions of both hands, for the ribbons.
  hands(out) {
    out[0].setFromMatrixPosition(this.bones.hand_l.matrixWorld)
    out[1].setFromMatrixPosition(this.bones.hand_r.matrixWorld)
    return out
  }

  // Dropped from a great height and stuck the landing.
  slam() {
    this.actor.slam = 0.75
  }
}
