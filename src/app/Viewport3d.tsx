import { t } from '../i18n'
import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer, PerspectiveCamera, useGLTF } from '@react-three/drei'
import { resolvePose } from '../lib/poses.ts'
import { availableFaces, faceVisibility, type FaceId } from '../lib/face.ts'
import { ACESFilmicToneMapping, AnimationMixer, Euler, Quaternion, Box3, CanvasTexture, Color, LinearSRGBColorSpace, MathUtils, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial as StdMat, Object3D, Vector2, Vector3, type AnimationAction, type BufferAttribute, type Material, type Mesh, type MeshStandardMaterial, NoToneMapping, type PerspectiveCamera as Cam, SRGBColorSpace } from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { dragPan, dragRotation } from '../lib/gizmo.ts'
import { planTint, retintVertex, type TintMaterial } from '../lib/tint.ts'
import { TONE, WEB_LIGHTS } from '../lib/render-config.ts'
import { LIMITS, clamp, type CharFinish, type LightId, type SceneState } from '../lib/scene.ts'

/** 형태 확인 토글. 화면에서만 보이고 내보내기와 고퀄 렌더에는 들어가지 않는다. spinKey 는 한 바퀴 돌리기를 누를 때마다 오른다 */
export type Inspect = { shape: boolean; wire: boolean; spinKey: number }
export const NO_INSPECT: Inspect = { shape: false, wire: false, spinKey: 0 }
type InspectBox = MutableRefObject<{ cfg: Inspect; suspend: boolean }>

export type ViewportHandle = {
  exportPng(size: number): Promise<Blob>
  /** 지금 모델(회전·팬·색·표정·자세 그대로)을 glb 로. 고퀄 렌더가 이걸 받아 그린다 */
  exportGlb(): Promise<ArrayBuffer>
}

const TONE_MAP = { ACESFilmic: ACESFilmicToneMapping, None: NoToneMapping } as const
const MODEL_NAME = 'pinch-model'

/** 애니메이션 상태. 되돌리기 기록에는 넣지 않는다. clip 이 null 이면 기본 자세 */
export type AnimState = { clip: string | null; time: number; playing: boolean }
export type ClipInfo = { name: string; duration: number }

/** 원래 색과 무늬는 두고 질감만 바꾼다 */
const FINISH_PROPS = {
  clay: { roughness: 0.82, clearcoat: 0, transmission: 0 },
  gloss: { roughness: 0.28, clearcoat: 0.6, transmission: 0 },
  glass: { roughness: 0.06, clearcoat: 0, transmission: 0.9 },
} as const

/** 메시 겉넓이(월드 단위). 꼭짓점 수는 둥근 부품이 크게 잡혀서 넓이로 잰다 */
function surfaceArea(mesh: Mesh, start = 0, count = Infinity): number {
  const pos = mesh.geometry.attributes.position
  if (!pos) return 0
  mesh.updateWorldMatrix(true, false)
  const idx = mesh.geometry.index
  const total = idx ? idx.count : pos.count
  const end = Math.min(total, start + count)
  const a = new Vector3(), b = new Vector3(), c = new Vector3()
  const at = (i: number, v: Vector3) => v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(mesh.matrixWorld)
  let sum = 0
  for (let i = start; i + 2 < end; i += 3) {
    at(i, a); at(i + 1, b); at(i + 2, c)
    sum += b.sub(a).cross(c.sub(a)).length() / 2
  }
  return sum
}

/** 꼭짓점 색(COLOR_0)을 쓰는 재질인가. 풍선 결 아이콘처럼 색이 재질이 아니라 꼭짓점에 든 것 */
const vertexColorOf = (mesh: Mesh, m: Material): BufferAttribute | undefined => ((m as MeshStandardMaterial).vertexColors ? ((mesh.userData.origGeometry ?? mesh.geometry).getAttribute('color') as BufferAttribute | undefined) : undefined)

/** 꼭짓점 색 평균과 재질 색을 곱한 대표색(sRGB). 곱은 선형 색에서 한다 */
function meanVertexHex(attr: BufferAttribute, base: Color): string {
  let r = 0, g = 0, b = 0
  for (let i = 0; i < attr.count; i++) {
    r += attr.getX(i)
    g += attr.getY(i)
    b += attr.getZ(i)
  }
  const n = Math.max(1, attr.count)
  return `#${new Color().setRGB((r / n) * base.r, (g / n) * base.g, (b / n) * base.b, LinearSRGBColorSpace).getHexString(SRGBColorSpace)}`
}

/** 파일에 든 재질의 색, 겉넓이, 이름. 주색 고르기에 쓴다. 꼭짓점 색 재질은 꼭짓점 색 평균을 색으로 본다 */
function originalMaterials(root: Object3D): TintMaterial[] {
  const byId = new Map<string, TintMaterial>()
  root.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.isMesh) return
    const orig = (mesh.userData.origMaterial ??= mesh.material) as Material | Material[]
    const list = Array.isArray(orig) ? orig : [orig]
    list.forEach((m, i) => {
      const c = (m as MeshStandardMaterial).color
      if (!c) return
      const group = Array.isArray(orig) ? mesh.geometry.groups.filter((g) => g.materialIndex === i).reduce((n, g) => n + surfaceArea(mesh, g.start, g.count), 0) : surfaceArea(mesh)
      const prev = byId.get(m.uuid)
      const vc = vertexColorOf(mesh, m)
      if (prev) prev.weight += group
      else byId.set(m.uuid, { key: m.uuid, hex: vc ? meanVertexHex(vc, c) : `#${c.getHexString(SRGBColorSpace)}`, weight: group, name: m.name || mesh.name })
    })
  })
  return [...byId.values()]
}

function applyLook(root: Object3D, finish: CharFinish, tint: string) {
  const mats = originalMaterials(root)
  const plan = tint ? planTint(mats, tint) : new Map<string, string>()
  const meanOf = new Map(mats.map((m) => [m.key, m.hex]))
  root.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.isMesh) return
    mesh.userData.origMaterial ??= mesh.material
    mesh.userData.origGeometry ??= mesh.geometry
    const orig = mesh.userData.origMaterial as Material | Material[]
    // 꼭짓점 색 재질은 재질 색이 아니라 꼭짓점 색을 옮긴다. 색을 옮긴 복제 지오메트리를 쓰고, 안 옮기면 원본으로 돌린다
    mesh.geometry = mesh.userData.origGeometry as Mesh['geometry']
    for (const m of Array.isArray(orig) ? orig : [orig]) {
      const to = plan.get(m.uuid)
      const attr = to ? vertexColorOf(mesh, m) : undefined
      if (!to || !attr) continue
      const geo = (mesh.userData.origGeometry as Mesh['geometry']).clone()
      const out = geo.getAttribute('color') as BufferAttribute
      const from = meanOf.get(m.uuid)!
      const c = new Color()
      for (let i = 0; i < out.count; i++) {
        c.setRGB(out.getX(i), out.getY(i), out.getZ(i), LinearSRGBColorSpace)
        c.setStyle(retintVertex(`#${c.getHexString(SRGBColorSpace)}`, from, to), SRGBColorSpace)
        out.setXYZ(i, c.r, c.g, c.b)
      }
      out.needsUpdate = true
      mesh.geometry = geo
      break
    }
    if (finish === 'original' && plan.size === 0) {
      mesh.material = orig
      return
    }
    const convert = (m: Material) => {
      const src = m as MeshStandardMaterial
      let out: Material
      if (finish === 'original') out = m.clone()
      else {
        const f = FINISH_PROPS[finish]
        out = new MeshPhysicalMaterial({ color: src.color, map: src.map, vertexColors: src.vertexColors, side: src.side, roughness: f.roughness, metalness: 0, clearcoat: f.clearcoat, transmission: f.transmission, thickness: 0.4, ior: 1.45 })
      }
      const hex = plan.get(m.uuid)
      if (hex && !vertexColorOf(mesh, m)) (out as MeshStandardMaterial).color = new Color().setStyle(hex, SRGBColorSpace)
      return out
    }
    mesh.material = Array.isArray(orig) ? orig.map(convert) : convert(orig)
  })
}

const deg = MathUtils.degToRad

/** 모델을 복제해 긴 변 2.0 으로 줄이고 가운데로 옮긴다 */
function useNormalized(url: string) {
  // Draco 압축 해제기는 외부에서 받아야 해서 쓰지 않는다
  const gltf = useGLTF(url, false)
  return useMemo(() => {
    const root = clone(gltf.scene)
    const names: string[] = []
    root.traverse((o) => names.push(o.name))
    const box = new Box3().setFromObject(root)
    const size = box.getSize(new Vector3())
    const center = box.getCenter(new Vector3())
    const s = 2 / Math.max(size.x, size.y, size.z, 1e-6)
    root.scale.multiplyScalar(s)
    root.position.sub(center.multiplyScalar(s))
    const wrap = new Object3D()
    wrap.add(root)
    return { obj: wrap, clips: gltf.animations, names }
  }, [gltf])
}

interface ModelProps {
  url: string
  state: SceneState
  /** 캐릭터일 때만 값이 있다. 아이콘은 null(결별 파일을 그대로 쓴다) */
  finish: CharFinish | null
  anim: AnimState
  onLoaded: (url: string) => void
  onClips: (clips: ClipInfo[]) => void
  onFaces: (faces: FaceId[]) => void
  onAnimTime: (t: number) => void
}

function Model({ url, state, finish, anim, onLoaded, onClips, onFaces, onAnimTime }: ModelProps) {
  const { obj, clips, names } = useNormalized(url)
  const mixer = useMemo(() => new AnimationMixer(obj), [obj])
  const actionRef = useRef<{ name: string; action: AnimationAction } | null>(null)
  const animRef = useRef(anim)
  animRef.current = anim
  const lastReport = useRef(0)
  useEffect(() => {
    onLoaded(url)
  }, [url, onLoaded])
  useEffect(() => {
    onClips(clips.map((c) => ({ name: c.name, duration: c.duration })))
  }, [clips, onClips])
  useEffect(() => {
    onFaces(availableFaces(names))
  }, [names, onFaces])
  useEffect(() => {
    applyLook(obj, finish ?? 'original', state.tint)
  }, [obj, finish, state.tint])
  useEffect(() => {
    const vis = faceVisibility(names, state.face)
    if (vis) obj.traverse((o) => { if (vis.has(o.name)) o.visible = vis.get(o.name)! })
  }, [obj, names, state.face])
  useEffect(() => () => void mixer.stopAllAction(), [mixer])

  const clipNames = useMemo(() => clips.map((c) => c.name), [clips])
  const poseRef = useRef(resolvePose(state.pose, clipNames))
  poseRef.current = resolvePose(state.pose, clipNames)
  useFrame((_, dt) => {
    const pose = animRef.current.clip ? null : poseRef.current
    // 고정 자세는 클립 한 프레임을 얼린 것. 재생 중인 클립이 있으면 그쪽이 먼저
    const a: AnimState = pose ? { clip: pose.clip, time: pose.time, playing: false } : animRef.current
    const cur = actionRef.current
    if (!a.clip) {
      if (cur) {
        mixer.stopAllAction()
        actionRef.current = null
      }
      return
    }
    if (!cur || cur.name !== a.clip) {
      const clip = clips.find((c) => c.name === a.clip)
      if (!clip) return
      mixer.stopAllAction()
      const action = mixer.clipAction(clip)
      action.play()
      action.time = a.time
      actionRef.current = { name: a.clip, action }
    }
    const { action } = actionRef.current!
    if (a.playing) {
      mixer.update(dt)
      const now = performance.now()
      if (now - lastReport.current > 60) {
        lastReport.current = now
        onAnimTime(action.time)
      }
    } else {
      action.time = a.time
      mixer.update(0)
    }
    if (pose) {
      // 믹서는 시각이 그대로면 뼈를 다시 쓰지 않는다. 내가 쓴 값이 그대로 남아 있으면 저장해 둔 기준에서 다시 계산한다
      for (const [name, deg3] of Object.entries(pose.bones ?? {})) {
        const bone = obj.getObjectByName(name)
        if (!bone || !deg3) continue
        const mine = bone.userData.poseQ as { base: Quaternion; out: Quaternion } | undefined
        const base = mine && bone.quaternion.equals(mine.out) ? mine.base : bone.quaternion.clone()
        const out = base.clone().multiply(new Quaternion().setFromEuler(new Euler(deg(deg3[0]), deg(deg3[1]), deg(deg3[2]))))
        bone.quaternion.copy(out)
        bone.userData.poseQ = { base, out }
      }
      const hips = obj.getObjectByName('Hips')
      if (hips) {
        const mine = hips.userData.poseY as { base: number; out: number } | undefined
        const base = mine && hips.position.y === mine.out ? mine.base : hips.position.y
        hips.position.y = base + (pose.lift ?? 0)
        hips.userData.poseY = { base, out: hips.position.y }
      }
    }
  })

  const r = state.rotation
  return (
    <group name={MODEL_NAME} position={[state.pan.x, state.pan.y, 0]}>
      <group rotation={[deg(r.x), deg(r.y), deg(r.z)]} rotation-order="YXZ">
        <primitive object={obj} />
      </group>
    </group>
  )
}

/** 바닥 그림자: 카메라를 보는 타원 한 장. 모델 뒤쪽에 두고 원근을 맞춰 바닥에 놓인 것처럼 보이게 한다 */
function GroundShadow({ state }: { state: SceneState }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    grad.addColorStop(0, 'rgba(0,0,0,0.85)')
    grad.addColorStop(0.55, 'rgba(0,0,0,0.35)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 128, 128)
    return new CanvasTexture(c)
  }, [])
  useEffect(() => () => tex.dispose(), [tex])
  const behind = 1.2
  const k = (state.distance + behind) / state.distance
  return (
    <mesh position={[state.pan.x * k, -1.02 * k + state.pan.y * k, -behind]} scale={[1.7 * k, 0.26 * k, 1]} renderOrder={-1} visible={state.shadow > 0.001}>
      <planeGeometry />
      <meshBasicMaterial map={tex} transparent opacity={clamp(state.shadow, 0, 1)} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

function Lights({ id }: { id: LightId }) {
  const cfg = WEB_LIGHTS[id]
  return (
    <>
      <ambientLight intensity={cfg.amb} />
      <directionalLight position={[-3, 4, 5]} intensity={cfg.key} />
      <directionalLight position={[4, 1.5, 3]} intensity={cfg.fill} />
      <directionalLight position={[2, 3, -5]} intensity={cfg.rim} />
      <Environment resolution={64} environmentIntensity={cfg.env}>
        <Lightformer form="rect" intensity={2} position={[0, 3, 4]} scale={[6, 3, 1]} />
        <Lightformer form="rect" intensity={1} position={[-4, 1, -2]} scale={[3, 5, 1]} />
        <Lightformer form="rect" intensity={1} position={[4, 1, -2]} scale={[3, 5, 1]} />
      </Environment>
    </>
  )
}

const SHAPE_MAT = new StdMat({ color: '#cfcfd4', roughness: 0.85, metalness: 0 })
const WIRE_MAT = new MeshBasicMaterial({ color: '#7488ff', wireframe: true })
const SPIN_SEC = 3.5

/** 확인용 재질을 모델에서 걷어 낸다(원래 재질로) */
function restoreInspect(root: Object3D | undefined) {
  root?.traverse((o) => {
    const mesh = o as Mesh
    const u = mesh.userData
    if (mesh.isMesh && u.inspMat && mesh.material === u.inspMat) mesh.material = u.inspOrig as Material | Material[]
    if (mesh.isMesh) delete u.inspMat
  })
}

/** 형태 확인: 재질을 균일한 클레이 회색이나 와이어로 바꾸고 한 바퀴 돌린다. 재질이 다시 깔려도 매 프레임 맞춘다 */
function InspectFx({ box }: { box: InspectBox }) {
  const { scene } = useThree()
  const spin = useRef({ seen: 0, t: SPIN_SEC })
  useFrame((_, dt) => {
    const root = scene.getObjectByName(MODEL_NAME)
    if (!root) return
    const { cfg, suspend } = box.current
    const want = !suspend && cfg.wire ? WIRE_MAT : !suspend && cfg.shape ? SHAPE_MAT : null
    if (!want) restoreInspect(root)
    else
      root.traverse((o) => {
        const mesh = o as Mesh
        if (!mesh.isMesh) return
        if (mesh.material !== mesh.userData.inspMat) mesh.userData.inspOrig = mesh.material
        mesh.userData.inspMat = want
        mesh.material = want
      })
    const sp = spin.current
    if (cfg.spinKey !== sp.seen) {
      sp.seen = cfg.spinKey
      sp.t = 0
    }
    if (sp.t < SPIN_SEC) {
      sp.t += dt
      root.rotation.y = sp.t >= SPIN_SEC ? 0 : (sp.t / SPIN_SEC) * Math.PI * 2
    }
  })
  return null
}

/** 화면 크기와 상관없이 size x size 정사각형으로 한 번 그려 PNG 로 만든다. 배경이 투명이면 알파가 그대로 남는다 */
function Exporter({ handle, state, box }: { handle: MutableRefObject<ViewportHandle | null>; state: SceneState; box: InspectBox }) {
  const { gl, scene, camera } = useThree()
  const stateRef = useRef(state)
  stateRef.current = state
  useLayoutEffect(() => {
    // 확인용 재질은 내보내는 동안만 치운다
    const quiet = async <T,>(f: () => Promise<T>): Promise<T> => {
      box.current.suspend = true
      restoreInspect(scene.getObjectByName(MODEL_NAME))
      try {
        return await f()
      } finally {
        box.current.suspend = false
      }
    }
    const raw: ViewportHandle = {
      async exportPng(size) {
        const cam = camera as Cam
        const prev = { size: gl.getSize(new Vector2()), pr: gl.getPixelRatio(), aspect: cam.aspect, color: gl.getClearColor(new Color()), alpha: gl.getClearAlpha() }
        const bg = stateRef.current.background
        gl.setPixelRatio(1)
        gl.setSize(size, size, false)
        cam.aspect = 1
        cam.updateProjectionMatrix()
        if (bg.mode === 'solid') gl.setClearColor(new Color(bg.color), 1)
        else gl.setClearColor(0x000000, 0)
        gl.render(scene, cam)
        const blob = new Promise<Blob>((ok, fail) => gl.domElement.toBlob((b) => (b ? ok(b) : fail(new Error(t('vp.pngFail')))), 'image/png'))
        gl.setPixelRatio(prev.pr)
        gl.setSize(prev.size.x, prev.size.y, false)
        cam.aspect = prev.aspect
        cam.updateProjectionMatrix()
        gl.setClearColor(prev.color, prev.alpha)
        return blob
      },
      async exportGlb() {
        const root = scene.getObjectByName(MODEL_NAME)
        if (!root) throw new Error(t('vp.pngFail'))
        // 되돌릴 원본 재질 참조는 JSON 으로 못 쓰니 내보내는 동안만 치운다
        const stash: [Object3D, unknown][] = []
        root.traverse((o) => {
          if ('origMaterial' in o.userData) {
            stash.push([o, o.userData.origMaterial])
            delete o.userData.origMaterial
          }
        })
        try {
          return (await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true, maxTextureSize: 4096 })) as ArrayBuffer
        } finally {
          for (const [o, m] of stash) o.userData.origMaterial = m
        }
      },
    }
    handle.current = { exportPng: (n) => quiet(() => raw.exportPng(n)), exportGlb: () => quiet(() => raw.exportGlb()) }
    return () => {
      handle.current = null
    }
  }, [gl, scene, camera, handle, box])
  return null
}

/** 3D 파일을 읽지 못하면 화면이 죽지 않고 알린다 */
class LoadGuard extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onError()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

interface Props {
  state: SceneState
  url: string | undefined
  handleRef: MutableRefObject<ViewportHandle | null>
  loadedRef: MutableRefObject<string>
  onChange: (patch: Partial<SceneState>) => void
  /** 캐릭터일 때만 값이 있다. 아이콘은 null */
  finish?: CharFinish | null
  /** 썸네일 촬영용: 틀·안내 없이 모델만 그리고 끌기도 끈다 */
  bare?: boolean
  anim: AnimState
  onClips: (clips: ClipInfo[]) => void
  onFaces: (faces: FaceId[]) => void
  onAnimTime: (t: number) => void
  onLoadError: () => void
  /** 형태 확인(재질 끄기, 와이어, 한 바퀴). 없으면 평소대로 */
  inspect?: Inspect
  /** 파일을 놓을 수 있는 빈 화면 안내 등 프레임 위에 얹을 것 */
  overlay?: ReactNode
}

export function Viewport3d({ state, url, handleRef, loadedRef, onChange, anim, onClips, onFaces, onAnimTime, onLoadError, overlay, inspect = NO_INSPECT, finish = null, bare = false }: Props) {
  const box: InspectBox = useRef({ cfg: inspect, suspend: false })
  box.current.cfg = inspect
  const stage = useRef<HTMLDivElement>(null)
  const stateRef = useRef(state)
  stateRef.current = state
  const onLoaded = useMemo(() => (u: string) => void (loadedRef.current = u), [loadedRef])

  // 끌어 회전, 휠 확대, 우클릭 또는 스페이스로 이동. 휠은 passive 가 아니어야 해서 직접 붙인다
  useEffect(() => {
    const el = stage.current
    if (!el || bare) return
    let drag: { x: number; y: number; pan: boolean } | null = null
    let space = false
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && !['range', 'checkbox'].includes((t as HTMLInputElement).type)))
    const keydown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !typing(e.target) && !(e.target instanceof HTMLButtonElement)) {
        space = true
        el.dataset.pan = '1'
        e.preventDefault()
      }
    }
    const keyup = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        space = false
        delete el.dataset.pan
      }
    }
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('button, [data-nodrag]')) return
      drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || space }
      el.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      if (!drag) return
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      const isPan = drag.pan
      drag = { x: e.clientX, y: e.clientY, pan: isPan }
      const s = stateRef.current
      if (isPan) {
        const frame = el.querySelector<HTMLElement>('.k3-frame')
        onChange({ pan: dragPan(s, dx, dy, frame?.clientHeight ?? el.clientHeight) })
        return
      }
      onChange({ rotation: dragRotation(s.rotation, dx, dy) })
    }
    const up = () => (drag = null)
    const menu = (e: Event) => e.preventDefault()
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const d = stateRef.current.distance * Math.exp(e.deltaY * 0.001)
      onChange({ distance: Math.round(clamp(d, LIMITS.distance.min, LIMITS.distance.max) * 100) / 100 })
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('contextmenu', menu)
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    return () => {
      el.removeEventListener('contextmenu', menu)
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('wheel', wheel)
    }
  }, [onChange, bare])

  return (
    <div className={`k3-vp ${bare ? 'is-bare' : ''}`} ref={stage} data-testid="stage">
      <div className="k3-frame" style={state.background.mode === 'solid' ? { background: state.background.color } : undefined}>
        {!bare && <span className="k3-lb">{t('vp.area')}</span>}
        <Canvas
          gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true, toneMapping: TONE_MAP[TONE.mapping], toneMappingExposure: TONE.exposure }}
          dpr={[1, 2]}
          onCreated={({ gl }) => {
            gl.setClearColor(0x000000, 0)
            gl.toneMapping = TONE_MAP[TONE.mapping]
            gl.toneMappingExposure = TONE.exposure
          }}
        >
          <PerspectiveCamera makeDefault fov={state.fov} position={[0, 0, state.distance]} near={0.1} far={100} />
          <Lights id={state.light} />
          {url && <GroundShadow state={state} />}
          <LoadGuard key={url} onError={onLoadError}>
            <Suspense fallback={null}>{url && <Model key={url} url={url} state={state} finish={finish} anim={anim} onLoaded={onLoaded} onClips={onClips} onFaces={onFaces} onAnimTime={onAnimTime} />}</Suspense>
          </LoadGuard>
          <InspectFx box={box} />
          <Exporter handle={handleRef} state={state} box={box} />
        </Canvas>
        {overlay}
      </div>
    </div>
  )
}
