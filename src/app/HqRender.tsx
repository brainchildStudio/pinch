import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { t, type Key } from '../i18n'
import { fetchHqPng, startHq, waitJob, type Health, type HqResult } from '../lib/bridge.ts'
import { TONE, type HqQuality } from '../lib/render-config.ts'
import type { SceneState } from '../lib/scene.ts'
import { Button } from './kit'
import type { ViewportHandle } from './Viewport3d'

type Done = { web: string; hq: string; report: HqResult; px: number }

const STAGES: Record<string, Key> = { send: 'hq.stage.send', prepare: 'hq.stage.prepare', render: 'hq.stage.render', post: 'hq.stage.post' }

/** 서버가 준 이유 코드를 문구로 바꾼다 */
function reason(msg: string): string {
  if (msg === 'busy') return t('hq.busy')
  if (msg === 'noblender') return t('hq.noBlender')
  return t('hq.failed', { why: msg.replace(/^bad:/, '').slice(-300) })
}

interface Props {
  state: SceneState
  size: number
  /** 내려받을 파일 이름(<자산>-<각도>-hq.png) */
  fileName: string
  disabled: boolean
  bridge: Health | null | undefined
  onRecheck: () => void
  handleRef: MutableRefObject<ViewportHandle | null>
  /** 모델이 다 불러와지고 그려질 때까지 기다린다 */
  prepare: () => Promise<void>
}

/** 내보내기 구역의 「고퀄 렌더」. 지금 화면 한 장을 브리지의 Blender 로 그리고, 웹 PNG 와 나란히 보여 준다 */
export function HqRender({ state, size, fileName, disabled, bridge, onRecheck, handleRef, prepare }: Props) {
  const [quality, setQuality] = useState<HqQuality>('fast')
  const [run, setRun] = useState<{ stage: string; since: number } | null>(null)
  const [now, setNow] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const urls = useRef<string[]>([])
  useEffect(() => {
    if (!run) return
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [run])
  useEffect(
    () => () => {
      for (const u of urls.current) URL.revokeObjectURL(u)
    },
    [],
  )
  useEffect(() => {
    if (!done) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setDone(null)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [done])

  const go = async () => {
    setError(null)
    setRun({ stage: 'send', since: Date.now() })
    setNow(Date.now())
    try {
      await prepare()
      const h = handleRef.current!
      // 웹 PNG 와 glb 를 같은 순간의 장면에서 뽑는다
      const [web, glb] = await Promise.all([h.exportPng(size), h.exportGlb()])
      const { distance, fov, pan, background, light, shadow } = state
      const id = await startHq({ size, quality, tone: { mapping: TONE.mapping, exposure: TONE.exposure }, scene: { distance, fov, pan, background, light, shadow } }, glb)
      const job = await waitJob(id, (stage) => setRun((r) => (r ? { ...r, stage } : r)))
      if (job.status === 'error') throw new Error(job.error)
      const report = job.result as HqResult
      const hqUrl = URL.createObjectURL(await fetchHqPng(report.png))
      const webUrl = URL.createObjectURL(web)
      urls.current.push(hqUrl, webUrl)
      setDone({ web: webUrl, hq: hqUrl, report, px: size })
    } catch (e) {
      setError(reason(e instanceof Error ? e.message : String(e)))
    } finally {
      setRun(null)
    }
  }

  const off = bridge === null
  const secs = run ? Math.max(0, Math.round((now - run.since) / 1000)) : 0
  return (
    <>
      <span className="k3-hint">{t('hq.hint')}</span>
      <div className="k3-seg" role="group" aria-label={t('hq.quality')}>
        {(['fast', 'final'] as const).map((q) => (
          <button key={q} type="button" aria-pressed={quality === q} className={quality === q ? 'is-on' : ''} disabled={!!run} onClick={() => setQuality(q)} data-testid={`hq-q-${q}`}>
            {t(q === 'fast' ? 'hq.fast' : 'hq.final')}
          </button>
        ))}
      </div>
      {off ? (
        <div className="k3-aioff" data-testid="hq-off">
          <b>{t('w3.offline')}</b>
          <p>{t('hq.offBody')}</p>
          <code>pnpm bridge</code>
          <Button small onClick={onRecheck}>
            {t('w3.recheck')}
          </Button>
        </div>
      ) : (
        <Button block icon="spark" disabled={disabled || !!run || bridge === undefined} onClick={() => void go()} data-testid="hq-btn">
          {run ? t('hq.progress', { stage: t(STAGES[run.stage] ?? 'hq.stage.render'), s: secs }) : t('hq.run')}
        </Button>
      )}
      {error && (
        <span className="k3-hint is-err" role="alert" data-testid="hq-error">
          {error}
        </span>
      )}
      {done && (
        <div className="k-scrim" role="dialog" aria-modal="true" aria-label={t('hq.compare')} onClick={() => setDone(null)} data-testid="hq-modal">
          <div className="k-modal k3-hqm" onClick={(e) => e.stopPropagation()}>
            <h2>{t('hq.compare')}</h2>
            <div className="k3-hqcmp">
              {([['web', t('hq.web'), done.web], ['hq', t('hq.hq'), done.hq]] as const).map(([k, label, src]) => (
                <figure key={k}>
                  <div className="k3-hqimg">
                    <img src={src} alt={t('hq.pngAlt', { what: label })} data-testid={`hq-img-${k}`} />
                  </div>
                  <figcaption>{label}</figcaption>
                </figure>
              ))}
            </div>
            <span className="k3-hint k-m">{t('hq.facts', { s: done.report.totalSec, device: done.report.device, spp: done.report.samples, size: done.px })}</span>
            <div className="k-modal-actions">
              <Button onClick={() => setDone(null)}>{t('hq.close')}</Button>
              <a className="k-btn is-primary" href={done.hq} download={fileName} data-testid="hq-download">
                {t('hq.download')}
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
