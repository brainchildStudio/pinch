import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { t, useLang } from '../i18n'
import { waitJob, startSticker, type Health, type StickerResult } from '../lib/bridge.ts'
import { parsePreset, type Preset, type PresetError, type PresetResult } from '../lib/emotions.ts'
import { STEPS, adoptedVersion, counts, newPack, newPackId, packOfChar, readPacks, stepStates, usableIds, withTweak, writePacks, type Pack, type Step, type Version } from '../lib/pack.ts'
import { applyResult, batchIds, buildRequest, cropFor, failRunning, markRunning, type BatchKind } from '../lib/packFlow.ts'
import { glbBoneNames, resolveRoles } from '../lib/rig.ts'
import { cleanPrefix } from '../lib/sticker.ts'
import type { Asset } from '../lib/assets.ts'
import { Icon } from './icons'
import { Button, Dot, StatusBar, StatusItem, StatusSep } from './kit'
import { PackChar } from './PackChar'
import { PackRefine } from './PackRefine'
import { PackEmotion } from './PackEmotion'
import { PackSticker } from './PackSticker'
import { PackGet } from './PackGet'
import './pack.css'

export type PackItem = { id: string; name: string; kind: 'character' | 'icon'; files: Asset['files']; thumb: string | null; local?: boolean; runId?: string }
export type Mode = 'bench' | 'pack'

export function ModeSwitch({ mode, onMode }: { mode: Mode; onMode: (m: Mode) => void }) {
  return (
    <div className="k-benchseg" role="group" aria-label={t('pk.mode')}>
      <button type="button" className={mode === 'bench' ? 'is-on' : ''} aria-pressed={mode === 'bench'} onClick={() => onMode('bench')} data-testid="mode-bench">
        <Icon name="layout" />
        {t('pk.modeBench')}
      </button>
      <button type="button" className={mode === 'pack' ? 'is-on' : ''} aria-pressed={mode === 'pack'} onClick={() => onMode('pack')} data-testid="mode-pack">
        <Icon name="cube" />
        {t('pk.modePack')}
      </button>
    </div>
  )
}

export type NewPack = { key: string; name: string; thumb: string | null; version: Omit<Version, 'n' | 'note' | 'at'>; runId?: string }

/** 화면 다섯 개가 같이 쓰는 값과 동작 */
export type PackCtx = {
  step: Step
  go: (s: Step) => void
  packs: Pack[]
  pack: Pack | null
  open: (id: string) => void
  update: (fn: (p: Pack) => Pack) => void
  create: (n: NewPack) => void
  items: PackItem[]
  health: Health | null | undefined
  importFile: (f: File) => PackItem
  versionUrl: (v: Version) => string | undefined
  preset: Preset | null
  presetFile: string | null
  presetError: PresetError['code'] | null
  loadPreset: (file: string, text: string) => PresetResult
  order: string[]
  sel: PackItem | null
  setSel: (i: PackItem | null) => void
  charName: string
  setCharName: (s: string) => void
  draw: (what: BatchKind | string[]) => Promise<void>
  stage: string | null
  drawError: string | null
  begin: () => void
  toBench: () => void
  share: () => void
}

const PRESET_KEY = 'pinch:preset'
const readPresetSrc = (): { file: string; text: string } | null => {
  try {
    const v = JSON.parse(localStorage.getItem(PRESET_KEY) ?? 'null') as { file?: unknown; text?: unknown } | null
    return v && typeof v.file === 'string' && typeof v.text === 'string' ? { file: v.file, text: v.text } : null
  } catch {
    return null
  }
}

/** 브리지 오류 코드를 화면 문구로 */
export function errText(msg: string): string {
  if (msg === 'busy') return t('pk.errBusy')
  if (msg.startsWith('notool:')) return t('pk.errTool', { n: msg.slice(7) })
  if (msg === 'bad:glb' || msg === 'nofile') return t('pk.errModel')
  return msg.length > 160 ? `${msg.slice(0, 160)}...` : msg
}

export function PackMode({ items, health, onMode, share, importFile }: { items: PackItem[]; health: Health | null | undefined; onMode: (m: Mode) => void; share: () => void; importFile: (f: File) => PackItem }) {
  useLang()
  const [packs, setPacks] = useState<Pack[]>(() => readPacks())
  const [curId, setCurId] = useState<string | null>(null)
  const [step, setStep] = useState<Step>(1)
  const [sel, setSel] = useState<PackItem | null>(null)
  const [charName, setCharName] = useState('')
  const [src, setSrc] = useState(readPresetSrc)
  const [stage, setStage] = useState<string | null>(null)
  const [drawError, setDrawError] = useState<string | null>(null)
  const busy = useRef(false)
  const packsRef = useRef(packs)
  packsRef.current = packs
  useEffect(() => writePacks(packs), [packs])

  const parsed = useMemo(() => (src ? parsePreset(src.text) : null), [src])
  const preset = parsed?.ok ? parsed.preset : null
  const presetError = parsed && !parsed.ok ? parsed.error.code : null
  const order = useMemo(() => (preset ? preset.emotions.map((e) => e.id) : []), [preset])
  const pack = packs.find((p) => p.id === curId) ?? null

  const update = (fn: (p: Pack) => Pack, id = curId) => id && setPacks((all) => all.map((p) => (p.id === id ? fn(p) : p)))
  const versionUrl = (v: Version) => v.url ?? items.find((i) => i.id === v.key)?.files.clay
  const loadGlb = async (v: Version) => {
    const u = versionUrl(v)
    if (!u) throw new Error('nofile')
    const r = await fetch(u)
    if (!r.ok) throw new Error('nofile')
    return r.arrayBuffer()
  }
  const loadPreset = (file: string, text: string): PresetResult => {
    const r = parsePreset(text)
    if (r.ok) {
      setSrc({ file, text })
      try {
        localStorage.setItem(PRESET_KEY, JSON.stringify({ file, text }))
      } catch {
        /* 저장소 막힘: 이번 방문만 */
      }
    }
    return r
  }

  const create = (n: NewPack) => {
    const ex = packOfChar(packsRef.current, n.key)
    if (ex) {
      setCurId(ex.id)
      return setStep(2)
    }
    const p = newPack({ id: newPackId(), name: t('pk.packName', { name: n.name }), prefix: cleanPrefix(n.name), char: { key: n.key, name: n.name, thumb: n.thumb }, version: { ...n.version, note: '', at: Date.now() }, runId: n.runId, at: Date.now() })
    setPacks((all) => [...all, p])
    setCurId(p.id)
    setStep(2)
  }

  const draw = async (what: BatchKind | string[]) => {
    const pid = curId
    const p0 = packsRef.current.find((x) => x.id === pid)
    if (!pid || !p0 || !preset || busy.current) return
    const ids = Array.isArray(what) ? what.filter((id) => p0.chosen.includes(id)) : batchIds(p0, preset.emotions, what)
    if (!ids.length) return
    busy.current = true
    setDrawError(null)
    setStage('start')
    const v = adoptedVersion(p0)
    const crop = cropFor(p0)
    try {
      const buf = await loadGlb(v)
      const roles = resolveRoles(glbBoneNames(buf), preset.roles)
      update((p) => markRunning(p, ids), pid)
      const req = buildRequest({ pack: p0, emotions: preset.emotions.map((e) => withTweak(p0, e)), ids, preset, roles, version: v.n, crop })
      const job = await waitJob(await startSticker(req, buf), (s) => setStage(s))
      if (job.status === 'error') throw new Error(job.error ?? 'error')
      const res = job.result as StickerResult
      update((p) => failRunning(applyResult(p, res.cells, v.n, res.crop, !!crop), ids, 'noresult'), pid)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      update((p) => failRunning(p, ids, msg), pid)
      setDrawError(msg)
    } finally {
      busy.current = false
      setStage(null)
    }
  }

  const begin = () => {
    if (sel) return create({ key: sel.id, name: charName.trim() || sel.name, thumb: sel.thumb, version: sel.local ? { key: sel.id } : { url: sel.files.clay }, runId: sel.runId })
    if (pack) setStep(2)
  }
  const ctx: PackCtx = {
    step,
    go: setStep,
    packs,
    pack,
    open: (id) => {
      setCurId(id)
      setStep(2)
    },
    update: (fn) => update(fn),
    create,
    items,
    health,
    importFile,
    versionUrl,
    preset,
    presetFile: src?.file ?? null,
    presetError,
    loadPreset,
    order,
    sel,
    setSel,
    charName,
    setCharName,
    draw,
    stage,
    drawError,
    begin,
    toBench: () => onMode('bench'),
    share,
  }

  const states = stepStates(pack, step, order)
  const next = step < 5 ? ((step + 1) as Step) : null
  const nextOk = step === 1 ? !!(sel || pack) : !!next && states[step] !== 'lock'
  const c = pack && preset ? counts(pack, order) : null
  const adopted = pack ? adoptedVersion(pack).n : null
  const stepLabels = [t('pk.step1'), t('pk.step2'), t('pk.step3'), t('pk.step4'), t('pk.step5')]
  const nextLabels = ['', t('pk.next2'), t('pk.next3'), t('pk.next4'), t('pk.next5')]
  const statusStep: Record<Step, string> = {
    1: t('pk.st1'),
    2: t('pk.st2', { n: pack?.versions.length ?? 0 }),
    3: t('pk.st3', { c: c?.chosen ?? 0, d: c?.drawn ?? 0 }),
    4: t('pk.st4', { u: c?.usable ?? 0, c: c?.chosen ?? 0 }),
    5: t('pk.st5', { n: pack && preset ? usableIds(pack, order).length : 0 }),
  }

  let body: ReactNode
  if (step === 1) body = <PackChar ctx={ctx} />
  else if (step === 2) body = <PackRefine ctx={ctx} />
  else if (step === 3) body = <PackEmotion ctx={ctx} />
  else if (step === 4) body = <PackSticker ctx={ctx} />
  else body = <PackGet ctx={ctx} />

  return (
    <div className="pinch-app k-wk k-w3 pk-app">
      <header className="k-top">
        <div className="k-brand">
          <img className="k-logo" src="/brand/mark-22.png" srcSet="/brand/mark-44.png 2x, /brand/mark-66.png 3x" width={22} height={22} alt="" />
          Pinch
        </div>
        <ModeSwitch mode="pack" onMode={onMode} />
        <ol className="k-steps pk-steps" aria-label={t('pk.steps')}>
          {STEPS.map((s, i) => (
            <li key={s} className={`is-${states[i]}`}>
              <button type="button" disabled={states[i] === 'lock'} aria-current={states[i] === 'now' ? 'step' : undefined} onClick={() => setStep(s)}>
                <i>{s}</i>
                {stepLabels[i]}
                {s === 5 && pack && preset && c && c.chosen > c.usable && c.drawn > 0 && step === 5 ? <b className="pk-pip" aria-hidden="true" /> : null}
              </button>
            </li>
          ))}
        </ol>
        <div className="k-addr">
          <Dot sev={stage ? 'warn' : 'ok'} />
          <div className="k-path">
            <span className="k-name">{pack ? pack.name : t('pk.newPack')}</span>
            <span>/</span>
            <span>{adopted ? t('pk.adopted', { n: adopted }) : t('pk.notAdopted')}</span>
          </div>
        </div>
        <div className="k-right-tools pk-next">
          {next && (
            <Button variant="primary" disabled={!nextOk} onClick={() => (step === 1 ? begin() : setStep(next))} data-testid="pk-next">
              {nextLabels[step]}
              <Icon name="chevR" size="s" />
            </Button>
          )}
        </div>
      </header>
      {body}
      <StatusBar
        right={
          <>
            <StatusItem dot={health ? 'ok' : undefined}>{t('w3.aiConn', { s: health === undefined ? t('w3.checkingS') : health ? t('w3.on') : t('w3.off') })}</StatusItem>
          </>
        }
      >
        <StatusItem icon="check">{t('hm.saved')}</StatusItem>
        <StatusSep />
        <StatusItem icon="cube">{pack ? pack.name : t('pk.newPack')}</StatusItem>
        <StatusSep />
        <StatusItem>{adopted ? t('pk.adopted', { n: adopted }) : t('pk.notAdopted')}</StatusItem>
        <StatusSep />
        <StatusItem dot={stage ? 'warn' : undefined}>{stage ? t('pk.drawing') : statusStep[step]}</StatusItem>
      </StatusBar>
    </div>
  )
}
