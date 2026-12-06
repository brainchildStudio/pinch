import { useEffect, useRef, useState, type ReactNode } from 'react'
import { t } from '../i18n'
import { describeAction, parseActions, type Action } from '../lib/actions.ts'
import type { Asset } from '../lib/assets.ts'
import { health, startIcon, startScene, waitJob, type AgentId, type Health, type IconRound, type IconStyle } from '../lib/bridge.ts'
import type { Check } from '../lib/checks.ts'
import type { SceneState } from '../lib/scene.ts'
import { Icon, type IconName } from './icons'
import { Button, Dot, Seg, Switch } from './kit'

/** 접을 수 있는 구역 */
export function Sec({ title, icon, right, children, open: init = true }: { title: string; icon?: IconName; right?: ReactNode; children: ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(init)
  return (
    <section className="k3-sec">
      <h5>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name={open ? 'chevD' : 'chevR'} size="s" />
          {icon && <Icon name={icon} size="s" />}
          {title}
        </button>
        {right && <span className="k3-secr">{right}</span>}
      </h5>
      {open && <div className="k3-secb">{children}</div>}
    </section>
  )
}

/** 숫자 입력칸. 범위를 넘으면 범위 안으로 맞춘다 */
export function Num({ label, value, min, max, step = 1, unit, onChange, tone }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void; tone?: 'warn' | 'err' }) {
  return (
    <label className={`k3-num ${tone ? `is-${tone}` : ''}`}>
      <span>{label}</span>
      <input
        type="number"
        className="k-m"
        value={Number.isInteger(step) ? value : Math.round(value * 100) / 100}
        min={min}
        max={max}
        step={step}
        aria-label={label}
        onChange={(e) => {
          const v = e.target.valueAsNumber
          if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)))
        }}
      />
      {unit && <i>{unit}</i>}
    </label>
  )
}

/** 점검 목록. 항목마다 점과 값 */
export function CheckList({ checks, note }: { checks: Check<string>[]; note?: boolean }) {
  return (
    <ul className="k3-checks" aria-label={t('w3.checkItems')}>
      {checks.map((c) => (
        <li key={c.id} className="k3-ck">
          <Dot sev={c.sev} />
          <span>{c.label}</span>
          <em className={`k-m ${c.sev === 'ok' ? '' : `is-${c.sev}`}`}>{c.value}</em>
        </li>
      ))}
      {note && <li className="k-note">{t('w3.checkNote')}</li>}
    </ul>
  )
}

type Msg = { id: number; kind: 'me' | 'ai' | 'err'; text: string; list?: string[]; img?: string; rounds?: IconRound[] }

export interface AiPaneProps {
  state: SceneState
  assets: { id: string; name: string }[]
  onApply: (actions: Action[]) => void
  health: Health | null | undefined
  onRecheck: () => void
  /** AI 가 만든 새 아이콘을 목록에 넣는다 */
  onIconCreated: (asset: Asset) => void
}

/** AI 탭. 같은 컴퓨터의 연결 프로그램이 켜져 있을 때만 쓴다. 꺼져 있으면 있는 그대로 알린다 */
export function AiPane({ state, assets, onApply, health: h, onRecheck, onIconCreated }: AiPaneProps) {
  const [agent, setAgent] = useState<AgentId>('claude')
  const [mode, setMode] = useState<'scene' | 'icon'>('scene')
  const [style, setStyle] = useState<IconStyle>('clay')
  const [review, setReview] = useState(true)
  const [text, setText] = useState('')
  const [log, setLog] = useState<Msg[]>([])
  const [stage, setStage] = useState<string | null>(null)
  const seq = useRef(0)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' })
  }, [log, stage])
  const push = (m: Omit<Msg, 'id'>) => setLog((l) => [...l, { ...m, id: ++seq.current }])

  const send = async () => {
    const prompt = text.trim()
    if (!prompt || stage) return
    setText('')
    push({ kind: 'me', text: prompt })
    setStage(t('w3.sending'))
    try {
      if (mode === 'scene') {
        const id = await startScene(agent, state, assets, prompt)
        const job = await waitJob(id, setStage)
        if (job.status === 'error') throw new Error(job.error)
        const { raw } = job.result as { raw: string }
        const { actions, errors } = parseActions(raw, assets.map((a) => a.id))
        if (actions.length) onApply(actions)
        push({ kind: 'ai', text: actions.length ? t('w3.applied', { n: actions.length }) : t('w3.noAction'), list: [...actions.map(describeAction), ...errors.map((e) => t('w3.skipped', { why: e }))] })
      } else {
        const id = await startIcon(agent, prompt, assets.map((a) => a.id), { style, review })
        const job = await waitJob(id, setStage)
        if (job.status === 'error') throw new Error(job.error)
        const { asset, colorNote, notes, rounds } = job.result as { asset: Omit<Asset, 'kind' | 'generated'>; colorNote?: string; notes?: string[]; rounds?: IconRound[] }
        const thumb = `${asset.thumb}?t=${Date.now()}`
        onIconCreated({ ...asset, kind: 'icon', generated: true, thumb })
        push({ kind: 'ai', text: t('p.iconAdded', { name: asset.name }), img: thumb, rounds: rounds?.length ? rounds : undefined, list: [...(colorNote ? [t('p.colorNote', { why: colorNote })] : []), ...(notes ?? [])] })
      }
    } catch (e) {
      push({ kind: 'err', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setStage(null)
    }
  }

  const off = h === null
  const agentOk = h ? h.agents[agent] : false
  const iconOk = h ? h.blender && h.harness : false
  return (
    <div className="k3-ai">
      <div className="k3-ai-head">
        <Seg
          label={t('w3.aiKind')}
          value={agent}
          onChange={setAgent}
          options={[
            { value: 'claude' as const, label: 'Claude' },
            { value: 'codex' as const, label: 'Codex' },
          ]}
        />
        <Seg
          label={t('p.aiMode')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'scene' as const, label: t('p.modeScene') },
            { value: 'icon' as const, label: t('p.modeIcon') },
          ]}
        />
        {mode === 'icon' && (
          <>
            <Seg
              label={t('p.style')}
              value={style}
              onChange={setStyle}
              options={[
                { value: 'clay' as const, label: t('p.styleClay') },
                { value: 'puffy' as const, label: t('p.stylePuffy') },
              ]}
            />
            <label className="k3-review">
              <Switch on={review} onChange={setReview} label={t('p.review')} />
              <span>{t('p.review')}</span>
              <em>{t('p.reviewHint')}</em>
            </label>
          </>
        )}
        <span className="k3-ai-state">
          <Dot sev={h ? (agentOk ? 'ok' : 'warn') : undefined} />
          {h === undefined ? t('w3.checking') : off ? t('w3.offline') : agentOk ? t('w3.available') : t('w3.notFound', { name: agent === 'claude' ? 'Claude' : 'Codex' })}
        </span>
      </div>
      {mode === 'icon' && h && !iconOk && <p className="k-note">{t('p.noBlender')}</p>}
      <div className="k3-ailog" data-testid="ai-log">
        {off && (
          <div className="k3-aioff" data-testid="bridge-off">
            <b>{t('w3.offline')}</b>
            <p>{t('w3.offlineBody')}</p>
            <code>pnpm bridge</code>
            <Button small onClick={onRecheck}>
              {t('w3.recheck')}
            </Button>
          </div>
        )}
        {!off && log.length === 0 && <p className="k-note">{mode === 'scene' ? t('w3.aiHint') : t('p.iconHint')}</p>}
        {log.map((m) => (
          <div key={m.id} className={`k3-msg is-${m.kind}`}>
            {m.text}
            {m.img && <img className="k3-aiimg" src={m.img} alt={t('p.iconPreview')} data-testid="ai-preview" />}
            {m.rounds && (
              <div className="k3-rounds" data-testid="ai-rounds">
                {m.rounds.map((r, i) => (
                  <figure key={r.n} className="k3-round">
                    <figcaption>{r.n === 0 ? t('p.roundFirst') : t('p.roundFixed', { n: r.n })}</figcaption>
                    <img src={r.front} alt={t('p.viewFront')} />
                    <img src={r.three} alt={t('p.viewThree')} />
                    <ul>
                      {r.issues.map((x, k) => (
                        <li key={k}>{x}</li>
                      ))}
                      {r.ok && <li>{t('p.roundOk')}</li>}
                      {!r.ok && r.issues.length === 0 && i === m.rounds!.length - 1 && <li>{t('p.roundStop')}</li>}
                    </ul>
                  </figure>
                ))}
              </div>
            )}
            {m.list && m.list.length > 0 && (
              <ul>
                {m.list.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {stage && <div className="k3-msg">{t('w3.progress', { stage })}</div>}
        <div ref={end} />
      </div>
      <div className="k3-compose">
        <textarea
          className="k-input"
          rows={3}
          value={text}
          placeholder={mode === 'scene' ? t('w3.aiPh') : t('p.iconPh')}
          aria-label={t('w3.aiSay')}
          disabled={off}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && void send()}
        />
        <Button variant="primary" block icon="spark" disabled={off || !!stage || !text.trim() || !agentOk || (mode === 'icon' && !iconOk)} onClick={() => void send()} data-testid="ai-send">
          {stage ? t('w3.running') : mode === 'scene' ? t('w3.applyScene') : t('p.makeIcon')}
        </Button>
      </div>
    </div>
  )
}

/** 연결 프로그램 상태를 한 번 읽는다. recheck 로 다시 읽는다 */
export function useBridge() {
  const [h, setH] = useState<Health | null | undefined>(undefined)
  const check = () => health().then(setH)
  useEffect(() => {
    void check()
  }, [])
  return [h, check] as const
}
