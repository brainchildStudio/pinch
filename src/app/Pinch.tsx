import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { zipSync } from 'fflate'
import { t, useLang } from '../i18n'
import { applyActions, describeAction, type Action } from '../lib/actions.ts'
import { groupOf, loadAssets, runtimeLook, type Asset } from '../lib/assets.ts'
import { deleteCandidate, deleteGenerated, generatedDates, listCandidates, type CandidateBatch } from '../lib/bridge.ts'
import { changedFiles, fetchInboxFile, goneFiles, inboxId, inboxKind, readInbox, type InboxInfo } from '../lib/inbox.ts'
import { cleanName, loadImports, removeImport, saveImport, type ImportRec } from '../lib/imports.ts'
import { autofix, colorEq, openChecks, runChecks, scoreOf, signatureOf } from '../lib/checks.ts'
import { useHistory } from '../lib/useHistory.ts'
import { loadSnaps, removeSnap, saveSnap } from '../lib/snapStore.ts'
import { MAX_SCENES, addVersion, finishOf, lastAi, scenesOf, versionsOf, type LibItem, type Snap, type SnapSource } from '../lib/snaps.ts'
import { applyPreset, makePreset, readPresets, stripLocked, MAX_PRESETS, type PresetStore } from '../lib/presets.ts'
import { groupKeyOf } from '../lib/history.ts'
import { BACKGROUND_SWATCHES, TINT_SWATCHES } from '../lib/palette.ts'
import { availablePoses } from '../lib/poses.ts'
import { DEFAULT_FACE_ID, FACES, type FaceId } from '../lib/face.ts'
import { CHAR_FINISHES, DEFAULT_STATE, EXPORT_SIZES, FINISHES, LIGHTS, LIMITS, PRESETS, exportFileName, hqFileName, matchPreset, readState, wrapDegrees, type CharFinish, type ExportSize, type PresetId, type SceneState } from '../lib/scene.ts'
import './theme.css'
import './kit.css'
import './wk.css'
import './wk3.css'
import './lib.css'
import { Icon } from './icons'
import { Button, Dot, Panel, StatusBar, StatusItem, StatusSep, sevOfScore } from './kit'
import { AiPane, CheckList, Num, Sec, useBridge } from './Wk3Parts'
import type { AiFocus } from './SheetFlow'
import { FreshImg } from './FreshImg'
import { actionTargets, type Target } from '../lib/aiplan.ts'
import { HqRender } from './HqRender'
import { ModeSwitch, PackMode, type Mode } from './PackMode'
import { LibraryPane, SetLock, VersionsPane } from './Library'
import { ViewGizmo } from './ViewGizmo'
import { Viewport3d, NO_INSPECT, type Inspect, type AnimState, type ClipInfo, type ViewportHandle } from './Viewport3d'

const steps = () => [t('w3.step1'), t('w3.step2'), t('w3.step3')]
const rafs = (n: number) => new Promise<void>((ok) => (function tick(i: number) { i <= 0 ? ok() : requestAnimationFrame(() => tick(i - 1)) })(n))
const NO_ANIM: AnimState = { clip: null, time: 0, playing: false }
const STORE = 'pinch:doc'
const PRESETS_KEY = 'pinch:presets'
const NAMES_KEY = 'pinch:lib-names'
const readJson = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

/** 목록에 보이는 3D 파일 하나. 기본 자산, AI 로 만든 아이콘, 이 방문에서 가져온 파일 */
interface Item {
  id: string
  name: string
  kind: 'character' | 'icon'
  /** 결별 파일. 가져온 파일은 clay 하나 */
  files: Asset['files']
  thumb: string | null
  generated?: boolean
  /** 세트 아이콘의 세트 이름 */
  set?: string
  /** 가져온 파일(이 기기 IndexedDB 에 남는다) */
  local?: boolean
  /** Blender 폴더에서 온 파일의 원본 이름 */
  inbox?: string
}

/** 가져온 파일 하나: 목록 항목 + 화면에서 쓰는 주소와 저장할 원본 */
type Local = Item & { url: string; blob: Blob; added: number }
const toRec = (l: Local): ImportRec => ({ id: l.id, name: l.name, kind: l.kind, blob: l.blob, thumb: l.thumb, inbox: l.inbox, added: l.added })
const fromRec = (r: ImportRec): Local => {
  const url = URL.createObjectURL(r.blob)
  return { id: r.id, name: r.name, kind: r.kind, files: { clay: url }, thumb: r.thumb, local: true, inbox: r.inbox, url, blob: r.blob, added: r.added }
}
const SEEN = 'pinch:inbox-seen'
const readSeen = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(SEEN) ?? '{}') as Record<string, number>
  } catch {
    return {}
  }
}
const toDataUrl = (b: Blob) =>
  new Promise<string>((ok, fail) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result))
    r.onerror = () => fail(r.error)
    r.readAsDataURL(b)
  })

const luma = (hex: string) => {
  const n = parseInt(hex.slice(1, 7), 16)
  return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)
}
/** 배경에 쓸 수 있는 색: 밝은 것부터 */
const PALETTE = BACKGROUND_SWATCHES.map((s) => s.color).sort((a, b) => luma(b) - luma(a))

type Doc = { state: SceneState; size: ExportSize; angles: PresetId[]; firedSig: string | null }

/** 공유 링크(#s=...)가 있으면 그것, 없으면 이 기기에 저장한 장면, 없으면 기본값 */
function loadDoc(): Doc {
  let stored: Partial<Doc> = {}
  try {
    stored = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<Doc>
  } catch {
    /* 저장소 막힘 또는 깨진 값: 기본값 */
  }
  let shared: Partial<SceneState> = {}
  try {
    const m = /#s=(.+)$/.exec(location.hash)
    if (m) shared = JSON.parse(decodeURIComponent(atob(m[1]))) as Partial<SceneState>
  } catch {
    /* 깨진 링크는 무시 */
  }
  const size = (EXPORT_SIZES as readonly number[]).includes(stored.size as number) ? (stored.size as ExportSize) : 1024
  const angles = Array.isArray(stored.angles) && stored.angles.length ? stored.angles : (['front'] as PresetId[])
  return { state: { ...readState(stored.state), ...shared }, size, angles, firedSig: stored.firedSig ?? null }
}

const GROUP_KEYS = { base: 'aset.base', ai: 'aset.ai', import: 'aset.import', ui: 'aset.ui', money: 'aset.money', game: 'aset.game', bom: 'aset.bom' } as const
const groupLabel = (g: string) => (g in GROUP_KEYS ? t(GROUP_KEYS[g as keyof typeof GROUP_KEYS]) : g)
const toItem = (a: Asset): Item => ({ id: a.id, name: a.name, kind: a.kind, files: a.files, thumb: a.thumb, generated: a.generated, set: a.set })
/** 지금 결에 맞는 파일 주소. 아이콘은 결별 파일, 나머지는 clay 하나 */
const urlOf = (it: Item | undefined, s: SceneState) => (it ? (it.files[s.finish] ?? it.files.clay) : undefined)

/** 썸네일 촬영용(?thumb=<id>[&finish=gloss|glass][&size=360]): 장식 없이 모델만 투명 배경에 그린다. scripts/make-thumbs.ts 가 쓴다 */
function ThumbShot({ id }: { id: string }) {
  const q = new URLSearchParams(location.search)
  const qf = q.get('finish')
  const want: CharFinish | null = qf === 'clay' || qf === 'gloss' || qf === 'glass' ? qf : null
  const size = Math.min(1024, Math.max(64, Number(q.get('size')) || 256))
  const [assets, setAssets] = useState<Asset[]>([])
  const handleRef = useRef<ViewportHandle | null>(null)
  const loadedRef = useRef('')
  useEffect(() => {
    void loadAssets().then(setAssets)
  }, [])
  const a = assets.find((x) => x.id === id)
  const state: SceneState = { ...DEFAULT_STATE, assetId: id, rotation: { x: 6, y: 30, z: 0 }, distance: 5.2, shadow: 0 }
  return (
    <div className="k-w3" style={{ width: size, height: size, position: 'fixed', top: 0, left: 0 }} data-thumb-ready={a ? '1' : '0'}>
      <Viewport3d bare state={state} url={a ? (a.files.clay ?? undefined) : undefined} finish={want ?? (a && runtimeLook(a) ? 'original' : null)} handleRef={handleRef} loadedRef={loadedRef} onChange={() => undefined} anim={NO_ANIM} onClips={() => undefined} onFaces={() => undefined} onAnimTime={() => undefined} onLoadError={() => undefined} />
    </div>
  )
}

export function Pinch() {
  const thumbId = new URLSearchParams(location.search).get('thumb')
  return thumbId ? <ThumbShot id={thumbId} /> : <Workbench />
}

function Workbench() {
  useLang()
  const { doc: histDoc, reset, commit, undo, redo, canUndo, canRedo } = useHistory<SceneState>()
  const [size, setSize] = useState<ExportSize>(1024)
  const [angles, setAngles] = useState<PresetId[]>(['front'])
  const [firedSig, setFiredSig] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [assets, setAssets] = useState<Asset[]>([])
  const [loaded, setLoaded] = useState(false)
  const [locals, setLocals] = useState<Local[]>([])
  const [mode, setMode] = useState<Mode>('bench')
  const [kind, setKind] = useState<'character' | 'icon'>('character')
  const [query, setQuery] = useState('')
  const [lib, setLib] = useState(false)
  const [snaps, setSnaps] = useState<Snap[]>([])
  const [batches, setBatches] = useState<CandidateBatch[]>([])
  const [dates, setDates] = useState<Record<string, number>>({})
  const [names, setNames] = useState<Record<string, string>>(() => (readJson(NAMES_KEY) as Record<string, string> | null) ?? {})
  const [pre, setPre] = useState<PresetStore>(() => readPresets(readJson(PRESETS_KEY)))
  const lockPreset = pre.locked ? pre.list.find((p) => p.id === pre.active) : undefined
  const [checked, setChecked] = useState<string[]>([])
  const [delAsk, setDelAsk] = useState<string | null>(null)
  const [clips, setClips] = useState<ClipInfo[]>([])
  const [faces, setFaces] = useState<FaceId[]>([])
  const [anim, setAnim] = useState<AnimState>(NO_ANIM)
  const [override, setOverride] = useState<{ assetId: string; rotation: SceneState['rotation'] } | null>(null)
  const [tween, setTween] = useState<SceneState['rotation'] | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [tab, setTab] = useState<'props' | 'check' | 'ai' | 'ver'>('props')
  const [inspect, setInspect] = useState<Inspect>(NO_INSPECT)
  const [aiFlash, setFlash] = useState<Target[]>([])
  const flashTimer = useRef<number | undefined>(undefined)
  /** AI 가 건드린 구역을 잠깐 빛낸다 */
  const lightUp = (targets: Target[]) => {
    window.clearTimeout(flashTimer.current)
    setFlash(targets)
    flashTimer.current = window.setTimeout(() => setFlash([]), 2400)
  }
  const [toast, setToast] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [tip, setTip] = useState(false)
  const [drop, setDrop] = useState(false)
  const [bridge, recheck] = useBridge()
  const handleRef = useRef<ViewportHandle | null>(null)
  const loadedRef = useRef('')
  const fileRef = useRef<HTMLInputElement>(null)

  const state = histDoc ?? DEFAULT_STATE

  // 저장된 장면 읽기, 자산 목록 읽기
  useEffect(() => {
    const d = loadDoc()
    reset(d.state)
    setSize(d.size)
    setAngles(d.angles)
    setFiredSig(d.firedSig)
    setReady(true)
    void Promise.all([loadAssets(), loadImports()]).then(([a, imps]) => {
      setAssets(a)
      setLocals(imps.sort((x, y) => x.added - y.added).map(fromRec))
      setLoaded(true)
    })
    void loadSnaps().then(setSnaps)
  }, [reset])
  useEffect(
    () => () => {
      for (const l of locals) URL.revokeObjectURL(l.url)
    },
    // 화면을 떠날 때 한 번만 거둔다
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const items: Item[] = useMemo(
    () => [...assets.map(toItem).map((i) => (i.generated && names[`icon:${i.id}`] ? { ...i, name: names[`icon:${i.id}`] } : i)), ...locals.map(({ url: _u, blob: _b, added: _a, ...rest }) => rest)],
    [assets, locals, names],
  )
  const shown = items.filter((i) => i.kind === kind && (i.name.toLowerCase().includes(query.trim().toLowerCase()) || i.id.includes(query.trim().toLowerCase())))
  const count = (k: 'character' | 'icon') => items.filter((i) => i.kind === k).length
  /** 묶음이 둘 이상일 때만 이름표를 보인다(세트 아이콘, 기본, AI, 가져온 파일) */
  const grouped = new Set(shown.map(groupOf)).size > 1
  const asset = items.find((i) => i.id === state.assetId)

  // 되돌리기 묶음 규칙은 useHistory. 연속 값(groupKeyOf)만 묶는다
  const locked = !!lockPreset
  const onChange = useCallback(
    (raw: Partial<SceneState>) => {
      const patch = stripLocked(raw, locked)
      if (Object.keys(patch).length) commit((s) => ({ ...s, ...patch }), groupKeyOf(patch))
    },
    [commit, locked],
  )
  /** 잠금 중이면 프리셋 값을 다시 덮는다. AI 동작, 복원, 안전 고침이 잠금을 깨지 않게 */
  const enforce = (s: SceneState): SceneState => (lockPreset ? applyPreset(s, lockPreset.values) : s)

  // 저장된 자산이 사라졌으면(삭제한 AI 아이콘이나 가져온 파일) 첫 캐릭터로 돌린다
  useEffect(() => {
    if (!ready || !loaded || !state.assetId || items.some((i) => i.id === state.assetId)) return
    onChange({ assetId: DEFAULT_STATE.assetId })
  }, [ready, loaded, items, state.assetId, onChange])

  // 장면을 이 기기에 저장(잠깐 모아서)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (!ready) return
    setSaving(true)
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(STORE, JSON.stringify({ state, size, angles, firedSig } satisfies Doc))
      } catch {
        /* 저장소 막힘: 이번 방문만 */
      }
      setSaving(false)
    }, 400)
    return () => clearTimeout(timer)
  }, [ready, state, size, angles, firedSig])

  // 파일이 바뀌면 애니메이션은 처음으로. 클립 목록은 모델을 불러온 뒤 뷰포트가 알려 준다
  useEffect(() => {
    setClips([])
    setFaces([])
    setAnim(NO_ANIM)
  }, [state.assetId])
  const onAnimTime = useCallback((time: number) => setAnim((a) => (a.playing ? { ...a, time } : a)), [])
  const onClips = useCallback((c: ClipInfo[]) => setClips(c), [])
  const onFaces = useCallback((f: FaceId[]) => setFaces(f), [])
  const [loadFail, setLoadFail] = useState<string | null>(null)
  useEffect(() => {
    setLoadFail(null)
  }, [state.assetId])

  const viewState = override ? { ...state, ...override } : tween ? { ...state, rotation: tween } : state
  const viewItem = items.find((i) => i.id === viewState.assetId)
  const urlFor = (it: Item | undefined) => (it ? (locals.find((l) => l.id === it.id)?.url ?? urlOf(it, state)) : undefined)
  const url = urlFor(viewItem)
  const cur = useRef({ state, url, override: false })
  cur.current = { state, url, override: !!override }
  // AI 시트 흐름에서 만드는 중인 대상. 있으면 아트보드가 그것을 보여 준다
  const [aiFocus, setAiFocus] = useState<AiFocus | null>(null)
  const aiBefore = useRef<string | null>(null)
  const onAiFocus = useCallback((f: AiFocus | null) => {
    if (f && aiBefore.current === null) aiBefore.current = cur.current.state.assetId
    setAiFocus(f)
  }, [])
  /** 캐릭터(가져온 파일, 세트 아이콘 포함)만 재질 결을 런타임으로 바꾼다. 기본 아이콘은 결별 파일 */
  const charFinish = viewItem && runtimeLook(viewItem) ? state.charFinish : null
  const flash = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2600)
  }

  const waitLoaded = async (u: string, tries = 150) => {
    for (let i = 0; i < tries && loadedRef.current !== u; i++) await new Promise((r) => setTimeout(r, 100))
    if (loadedRef.current !== u) throw new Error(t('w3.loadFail'))
  }
  const download = (blob: Blob, name: string) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  }

  const doExport = useCallback(
    async (px: number, name: string) => {
      if (!url) return
      setBusy(true)
      try {
        await waitLoaded(url)
        await rafs(3)
        download(await handleRef.current!.exportPng(px), name)
        recordRef.current('manual', t('ver.l.export'), cur.current.state)
        flash(t('w3.saved', { name, px }))
      } catch (e) {
        flash(e instanceof Error ? e.message : String(e))
      } finally {
        setBusy(false)
      }
    },
    [url],
  )

  // AI 동작은 장면에 적용하고, 내보내기는 그 장면이 그려진 뒤에 돌린다
  const [pending, setPending] = useState<{ sizes: ExportSize[]; name: string } | null>(null)
  const onApply = (actions: Action[]) => {
    lightUp(actionTargets(actions))
    const r = applyActions(state, actions)
    if (actions.some((a) => a.type === 'pose')) setAnim(NO_ANIM)
    const next = enforce(r.state)
    commit(() => next)
    recordRef.current('ai', actions.length ? `${describeAction(actions[0])}${actions.length > 1 ? ` +${actions.length - 1}` : ''}` : 'AI', next, state)
    if (r.exports.length) setPending({ sizes: r.exports, name: exportFileName(next.assetId, next.rotation) })
  }
  useEffect(() => {
    if (!pending || !url) return
    const p = pending
    setPending(null)
    void (async () => {
      for (const s of p.sizes) await doExport(s, p.sizes.length > 1 ? p.name.replace('.png', `-${s}.png`) : p.name)
    })()
  }, [pending, url, doExport])

  // 일괄: 고른 3D 파일 x 고른 각도를 차례로 띄워 찍어 zip 으로 묶는다. 장면 기록에는 남지 않는다
  const targets = items.filter((i) => (checked.length ? checked : [state.assetId]).includes(i.id))
  // 세트 잠금 중에는 프리셋 각도 하나만 쓴다(세트의 모든 아이콘이 같은 각도)
  const rotations = lockPreset ? [{ id: 'front' as PresetId, rotation: lockPreset.values.rotation }] : PRESETS.filter((p) => angles.includes(p.id))
  const total = targets.length * rotations.length
  const runBatch = async (): Promise<boolean> => {
    if (!total) return false
    setBusy(true)
    setProgress({ done: 0, total })
    const files: Record<string, Uint8Array> = {}
    try {
      for (const a of targets) {
        const u = urlFor(a)!
        for (const p of rotations) {
          setOverride({ assetId: a.id, rotation: p.rotation })
          await waitLoaded(u)
          await rafs(4)
          const blob = await handleRef.current!.exportPng(size)
          files[exportFileName(a.id, p.rotation)] = new Uint8Array(await blob.arrayBuffer())
          setProgress({ done: Object.keys(files).length, total })
        }
      }
      const name = `pinch-${t('w3.zipCount', { n: total })}-${size}px.zip`
      download(new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: 'application/zip' }), name)
      flash(t('w3.savedName', { name }))
      recordRef.current('manual', t('ver.l.zip'), cur.current.state)
      return true
    } catch (e) {
      flash(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      setOverride(null)
      setProgress(null)
      setBusy(false)
    }
  }

  // 가져오기: IndexedDB 에 저장하고, 정면 한 장을 찍어 목록 아이콘으로 쓴다
  const iconIds = useMemo(() => assets.filter((a) => a.kind === 'icon').map((a) => a.id.toLowerCase()), [assets])
  const latest = useRef({ locals, assetId: state.assetId, busy, iconIds })
  latest.current = { locals, assetId: state.assetId, busy, iconIds }
  // 예전에 캐릭터 탭으로 들어간 받은함 파일도 이름으로 다시 나눈다
  useEffect(() => {
    if (!iconIds.length) return
    setLocals((l) => (l.some((x) => x.inbox && x.kind !== inboxKind(x.inbox, iconIds)) ? l.map((x) => (x.inbox ? { ...x, kind: inboxKind(x.inbox, iconIds) } : x)) : l))
  }, [iconIds, locals.length])
  const thumbChain = useRef(Promise.resolve())
  const shoot = (id: string, u: string) => {
    thumbChain.current = thumbChain.current.then(async () => {
      if (latest.current.busy) return
      try {
        setOverride({ assetId: id, rotation: PRESETS.find((p) => p.id === 'front')!.rotation })
        await waitLoaded(u)
        await rafs(4)
        const thumb = await toDataUrl(await handleRef.current!.exportPng(160))
        const cur = latest.current.locals.find((l) => l.id === id)
        if (cur) void saveImport(toRec({ ...cur, thumb }))
        setLocals((l) => l.map((x) => (x.id === id ? { ...x, thumb } : x)))
      } catch {
        /* 썸네일을 못 찍어도 파일은 남는다(큐브 아이콘) */
      } finally {
        setOverride(null)
      }
    })
  }
  const addFiles = (files: File[]) => {
    const glbs = files.filter((f) => /\.glb$/i.test(f.name))
    if (!glbs.length) return flash(t('w3.glbOnly'))
    const added = glbs.map((f, i) => fromRec({ id: `imp-${Date.now().toString(36)}-${i}`, name: f.name.replace(/\.glb$/i, ''), kind, blob: f, thumb: null, added: Date.now() + i }))
    setLocals((l) => [...l, ...added])
    for (const a of added) {
      void saveImport(toRec(a))
      shoot(a.id, a.url)
    }
    onChange({ assetId: added[0].id })
    flash(t('w3.imported', { n: added.length }))
  }
  // Blender 폴더: 같은 이름이면 같은 자산을 갱신한다. 지금 보는 자산이면 각도·카메라는 두고 모델만 다시 불러온다
  const upsertInbox = (name: string, blob: Blob, announce: boolean) => {
    const id = inboxId(name)
    const prev = latest.current.locals.find((l) => l.id === id)
    const kindOf = inboxKind(name, latest.current.iconIds)
    const next = fromRec({ id, name: prev?.name ?? name, kind: kindOf, blob, thumb: prev?.thumb ?? null, inbox: name, added: prev?.added ?? Date.now() })
    setLocals((l) => (l.some((x) => x.id === id) ? l.map((x) => (x.id === id ? next : x)) : [...l, next]))
    void saveImport(toRec(next))
    if (prev) setTimeout(() => URL.revokeObjectURL(prev.url), 5000)
    if (announce && !prev) {
      setKind(kindOf)
      onChange({ assetId: id })
    }
    if (announce) flash(t(prev ? 'p.inboxUpdated' : 'p.inboxNew', { name }))
    if (!prev || latest.current.assetId !== id) shoot(id, next.url)
  }
  const upsertRef = useRef(upsertInbox)
  upsertRef.current = upsertInbox
  const seenRef = useRef<Record<string, number>>(readSeen())
  const [inbox, setInbox] = useState<InboxInfo | null | undefined>(undefined)
  useEffect(() => {
    if (!ready || !loaded) return
    let stop = false
    let first = true
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      const info = await readInbox()
      if (stop) return
      setInbox(info)
      if (info) {
        for (const f of changedFiles(info.files, seenRef.current)) {
          try {
            const blob = await fetchInboxFile(f.name)
            if (stop) return
            seenRef.current[f.name] = f.mtime
            localStorage.setItem(SEEN, JSON.stringify(seenRef.current))
            upsertRef.current(f.name, blob, !first)
          } catch {
            /* 다음 훑기에서 다시 */
          }
        }
        // 폴더에서 뺀 파일은 목록에서도 뺀다(받은함을 그대로 비춘다)
        for (const n of goneFiles(info.files, seenRef.current)) {
          delete seenRef.current[n]
          localStorage.setItem(SEEN, JSON.stringify(seenRef.current))
          const it = latest.current.locals.find((l) => l.inbox === n)
          if (it) void removeRef.current(it)
        }
        first = false
      }
      timer = setTimeout(() => void tick(), 1500)
    }
    void tick()
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [ready, loaded])
  const [renaming, setRenaming] = useState<string | null>(null)
  const rename = (it: Item, next: string) => {
    setRenaming(null)
    const name = cleanName(next, it.name)
    const cur = latest.current.locals.find((l) => l.id === it.id)
    if (!cur || name === cur.name) return
    void saveImport(toRec({ ...cur, name }))
    setLocals((l) => l.map((x) => (x.id === it.id ? { ...x, name } : x)))
  }
  const copyDir = async () => {
    if (!inbox) return
    await navigator.clipboard.writeText(inbox.dir).catch(() => undefined)
    flash(t('p.pathCopied'))
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDrop(false)
    addFiles([...e.dataTransfer.files])
  }
  const removeItem = async (it: Item) => {
    try {
      if (it.generated) await deleteGenerated(it.id)
      if (it.local) await removeImport(it.id)
      setAssets((l) => l.filter((a) => a.id !== it.id))
      setLocals((l) => {
        const gone = l.find((x) => x.id === it.id)
        if (gone) URL.revokeObjectURL(gone.url)
        return l.filter((x) => x.id !== it.id)
      })
      setChecked((c) => c.filter((x) => x !== it.id))
      if (state.assetId === it.id) onChange({ assetId: DEFAULT_STATE.assetId })
    } catch (e) {
      flash(t('p.delFail', { why: e instanceof Error ? e.message : String(e) }))
    }
    setDelAsk(null)
  }
  const removeRef = useRef(removeItem)
  removeRef.current = removeItem

  // 버전과 보관한 장면(IndexedDB). 목록의 정본은 ref, 화면 상태는 그 복사
  const snapsRef = useRef<Snap[]>([])
  const put = (list: Snap[]) => {
    snapsRef.current = list
    setSnaps(list)
  }
  useEffect(() => {
    snapsRef.current = snaps
  }, [snaps])
  const snapChain = useRef(Promise.resolve())
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const sameScene = (a: SceneState, b: SceneState) => JSON.stringify(a) === JSON.stringify(b)
  /** 버전의 썸네일. 그 장면이 화면에 그려진 뒤에 찍고, 그 사이 장면이 바뀌면 포기 */
  const shootSnap = (snap: Snap) => {
    snapChain.current = snapChain.current.then(async () => {
      try {
        for (let i = 0; i < 40 && (cur.current.override || !sameScene(cur.current.state, snap.state)); i++) await sleep(100)
        if (cur.current.override || !cur.current.url || !sameScene(cur.current.state, snap.state)) return
        await waitLoaded(cur.current.url)
        await rafs(3)
        if (!sameScene(cur.current.state, snap.state)) return
        const thumb = await toDataUrl(await handleRef.current!.exportPng(128))
        const next = { ...snap, thumb }
        put(snapsRef.current.map((x) => (x.id === snap.id ? next : x)))
        void saveSnap(next)
      } catch {
        /* 썸네일이 없어도 버전은 남는다 */
      }
    })
  }
  const record = (source: SnapSource, label: string, st: SceneState, before?: SceneState) => {
    const snap: Snap = { id: `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, type: 'version', source, name: label, label, at: Date.now(), state: st, before, thumb: null }
    const r = addVersion(snapsRef.current, snap)
    if (r.list === snapsRef.current) return
    put(r.list)
    void saveSnap(snap)
    for (const d of r.dropped) void removeSnap(d.id)
    shootSnap(snap)
  }
  const recordRef = useRef(record)
  recordRef.current = record
  const restoreState = (st: SceneState, label: string) => {
    if (!items.some((i) => i.id === st.assetId)) return flash(t('lib.sceneGone'))
    commit(() => enforce(st))
    flash(t('ver.restored', { name: label }))
  }
  const aiVer = lastAi(snaps)
  const undoAi = () => {
    if (!aiVer?.before) return
    if (!items.some((i) => i.id === aiVer.before!.assetId)) return flash(t('lib.sceneGone'))
    commit(() => enforce(aiVer.before!))
    flash(t('ver.undoneAi'))
  }
  const saveScene = async () => {
    if (!asset || !url) return
    let thumb: string | null = null
    try {
      await waitLoaded(url)
      await rafs(2)
      thumb = await toDataUrl(await handleRef.current!.exportPng(160))
    } catch {
      /* 썸네일 없이 저장 */
    }
    const at = Date.now()
    const name = `${asset.name} ${new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    const snap: Snap = { id: `s-${at.toString(36)}`, type: 'scene', source: 'scene', name, label: name, at, state, thumb }
    const old = scenesOf(snapsRef.current).slice(MAX_SCENES - 1)
    for (const o of old) void removeSnap(o.id)
    put([...snapsRef.current.filter((x) => !old.includes(x)), snap])
    void saveSnap(snap)
    flash(t('lib.sceneSaved', { name }))
  }

  // 보관함: AI 아이콘, 보관한 후보, 저장한 장면
  useEffect(() => {
    if (!lib) return
    void listCandidates().then(setBatches)
    void generatedDates().then(setDates)
  }, [lib, assets.length])
  useEffect(() => {
    try {
      localStorage.setItem(NAMES_KEY, JSON.stringify(names))
    } catch {
      /* 저장소 막힘 */
    }
  }, [names])
  const libItems: LibItem[] = useMemo(() => {
    const out: LibItem[] = []
    for (const i of items) if (i.generated) out.push({ key: `icon:${i.id}`, kind: 'icon', name: i.name, thumb: i.thumb, finishes: Object.keys(i.files), at: dates[i.id] ?? null })
    for (const b of batches)
      b.candidates.forEach((c, k) => {
        if (b.picked !== k) out.push({ key: `cand:${b.id}:${k}`, kind: 'candidate', name: names[`cand:${b.id}:${k}`] ?? c.name, thumb: c.sheet, finishes: ['clay'], at: b.createdAt })
      })
    for (const sn of scenesOf(snaps)) {
      const a = items.find((i) => i.id === sn.state.assetId)
      out.push({ key: `scene:${sn.id}`, kind: 'scene', name: sn.name, thumb: sn.thumb, finishes: [finishOf(sn.state, !!a && runtimeLook(a))], at: sn.at })
    }
    return out
  }, [items, batches, snaps, dates, names])
  const libActive = state.assetId.startsWith('cand-') ? `cand:${state.assetId.slice(5).replace('-', ':')}` : `icon:${state.assetId}`
  const openLib = (it: LibItem) => {
    if (it.kind === 'icon') return onChange({ assetId: it.key.slice(5) })
    if (it.kind === 'scene') {
      const sn = snapsRef.current.find((x) => `scene:${x.id}` === it.key)
      return sn ? restoreState(sn.state, sn.name) : undefined
    }
    const [, bid, idx] = it.key.split(':')
    const c = batches.find((b) => b.id === bid)?.candidates[Number(idx)]
    if (!c) return
    const a: Asset = { id: `cand-${bid}-${idx}`, name: c.name, kind: 'icon', files: { clay: c.glb }, thumb: c.sheet }
    setAssets((l) => (l.some((x) => x.id === a.id) ? l : [...l, a]))
    onChange({ assetId: a.id })
  }
  const renameLib = (it: LibItem, raw: string) => {
    const name = cleanName(raw, it.name)
    if (name === it.name) return
    if (it.kind !== 'scene') return setNames((m) => ({ ...m, [it.key]: name }))
    const sn = snapsRef.current.find((x) => `scene:${x.id}` === it.key)
    if (!sn) return
    const next = { ...sn, name, label: name }
    put(snapsRef.current.map((x) => (x.id === sn.id ? next : x)))
    void saveSnap(next)
  }
  const deleteLib = async (it: LibItem) => {
    try {
      if (it.kind === 'scene') {
        const id = it.key.slice(6)
        put(snapsRef.current.filter((x) => x.id !== id))
        await removeSnap(id)
      } else if (it.kind === 'icon') {
        const x = items.find((i) => i.id === it.key.slice(5))
        if (x) await removeItem(x)
      } else {
        const [, bid, idx] = it.key.split(':')
        await deleteCandidate(bid, Number(idx))
        setAssets((l) => l.filter((a) => !a.id.startsWith(`cand-${bid}-`)))
        setNames((m) => Object.fromEntries(Object.entries(m).filter(([k]) => !k.startsWith(`cand:${bid}:`))))
        if (state.assetId.startsWith(`cand-${bid}-`)) onChange({ assetId: DEFAULT_STATE.assetId })
        setBatches(await listCandidates())
      }
    } catch (e) {
      flash(t('p.delFail', { why: e instanceof Error ? e.message : String(e) }))
    }
  }

  // 세트 잠금: 프리셋은 이 기기(localStorage)에 여럿 둘 수 있다
  useEffect(() => {
    try {
      localStorage.setItem(PRESETS_KEY, JSON.stringify(pre))
    } catch {
      /* 저장소 막힘 */
    }
  }, [pre])
  const savePreset = (name: string) => {
    if (pre.list.length >= MAX_PRESETS) return
    const p = makePreset(`ps-${Date.now().toString(36)}`, name.trim() || t('set.new', { n: pre.list.length + 1 }), state)
    setPre({ ...pre, list: [...pre.list, p], active: p.id, locked: false })
  }
  const updatePreset = () => setPre({ ...pre, list: pre.list.map((p) => (p.id === pre.active ? makePreset(p.id, p.name, state) : p)) })
  const setLock = (on: boolean) => {
    const p = pre.list.find((x) => x.id === pre.active)
    if (!p) return flash(t('set.pickFirst'))
    if (on) {
      const next = applyPreset(state, p.values)
      commit(() => next)
      record('manual', t('ver.l.lock'), next, state)
    }
    setPre({ ...pre, locked: on })
  }

  const pick = (it: Item, multi: boolean) => {
    // 고른 것이 없을 때 첫 ⌘ 클릭은 지금 보는 자산을 함께 고른 것으로 본다
    if (multi) return setChecked((c) => ((c.length ? c : [state.assetId]).includes(it.id) ? (c.length ? c : [state.assetId]).filter((x) => x !== it.id) : [...(c.length ? c : [state.assetId]), it.id]))
    onChange({ assetId: it.id })
  }
  const share = async () => {
    const link = `${location.origin}${location.pathname}#s=${btoa(encodeURIComponent(JSON.stringify(state)))}`
    await navigator.clipboard.writeText(link).catch(() => undefined)
    flash(t('p.linkCopied'))
  }

  if (!ready) return <div className="pinch-app k-wk" aria-busy="true" />

  // 캐릭터 팩 모드: 같은 보관함과 브리지 연결을 쓰되 화면과 상태는 따로 둔다
  if (mode === 'pack') {
    const importForPack = (f: File): Item => {
      const l = fromRec({ id: `imp-${Date.now().toString(36)}-p`, name: f.name.replace(/\.glb$/i, ''), kind: 'character', blob: f, thumb: null, added: Date.now() })
      setLocals((ls) => [...ls, l])
      void saveImport(toRec(l))
      const { url: _u, blob: _b, added: _a, ...rest } = l
      return rest
    }
    return <PackMode items={items} health={bridge} onMode={setMode} share={share} importFile={importForPack} />
  }

  const checks = runChecks(state, size, PALETTE)
  const open = openChecks(checks)
  const errors = open.filter((c) => c.sev === 'err').length
  const score = scoreOf(checks)
  const sig = signatureOf(state, size, angles, checked)
  const fired = firedSig === sig
  const fireOk = !!asset && errors === 0 && !busy
  const step = fired ? 3 : !asset ? 0 : errors === 0 ? 2 : 1
  const fixPlan = autofix(state, size, PALETTE)
  const angleLabel = PRESETS.find((p) => p.id === matchPreset(state.rotation))?.label ?? `Y ${state.rotation.y}°`
  const sev = !asset ? undefined : errors ? 'err' : open.length ? 'warn' : 'ok'
  const r = state.rotation
  const setRot = (k: 'x' | 'y' | 'z', v: number) => onChange({ rotation: { ...r, [k]: Math.round(wrapDegrees(v)) } })
  const bg = state.background
  const clip = clips.find((c) => c.name === anim.clip)
  const fileName = exportFileName(state.assetId, r)
  // 세트 아이콘도 결을 런타임으로 바꾸니 캐릭터 쪽 결 칸(원본, 클레이, 유광, 유리)을 쓴다. 표정, 자세, 클립 칸은 모델에 있을 때만 보인다
  const isChar = !!asset && runtimeLook(asset)
  const hasFinishes = !!asset?.files.gloss
  const fix = () => {
    commit(() => enforce(fixPlan.state))
    record('manual', t('ver.l.fix'), enforce(fixPlan.state), state)
    setSize(fixPlan.size as ExportSize)
  }
  const fire = async () => {
    if (await runBatch()) setFiredSig(sig)
  }
  const toggleAngle = (a: PresetId) => setAngles((cur) => (cur.includes(a) ? (cur.length > 1 ? cur.filter((x) => x !== a) : cur) : [...cur, a]))

  const checkPanel = <CheckList checks={checks} note />
  const exportBlock = (
    <>
      <div className="k3-seg" role="group" aria-label={t('w3.expSize')}>
        {EXPORT_SIZES.map((s) => (
          <button key={s} type="button" aria-pressed={size === s} className={`${size === s ? 'is-on' : ''} ${s < 1024 ? 'is-bad' : ''} k-m`} onClick={() => setSize(s)}>
            {s}
          </button>
        ))}
      </div>
      <span className="k3-hint k-m">{fileName}</span>
      <Button block icon="download" disabled={!asset || busy} onClick={() => void doExport(size, fileName)} data-testid="export-btn">
        {t('w3.exportPng')}
      </Button>
      <HqRender
        state={state}
        size={size}
        fileName={hqFileName(state.assetId, r)}
        disabled={!asset || busy || !url}
        bridge={bridge}
        onRecheck={recheck}
        handleRef={handleRef}
        prepare={async () => {
          await waitLoaded(url!)
          await rafs(3)
        }}
      />
      <span className="k3-hint">{t('w3.batchHint')}</span>
      {lockPreset ? (
        <span className="k3-hint" data-testid="batch-locked">{t('set.batchLocked')}</span>
      ) : (
        <div className="k3-seg is-multi" role="group" aria-label={t('w3.batchAngles')}>
          {PRESETS.map((p) => (
            <button key={p.id} type="button" aria-pressed={angles.includes(p.id)} className={angles.includes(p.id) ? 'is-on' : ''} onClick={() => toggleAngle(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
      )}
      <span className="k3-hint">{t('w3.batchSum', { f: targets.length, a: rotations.length, n: total, size })}</span>
      {progress && (
        <div className="k3-progress" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done} data-testid="batch-progress">
          <div style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          <span className="k-m">
            {progress.done} / {progress.total}
          </span>
        </div>
      )}
      <Button block icon="layers" disabled={!asset || busy || !total} onClick={() => void runBatch()} data-testid="batch-btn">
        {t('w3.exportZip')}
      </Button>
    </>
  )

  return (
    <div className="pinch-app k-wk k-w3" data-ai-flash={aiFlash.join(' ')}>
      <header className="k-top">
        <div className="k-brand">
          <img className="k-logo" src="/brand/mark-22.png" srcSet="/brand/mark-44.png 2x, /brand/mark-66.png 3x" width={22} height={22} alt="" />
          Pinch
        </div>
        <ModeSwitch mode={mode} onMode={setMode} />
        <ol className="k-steps" aria-label={t('w3.steps')}>
          {steps().map((s, i) => (
            <li key={s} className={`${i < step ? 'is-done' : ''} ${i === Math.min(step, 2) ? 'is-now' : ''}`}>
              <i>{i + 1}</i>
              {s}
            </li>
          ))}
        </ol>
        <div className="k-addr">
          <Dot sev={sev} />
          <div className="k-path">
            <span className="k-name">{asset ? asset.name : t('w3.noPick')}</span>
            {asset && <span>/</span>}
            {asset && <span>{angleLabel}</span>}
          </div>
        </div>
        <div className="k-right-tools">
          <div className="k-badge">
            <span>
              {t('wk.score')} <b className={`k-m is-${sevOfScore(score)}`}>{asset ? score : '-'}</b>
            </span>
            <span>
              {t('wk.issues')} <b className="k-m">{asset ? open.length : 0}</b>
            </span>
            <span>
              <Dot sev="err" />
              <b className="k-m">{asset ? errors : 0}</b>
              <Dot sev="warn" />
              <b className="k-m">{asset ? open.length - errors : 0}</b>
            </span>
          </div>
          <Button small variant="ghost" icon="link" onClick={() => void share()} data-testid="share">
            {t('p.share')}
          </Button>
          <span className="k-firewrap" onMouseEnter={() => setTip(true)} onMouseLeave={() => setTip(false)}>
            <Button variant="fire" className={fired ? 'is-done' : fireOk ? 'is-ready' : ''} icon={fired ? 'check' : fireOk ? 'download' : 'lock'} disabled={!fireOk || fired} onClick={() => void fire()} data-testid="fire">
              {fired ? t('p.exported') : t('p.export')}
            </Button>
            {tip && !fireOk && !fired && <span className="k-tip">{!asset ? t('w3.pickFirst') : busy ? t('w3.exporting') : t('w3.mustFix', { n: errors })}</span>}
          </span>
        </div>
      </header>

      <div className="k-main">
        <aside className="k-left" data-ai-target="asset">
          <Panel title={t('w3.assets')} icon="shapes" className="k3-assets" right={<span className="k-chip"><Icon name="link" size="xs" />{t('p.thisDevice')}</span>}>
            {!lib && (
              <label className="k3-search">
                <Icon name="search" />
                <input type="search" placeholder={t('w3.findAsset')} aria-label={t('w3.findAsset')} value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
            )}
            <div className="k3-kinds k-seg" role="tablist" aria-label={t('w3.assetKind')}>
              {(['character', 'icon'] as const).map((k) => (
                <button key={k} type="button" role="tab" aria-selected={!lib && kind === k} className={!lib && kind === k ? 'is-on' : ''} onClick={() => (setLib(false), setKind(k))}>
                  {k === 'character' ? t('w3.character') : t('w3.icon3d')}
                  <b className="k-m">{count(k)}</b>
                </button>
              ))}
              <button type="button" role="tab" aria-selected={lib} className={lib ? 'is-on' : ''} onClick={() => setLib(true)} data-testid="tab-lib">
                {t('lib.tab')}
                <b className="k-m">{libItems.length}</b>
              </button>
            </div>
            {lib ? (
              <LibraryPane items={libItems} activeKey={libActive} offline={bridge === null} onOpen={openLib} onRename={renameLib} onDelete={(i) => void deleteLib(i)} onSave={() => void saveScene()} canSave={!!asset && !!url} />
            ) : shown.length === 0 ? (
              <div className="k3-aempty">
                <b>{items.some((i) => i.kind === kind) ? t('w3.noMatch') : kind === 'character' ? t('w3.noChar') : t('w3.noIcon')}</b>
                <p>{t('p.emptyHint')}</p>
              </div>
            ) : (
              <ul className="k3-alist" aria-label={t('w3.fileList')} data-testid="asset-list">
                {shown.map((it, idx) => (
                  <Fragment key={it.id}>
                  {grouped && groupOf(it) !== (idx ? groupOf(shown[idx - 1]) : '') && (
                    <li className="k3-agroup" data-group={groupOf(it)}>
                      <span>{groupLabel(groupOf(it))}</span>
                      <b className="k-m">{shown.filter((x) => groupOf(x) === groupOf(it)).length}</b>
                    </li>
                  )}
                  <li className={`k3-as ${state.assetId === it.id ? 'is-on' : ''}`}>
                    {renaming === it.id ? (
                      <input className="k3-ren k-input" defaultValue={it.name} aria-label={t('p.rename')} data-rename={it.id} autoFocus onFocus={(e) => e.currentTarget.select()} onBlur={(e) => rename(it, e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = it.name; setRenaming(null) } }} />
                    ) : (
                    <button type="button" className="k3-pick" aria-pressed={state.assetId === it.id} data-asset={it.id} onClick={(e) => pick(it, e.metaKey || e.ctrlKey || e.shiftKey)}>
                      <span className="k3-tl">{it.thumb ? <img src={it.thumb} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <Icon name="cube" />}</span>
                      <span className="k3-an" onDoubleClick={() => it.local && setRenaming(it.id)}>{it.name}</span>
                      {state.assetId === it.id && <small className="k-m">{angleLabel}</small>}
                    </button>
                    )}
                    <button type="button" role="checkbox" aria-checked={checked.includes(it.id)} aria-label={t('w3.batchPick', { name: it.name })} className={`k3-chk ${checked.includes(it.id) ? 'is-on' : ''}`} onClick={() => pick(it, true)}>
                      {checked.includes(it.id) && <Icon name="check" size="xs" />}
                    </button>
                    {it.local && (
                      <button type="button" className="k3-del" data-rename-ask={it.id} aria-label={t('p.renameFile', { name: it.name })} title={t('p.rename')} onClick={() => setRenaming(it.id)}>
                        <Icon name="edit" size="xs" />
                      </button>
                    )}
                    {(it.generated || it.local) &&
                      (delAsk === it.id ? (
                        <button type="button" className="k3-del is-ask" data-delete={it.id} onClick={() => void removeItem(it)} onBlur={() => setDelAsk(null)} autoFocus>
                          {t('st.remove')}
                        </button>
                      ) : (
                        <button type="button" className="k3-del" data-delete-ask={it.id} aria-label={t('w3.delFile', { name: it.name })} title={t('st.remove')} onClick={() => setDelAsk(it.id)}>
                          <Icon name="close" size="xs" />
                        </button>
                      ))}
                  </li>
                  </Fragment>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title={t('w3.importMore')} icon="plus" className="k-impanel">
            <ul className="k-wk-imp" aria-label={t('w3.importWays')}>
              <li>
                <button type="button" onClick={() => fileRef.current?.click()} data-testid="import-3d">
                  <Icon name="cube" />
                  {t('w3.file3d')}
                  <i>glb</i>
                </button>
              </li>
              <li>
                <div className="k3-bdir" data-testid="blender-dir">
                  <Icon name="folder" />
                  <span className="k3-bdir-t">
                    <b>{t('p.blenderDir')}</b>
                    <small className="k-m" title={inbox?.dir}>{inbox ? inbox.shown : t('p.inboxHint')}</small>
                    {inbox && (inbox.converting.length > 0 || Object.keys(inbox.errors).length > 0) && (
                      <small className={Object.keys(inbox.errors).length ? 'is-err' : ''}>
                        {inbox.converting.length ? t('p.inboxConverting', { name: inbox.converting[0] }) : t('p.inboxFail', { name: Object.keys(inbox.errors)[0] })}
                      </small>
                    )}
                  </span>
                  <span className="k3-bdir-s" data-testid="blender-state">
                    <Dot sev={inbox ? 'ok' : undefined} />
                    {inbox === undefined ? t('w3.checking') : inbox ? t('p.inboxOn') : t('p.inboxOff')}
                  </span>
                  <button type="button" className="k3-bcopy" disabled={!inbox} aria-label={t('p.copyPath')} title={t('p.copyPath')} data-testid="copy-inbox" onClick={() => void copyDir()}>
                    <Icon name="copy" size="s" />
                  </button>
                </div>
              </li>
            </ul>
            <input
              ref={fileRef}
              type="file"
              accept=".glb,model/gltf-binary"
              multiple
              hidden
              data-testid="file-3d"
              onChange={(e) => {
                addFiles([...(e.target.files ?? [])])
                e.target.value = ''
              }}
            />
          </Panel>
        </aside>

        <main data-ai-target="any" className={`k-panel k3-center ${drop ? 'is-drop' : ''}`} aria-label={t('w3.view')} data-drop={t('w3.dropHere')} onDragOver={(e) => (e.preventDefault(), setDrop(true))} onDragLeave={() => setDrop(false)} onDrop={onDrop}>
          <div className="k3-meta">
            {aiFocus ? (
              <>
                <span>
                  <Dot sev="warn" />
                  <b>{aiFocus.name}</b>
                  {aiFocus.status ?? t('s.focusWaiting')}
                </span>
              </>
            ) : asset ? (
              <>
                <span>
                  <Dot sev={sev} />
                  <b>
                    {asset.name} {angleLabel}
                  </b>
                  {t('w3.points', { n: score })}
                </span>
                <span className="k3-mut k-m">
                  {size} × {size}
                </span>
              </>
            ) : (
              <span className="k3-mut">{t('w3.pickHere')}</span>
            )}
          </div>
          <Viewport3d
            state={viewState}
            url={url}
            finish={charFinish}
            handleRef={handleRef}
            loadedRef={loadedRef}
            onChange={onChange}
            anim={override ? NO_ANIM : anim}
            onClips={onClips}
            onFaces={onFaces}
            onAnimTime={onAnimTime}
            onLoadError={() => setLoadFail(state.assetId)}
            inspect={override ? NO_INSPECT : inspect}
            overlay={
              aiFocus ? (
                <div className="k3-empty k3-aifocus" data-testid="ai-focus">
                  {aiFocus.image ? <FreshImg src={aiFocus.image} alt={t('s.focusSheet', { name: aiFocus.name })} /> : <span className="k3-eglyph"><Icon name="cube" /></span>}
                  <b>{aiFocus.name}</b>
                  <p>{aiFocus.status ?? (aiFocus.image ? t('s.focusReady') : t('s.focusPick'))}</p>
                </div>
              ) : loaded && (!asset || loadFail) ? (
                <div className="k3-empty" data-testid="empty-3d">
                  <span className="k3-eglyph">
                    <Icon name="cube" />
                  </span>
                  {loadFail ? (
                    <>
                      <b>{t('w3.readFail')}</b>
                      <p>{t('w3.readFailBody')}</p>
                    </>
                  ) : (
                    <>
                      <b>{t('w3.pickLeft')}</b>
                      <p>{t('w3.pickLeftBody')}</p>
                    </>
                  )}
                  {loadFail && (
                    <Button variant="primary" icon="cube" data-nodrag onClick={() => fileRef.current?.click()}>
                      {t('w3.importFile')}
                    </Button>
                  )}
                </div>
              ) : undefined
            }
          />
          {asset && !loadFail && !override && !aiFocus && <ViewGizmo state={viewState} onChange={onChange} onPreview={setTween} />}
          <div className="k3-vtool" role="toolbar" aria-label={t('w3.tools')}>
            <button type="button" className="t k-m" aria-label={t('w3.zoomIn')} onClick={() => onChange({ distance: Math.max(LIMITS.distance.min, state.distance - 0.5) })}>
              +
            </button>
            <button type="button" className="t k-m" aria-label={t('w3.zoomOut')} onClick={() => onChange({ distance: Math.min(LIMITS.distance.max, state.distance + 0.5) })}>
              -
            </button>
            <i className="k-psep" />
            <button type="button" className="t" aria-label={t('w3.undo')} title={`${t('w3.undo')} (⌘Z)`} disabled={!canUndo} onClick={undo} data-testid="undo">
              <Icon name="undo" />
            </button>
            <button type="button" className="t" aria-label={t('w3.redo')} title={`${t('w3.redo')} (⌘⇧Z)`} disabled={!canRedo} onClick={redo} data-testid="redo">
              <Icon name="redo" />
            </button>
            <button type="button" className="t k-m" title={t('ver.undoAi')} aria-label={t('ver.undoAi')} disabled={!aiVer} onClick={undoAi} data-testid="undo-ai">
              AI
              <Icon name="undo" />
            </button>
            {locked && (
              <span className="t k3-vtool-lock" title={t('set.locked')} data-testid="lock-indicator">
                <Icon name="lock" />
              </span>
            )}
            <i className="k-psep" />
            <button type="button" className={`t ${inspect.shape ? 'is-on' : ''}`} aria-pressed={inspect.shape} title={t('p.insTip')} onClick={() => setInspect((i) => ({ ...i, shape: !i.shape }))} data-testid="ins-shape">
              {t('p.insShape')}
            </button>
            <button type="button" className={`t ${inspect.wire ? 'is-on' : ''}`} aria-pressed={inspect.wire} title={t('p.insTip')} onClick={() => setInspect((i) => ({ ...i, wire: !i.wire }))} data-testid="ins-wire">
              {t('p.insWire')}
            </button>
            <button type="button" className="t" title={t('p.insTip')} onClick={() => setInspect((i) => ({ ...i, spinKey: i.spinKey + 1 }))} data-testid="ins-spin">
              {t('p.insSpin')}
            </button>
            <i className="k-psep" />
            <button type="button" className="t" title={t('w3.panTip')} disabled={state.pan.x === 0 && state.pan.y === 0} onClick={() => onChange({ pan: { x: 0, y: 0 } })} data-testid="fit">
              {t('w3.fit')}
            </button>
            <span className="t k-m" data-testid="angle-read" data-ai-target="angle">
              Y {r.y}° X {r.x}° Z {r.z}°
            </span>
          </div>
          {toast && (
            <div className="k3-toast" role="status">
              {toast}
            </div>
          )}
        </main>

        <Panel
          title={t('w3.refine')}
          icon="sliders"
          className="k-right"
          right={
            <div className="k-seg" role="tablist" aria-label={t('w3.rightPanel')}>
              {(
                [
                  ['props', t('w3.props'), undefined],
                  ['check', t('w3.check'), asset ? open.length : undefined],
                  ['ai', 'AI', undefined],
                  ['ver', t('ver.tab'), undefined],
                ] as const
              ).map(([v, label, n]) => (
                <button key={v} type="button" role="tab" aria-selected={tab === v} className={tab === v ? 'is-on' : ''} onClick={() => setTab(v)} data-testid={`tab-${v}`}>
                  {label}
                  {n !== undefined && <b className="k-m k3-tn">{n}</b>}
                </button>
              ))}
            </div>
          }
        >
          {tab === 'props' && (
            <div className="k-rbody k3-body">
              <SetLock store={pre} onPick={(id) => setPre({ ...pre, active: id, locked: false })} onSave={savePreset} onUpdate={updatePreset} onLock={setLock} onDelete={() => setPre({ ...pre, list: pre.list.filter((p) => p.id !== pre.active), active: null, locked: false })} />
              <fieldset className="k3-lockset" disabled={locked} data-testid="lockset">
              <Sec title={t('w3.angle')} target="angle">
                <div className="k3-row3">
                  <Num label="Y" value={r.y} min={-180} max={180} onChange={(v) => setRot('y', v)} />
                  <Num label="X" value={r.x} min={-180} max={180} onChange={(v) => setRot('x', v)} />
                  <Num label="Z" value={r.z} min={-180} max={180} onChange={(v) => setRot('z', v)} />
                </div>
                <div className="k3-seg" role="group" aria-label={t('w3.anglePreset')}>
                  {PRESETS.map((p) => (
                    <button key={p.id} type="button" aria-pressed={matchPreset(r) === p.id} className={matchPreset(r) === p.id ? 'is-on' : ''} onClick={() => onChange({ rotation: { ...p.rotation } })}>
                      {p.label}
                    </button>
                  ))}
                </div>
              </Sec>
              <Sec title={t('w3.camera')} open={false} target="camera">
                <div className="k3-row2">
                  <Num label={t('w3.distance')} value={state.distance} min={LIMITS.distance.min} max={LIMITS.distance.max} step={0.1} onChange={(v) => onChange({ distance: Math.round(v * 100) / 100 })} />
                  <Num label={t('w3.fov')} value={state.fov} min={LIMITS.fov.min} max={LIMITS.fov.max} unit="°" onChange={(v) => onChange({ fov: v })} />
                </div>
              </Sec>
              <Sec title={t('w3.bg')} target="bg">
                <div className="k3-sw" role="group" aria-label={t('w3.bg')}>
                  {PALETTE.map((c) => {
                    const on = bg.mode === 'solid' && colorEq(bg.color, c)
                    return <button key={c} type="button" style={{ background: c }} aria-label={t('w3.bgColor', { c })} aria-pressed={on} className={on ? 'is-on' : ''} onClick={() => onChange({ background: { mode: 'solid', color: c } })} />
                  })}
                  <button type="button" className={`is-none ${bg.mode === 'transparent' ? 'is-on' : ''}`} aria-label={t('w3.bgNone')} title={t('w3.transparent')} aria-pressed={bg.mode === 'transparent'} onClick={() => onChange({ background: { mode: 'transparent' } })} />
                </div>
                <p className="k3-hint">{t('w3.styleOnly')}</p>
              </Sec>
              <Sec title={t('w3.lightShadow')} target="light">
                <div className="k3-seg" role="group" aria-label={t('w3.light')}>
                  {LIGHTS.map((l) => (
                    <button key={l.id} type="button" aria-pressed={state.light === l.id} className={state.light === l.id ? 'is-on' : ''} onClick={() => onChange({ light: l.id })}>
                      {l.label}
                    </button>
                  ))}
                </div>
                <Num label={t('w3.shadow')} value={state.shadow} min={0} max={1} step={0.05} tone={state.shadow > 0.4 ? 'warn' : undefined} onChange={(v) => onChange({ shadow: Math.round(v * 100) / 100 })} />
              </Sec>
              <Sec title={t('w3.color')}>
                <div className="k3-sw" role="group" aria-label={t('w3.tint')}>
                  <button type="button" className={`is-orig ${state.tint ? '' : 'is-on'}`} aria-label={t('w3.keepColor')} title={t('w3.original')} aria-pressed={!state.tint} onClick={() => onChange({ tint: '' })} data-testid="tint-orig" />
                  {TINT_SWATCHES.map((c) => {
                    const on = !!state.tint && colorEq(state.tint, c)
                    return <button key={c} type="button" style={{ background: c }} aria-label={t('w3.tintColor', { c })} aria-pressed={on} className={on ? 'is-on' : ''} onClick={() => onChange({ tint: c })} />
                  })}
                  <label className={`k3-tintpick ${state.tint && !TINT_SWATCHES.some((c) => colorEq(c, state.tint)) ? 'is-on' : ''}`} title={t('w3.custom')}>
                    <input type="color" aria-label={t('w3.tintCustom')} value={state.tint || '#888888'} onChange={(e) => onChange({ tint: e.target.value.toLowerCase() })} data-testid="tint-pick" />
                  </label>
                </div>
                <p className="k3-hint">{t('w3.tintNote')}</p>
              </Sec>
              {(isChar || hasFinishes) && (
                <Sec title={t('w3.finish')}>
                  <div className="k3-seg" role="group" aria-label={t('w3.finish')}>
                    {(isChar ? CHAR_FINISHES : FINISHES).map((f) => {
                      const on = (isChar ? state.charFinish : state.finish) === f.id
                      return (
                        <button key={f.id} type="button" aria-pressed={on} className={on ? 'is-on' : ''} onClick={() => onChange(isChar ? { charFinish: f.id as SceneState['charFinish'] } : { finish: f.id as SceneState['finish'] })}>
                          {f.label}
                        </button>
                      )
                    })}
                  </div>
                </Sec>
              )}
              </fieldset>
              {isChar && faces.length > 1 && (
                <Sec title={t('w3.face')}>
                  <div className="k3-seg is-wrap" role="group" aria-label={t('w3.face')}>
                    {FACES.filter((f) => faces.includes(f.id)).map((f) => {
                      const on = (faces.includes(state.face as FaceId) ? state.face : DEFAULT_FACE_ID) === f.id
                      return (
                        <button key={f.id} type="button" aria-pressed={on} className={on ? 'is-on' : ''} onClick={() => onChange({ face: f.id })}>
                          {f.label}
                        </button>
                      )
                    })}
                  </div>
                </Sec>
              )}
              {isChar && availablePoses(clips.map((c) => c.name)).length > 0 && (
                <Sec title={t('w3.pose')} target="pose">
                  <div className="k3-seg is-wrap" role="group" aria-label={t('w3.pose')} data-testid="pose-row">
                    {[{ id: '', label: t('w3.rest') }, ...availablePoses(clips.map((c) => c.name))].map((p) => {
                      const on = !anim.clip && state.pose === p.id
                      return (
                        <button key={p.id} type="button" aria-pressed={on} className={on ? 'is-on' : ''} data-pose={p.id} onClick={() => { setAnim(NO_ANIM); onChange({ pose: p.id }) }}>
                          {p.label}
                        </button>
                      )
                    })}
                  </div>
                </Sec>
              )}
              {isChar && clips.length > 0 && (
                <Sec title={t('w3.anim')}>
                  <div className="k3-seg is-wrap" role="group" aria-label={t('w3.clips')}>
                    {[{ name: '', label: t('w3.rest') }, ...clips.map((c) => ({ name: c.name, label: c.name }))].map((c) => (
                      <button key={c.name} type="button" aria-pressed={(anim.clip ?? '') === c.name} className={(anim.clip ?? '') === c.name ? 'is-on' : ''} onClick={() => { setAnim(c.name ? { clip: c.name, time: 0, playing: true } : NO_ANIM); if (state.pose) onChange({ pose: '' }) }}>
                        {c.label}
                      </button>
                    ))}
                  </div>
                  {clip && (
                    <>
                      <div className="k3-playrow">
                        <Button small onClick={() => setAnim((a) => ({ ...a, playing: !a.playing }))} data-testid="anim-play">
                          {anim.playing ? t('w3.pause') : t('w3.play')}
                        </Button>
                        <span className="k-m" data-testid="anim-read">
                          {t('w3.timeRead', { a: anim.time.toFixed(2), b: clip.duration.toFixed(2) })}
                        </span>
                      </div>
                      <input type="range" className="k3-range" min={0} max={clip.duration} step={0.01} value={Math.min(anim.time, clip.duration)} aria-label={t('w3.frameTime')} data-testid="anim-time" onChange={(e) => setAnim((a) => ({ ...a, playing: false, time: Number(e.target.value) }))} />
                      <p className="k3-hint">{t('w3.frameNote')}</p>
                    </>
                  )}
                </Sec>
              )}
              <Sec title={t('w3.check')} right={open.length > 0 && asset ? <span className="k-chip">{open.length}</span> : undefined}>
                {checkPanel}
              </Sec>
              <Sec title={t('w3.expSize')} target="export">{exportBlock}</Sec>
            </div>
          )}
          {tab === 'check' && (
            <div className="k-rbody k3-body">
              <div className="k-sum">
                <span className={`k-score is-${sevOfScore(score)}`}>{asset ? score : '-'}</span>
                <span className="k-of">/ 100</span>
                <dl>
                  <div>
                    <dt className="k-muted">{t('w3.mustFixLabel')}</dt>
                    <dd className="k-m">{asset ? errors : 0}</dd>
                  </div>
                  <div>
                    <dt className="k-muted">{t('w3.lookLabel')}</dt>
                    <dd className="k-m">{asset ? open.length - errors : 0}</dd>
                  </div>
                </dl>
              </div>
              {checkPanel}
              <Sec title={t('w3.expSize')} target="export">{exportBlock}</Sec>
            </div>
          )}
          {tab === 'ai' && (
            <div className="k-rbody k3-body">
              <AiPane
                state={state}
                assets={items.map((i) => ({ id: i.id, name: i.name }))}
                onApply={onApply}
                health={bridge}
                onRecheck={recheck}
                onIconCreated={(a) => {
                  aiBefore.current = null
                  setAssets((l) => [...l, a])
                  setKind('icon')
                  onChange({ assetId: a.id })
                  lightUp(['asset'])
                }}
                onPreviewCandidate={(a) => {
                  setAssets((l) => (l.some((x) => x.id === a.id) ? l : [...l, a]))
                  setKind('icon')
                  onChange({ assetId: a.id })
                }}
                onFocus={onAiFocus}
                onExit={() => {
                  const prev = aiBefore.current
                  aiBefore.current = null
                  if (prev !== null && assets.some((x) => x.id === prev)) onChange({ assetId: prev })
                }}
              />
            </div>
          )}
          {tab === 'ver' && (
            <div className="k-rbody k3-body">
              <VersionsPane versions={versionsOf(snaps)} onRestore={(v, w) => restoreState(w === 'before' && v.before ? v.before : v.state, v.label)} onUndoAi={undoAi} canUndoAi={!!aiVer} />
            </div>
          )}
          {tab !== 'ai' && tab !== 'ver' && (
            <div className="k-rfoot">
              {asset && open.length > 0 ? (
                <>
                  <span>
                    <Dot sev={errors ? 'err' : 'warn'} /> {t('w3.left')} <span className="k-m">{open.length}</span>
                    <span className="k3-mut"> {t('w3.auto', { n: fixPlan.fixed })}</span>
                  </span>
                  <Button variant="primary" disabled={!fixPlan.fixed} onClick={fix} data-testid="autofix">
                    {t('w3.fixSafe')} <span className="k-m">{fixPlan.fixed}</span>
                  </Button>
                </>
              ) : (
                <span>{asset ? t('w3.noneLeft') : t('w3.pickToCheck')}</span>
              )}
            </div>
          )}
        </Panel>
      </div>
      <StatusBar
        right={
          <>
            <StatusItem dot={bridge ? 'ok' : undefined}>{t('w3.aiConn', { s: bridge === undefined ? t('w3.checkingS') : bridge ? t('w3.on') : t('w3.off') })}</StatusItem>
            <StatusSep />
            <StatusItem icon="sliders">{t('p.palette')}</StatusItem>
          </>
        }
      >
        <StatusItem icon={saving ? undefined : 'check'}>{saving ? t('sb.saving') : t('hm.saved')}</StatusItem>
        <StatusSep />
        <StatusItem icon="cube">
          {asset ? asset.name : t('w3.noPick')} {asset && <span className="k-m">{angleLabel}</span>}
        </StatusItem>
        <StatusSep />
        <StatusItem dot={sev}>{asset ? (open.length ? t('w3.statIssues', { n: open.length }) : t('w3.statDone')) : t('w3.statWait')}</StatusItem>
      </StatusBar>
    </div>
  )
}
