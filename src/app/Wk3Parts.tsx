import { useEffect, useRef, useState, type ReactNode } from 'react'
import { t } from '../i18n'
import { describeAction, parseActions, type Action } from '../lib/actions.ts'
import type { Asset } from '../lib/assets.ts'
import { planIcon, planScene, stepsAfterPick, stepsBeforePick, type StepId } from '../lib/aiplan.ts'
import { health, listCandidates, startIcon, startPick, startScene, waitJob, type AgentId, type CandidateBatch, type Health, type IconRound, type IconStyle } from '../lib/bridge.ts'
import type { Check } from '../lib/checks.ts'
import type { SceneState } from '../lib/scene.ts'
import { Icon, type IconName } from './icons'
import { Button, Dot, Seg, Switch } from './kit'
import { SheetFlow, type AiFocus } from './SheetFlow'

/** 접을 수 있는 구역 */
export function Sec({ title, icon, right, children, open: init = true, target }: { title: string; icon?: IconName; right?: ReactNode; children: ReactNode; open?: boolean; target?: string }) {
  const [open, setOpen] = useState(init)
  return (
    <section className="k3-sec" data-ai-target={target}>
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

type Msg = { id: number; kind: 'me' | 'ai' | 'err'; text: string; list?: string[]; img?: string; rounds?: IconRound[]; batch?: CandidateBatch }

const STEP_LABEL: Record<StepId, () => string> = {
  write: () => t('p.stepWrite'),
  preview: () => t('p.stepPreview'),
  pick: () => t('p.stepPick'),
  review: () => t('p.stepReview'),
  build: () => t('p.stepBuild'),
  add: () => t('p.stepAdd'),
}

/** 단계 표시. 지난 단계는 채우고 지금 단계는 강조한다 */
function Steps({ steps, now }: { steps: StepId[]; now: StepId | null }) {
  const at = now ? steps.indexOf(now) : -1
  return (
    <ol className="k3-steps" data-testid="ai-steps">
      {steps.map((s, i) => (
        <li key={s} className={i < at ? 'is-done' : i === at ? 'is-now' : ''} aria-current={i === at ? 'step' : undefined}>
          {STEP_LABEL[s]()}
        </li>
      ))}
    </ol>
  )
}

export interface AiPaneProps {
  state: SceneState
  assets: { id: string; name: string }[]
  onApply: (actions: Action[]) => void
  health: Health | null | undefined
  onRecheck: () => void
  /** AI 가 만든 새 아이콘을 목록에 넣는다 */
  onIconCreated: (asset: Asset) => void
  /** 후보 하나를 화면(뷰포트)에 임시로 띄운다. 형태 확인 토글을 그대로 쓸 수 있다 */
  onPreviewCandidate: (asset: Asset) => void
  /** 시트 흐름에서 만드는 중인 대상(아트보드 가운데에 둠) */
  onFocus?: (focus: AiFocus | null) => void
  onExit?: () => void
}

/** AI 탭. 같은 컴퓨터의 연결 프로그램이 켜져 있을 때만 쓴다. 꺼져 있으면 있는 그대로 알린다 */
export function AiPane({ state, assets, onApply, health: h, onRecheck, onIconCreated, onPreviewCandidate, onFocus, onExit }: AiPaneProps) {
  const [agent, setAgent] = useState<AgentId>('claude')
  const [mode, setMode] = useState<'sheet' | 'scene' | 'icon'>('sheet')
  const [style, setStyle] = useState<IconStyle>('clay')
  const [review, setReview] = useState(true)
  const [text, setText] = useState('')
  const [log, setLog] = useState<Msg[]>([])
  const [cands, setCands] = useState(3)
  const [stage, setStage] = useState<string | null>(null)
  const [step, setStep] = useState<StepId | null>(null)
  const [steps, setSteps] = useState<StepId[] | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [saved, setSaved] = useState<CandidateBatch[]>([])
  const refreshSaved = () => void listCandidates().then(setSaved)
  useEffect(() => {
    if (h) refreshSaved()
  }, [h])
  const onStage = (st: string, sp?: StepId) => {
    setStage(st)
    if (sp) setStep(sp)
  }
  const plan = planIcon({ candidates: cands, review })
  const seq = useRef(0)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' })
  }, [log, stage, confirm])
  const push = (m: Omit<Msg, 'id'>) => setLog((l) => [...l, { ...m, id: ++seq.current }])

  /** 보내기 전에 요약을 먼저 보여 준다 */
  const send = () => {
    const prompt = text.trim()
    if (!prompt || stage) return
    setConfirm(prompt)
  }

  const finishIcon = (job: { result?: unknown }) => {
    const { asset, colorNote, notes, rounds } = job.result as { asset: Omit<Asset, 'kind' | 'generated'>; colorNote?: string; notes?: string[]; rounds?: IconRound[] }
    const thumb = `${asset.thumb}?t=${Date.now()}`
    onIconCreated({ ...asset, kind: 'icon', generated: true, thumb })
    push({ kind: 'ai', text: t('p.iconAdded', { name: asset.name }), img: thumb, rounds: rounds?.length ? rounds : undefined, list: [...(colorNote ? [t('p.colorNote', { why: colorNote })] : []), ...(notes ?? [])] })
  }

  const run = async (prompt: string) => {
    setConfirm(null)
    setText('')
    push({ kind: 'me', text: prompt })
    setStage(t('w3.sending'))
    setStep(mode === 'icon' ? 'write' : null)
    setSteps(mode === 'icon' ? (cands > 1 ? stepsBeforePick(plan.steps) : plan.steps) : null)
    try {
      if (mode === 'scene') {
        const id = await startScene(agent, state, assets, prompt)
        const job = await waitJob(id, onStage)
        if (job.status === 'error') throw new Error(job.error)
        const { raw } = job.result as { raw: string }
        const { actions, errors } = parseActions(raw, assets.map((a) => a.id))
        if (actions.length) onApply(actions)
        push({ kind: 'ai', text: actions.length ? t('w3.applied', { n: actions.length }) : t('w3.noAction'), list: [...actions.map(describeAction), ...errors.map((e) => t('w3.skipped', { why: e }))] })
      } else {
        const id = await startIcon(agent, prompt, assets.map((a) => a.id), { style, review, candidates: cands })
        const job = await waitJob(id, onStage)
        if (job.status === 'error') throw new Error(job.error)
        const res = job.result as { phase?: string; batch?: CandidateBatch }
        if (res.phase === 'pick' && res.batch) {
          push({ kind: 'ai', text: t('p.candTitle', { n: res.batch.candidates.length }), batch: res.batch })
          refreshSaved()
        } else finishIcon(job)
      }
    } catch (e) {
      push({ kind: 'err', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setStage(null)
      setStep(null)
      setSteps(null)
    }
  }

  /** 고른 후보 하나만 검토와 만들기로 이어간다 */
  const pick = async (b: CandidateBatch, i: number) => {
    if (stage) return
    setStage(t('w3.sending'))
    const after = stepsAfterPick(planIcon({ candidates: 2, review: b.review }).steps)
    setSteps(after)
    setStep(after[0])
    try {
      const id = await startPick(b.id, i, assets.map((a) => a.id), b.review)
      const job = await waitJob(id, onStage)
      if (job.status === 'error') throw new Error(job.error)
      finishIcon(job)
      setLog((l) => l.map((m) => (m.batch?.id === b.id ? { ...m, batch: { ...m.batch, picked: i } } : m)))
      refreshSaved()
    } catch (e) {
      push({ kind: 'err', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setStage(null)
      setStep(null)
      setSteps(null)
    }
  }

  const view = (b: CandidateBatch, i: number) => {
    const c = b.candidates[i]
    onPreviewCandidate({ id: `cand-${b.id}-${i}`, name: c.name, kind: 'icon', files: { clay: c.glb }, thumb: c.sheet })
  }

  const planNow = mode === 'scene' ? planScene() : plan

  const off = h === null
  const agentOk = h ? h.agents[agent] : false
  const iconOk = h ? h.blender && h.harness : false
  const offNote = (
    <div className="k3-aioff" data-testid="bridge-off">
      <b>{t('w3.offline')}</b>
      <p>{t('w3.offlineBody')}</p>
      <code>pnpm bridge</code>
      <Button small onClick={onRecheck}>
        {t('w3.recheck')}
      </Button>
    </div>
  )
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
          value={mode === 'sheet' ? 'sheet' : 'aux'}
          onChange={(v) => setMode(v === 'sheet' ? 'sheet' : mode === 'sheet' ? 'scene' : mode)}
          options={[
            { value: 'sheet' as const, label: t('s.modeSheet') },
            { value: 'aux' as const, label: t('s.modeAux') },
          ]}
        />
        {mode !== 'sheet' && (
          <Seg
            label={t('s.modeAux')}
            small
            value={mode}
            onChange={setMode}
            options={[
              { value: 'scene' as const, label: t('s.auxScene') },
              { value: 'icon' as const, label: t('s.auxIcon') },
            ]}
          />
        )}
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
            <Seg
              label={t('p.cands')}
              value={cands}
              onChange={setCands}
              options={[
                { value: 1, label: '1' },
                { value: 2, label: '2' },
                { value: 3, label: '3' },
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
      {mode === 'sheet' && off ? (
        offNote
      ) : mode === 'sheet' ? (
        <SheetFlow agent={agent} assetIds={assets.map((x) => x.id)} health={h} onIconCreated={onIconCreated} onPreview={onPreviewCandidate} onFocus={onFocus} onExit={onExit} />
      ) : (
        <>
      {mode === 'icon' && h && !iconOk && <p className="k-note">{t('p.noBlender')}</p>}
      <div className="k3-ailog" data-testid="ai-log">
        {off && offNote}
        {!off && log.length === 0 && <p className="k-note">{mode === 'scene' ? t('w3.aiHint') : t('p.iconHint')}</p>}
        {log.map((m) => (
          <div key={m.id} className={`k3-msg is-${m.kind}`}>
            {m.text}
            {m.img && <img className="k3-aiimg" src={m.img} alt={t('p.iconPreview')} data-testid="ai-preview" />}
            {m.batch && (
              <div className="k3-cands" data-testid="ai-cands">
                {m.batch.candidates.map((c, i) => (
                  <figure key={i} className={`k3-cand ${m.batch!.picked === i ? 'is-picked' : ''}`}>
                    <img src={c.sheet} alt={t('p.candSheet')} />
                    <figcaption>
                      <b>{c.name}</b>
                      {m.batch!.picked === i && <span className="k-chip">{t('p.candPicked')}</span>}
                    </figcaption>
                    <div className="k3-cand-b">
                      <Button small onClick={() => view(m.batch!, i)} data-testid={`cand-view-${i}`}>
                        {t('p.candView')}
                      </Button>
                      <Button small variant="primary" disabled={!!stage} onClick={() => void pick(m.batch!, i)} data-testid={`cand-pick-${i}`}>
                        {t('p.candPick')}
                      </Button>
                    </div>
                  </figure>
                ))}
              </div>
            )}
            {m.rounds && (
              <div className="k3-rounds" data-testid="ai-rounds">
                {m.rounds.map((r, i) => (
                  <figure key={r.n} className="k3-round">
                    <figcaption>{r.n === 0 ? t('p.roundFirst') : t('p.roundFixed', { n: r.n })}</figcaption>
                    <img src={r.sheet} alt={t('p.roundSheet')} />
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
        {stage && (
          <div className="k3-msg k3-working" data-testid="ai-working">
            {steps ? <Steps steps={steps} now={step} /> : <span className="k3-stepone">{t('p.stepScene')}</span>}
            {t('w3.progress', { stage })}
          </div>
        )}
        {confirm && (
          <div className="k3-confirm" data-testid="ai-confirm">
            <b>{t('p.sumTitle')}</b>
            <ul>
              {mode === 'scene' ? (
                <li>{t('p.sumScene', { min: planNow.minutes })}</li>
              ) : (
                <>
                  {plan.candidates > 1 && <li>{t('p.sumCands', { n: plan.candidates })}</li>}
                  <li>{plan.review ? t('p.sumReview', { n: plan.rounds }) : t('p.sumNoReview')}</li>
                  <li>{t('p.sumCalls', { a: plan.agentCalls, m: plan.renders })}</li>
                  <li>{t('p.sumTime', { min: plan.minutes })}</li>
                </>
              )}
            </ul>
            <div className="k3-confirm-b">
              <Button small onClick={() => setConfirm(null)} data-testid="ai-cancel">
                {t('p.sumCancel')}
              </Button>
              <Button small variant="primary" onClick={() => void run(confirm)} data-testid="ai-confirm-run">
                {t('p.sumRun')}
              </Button>
            </div>
          </div>
        )}
        <div ref={end} />
      </div>
      {mode === 'icon' && !off && (
        <details className="k3-saved" data-testid="ai-saved">
          <summary>
            {t('p.savedTitle')} <span className="k-m">{saved.length}</span>
          </summary>
          {saved.length === 0 && <p className="k-note">{t('p.savedEmpty')}</p>}
          <ul>
            {saved.map((b) => (
              <li key={b.id}>
                <span>
                  {b.prompt.length > 22 ? `${b.prompt.slice(0, 22)}...` : b.prompt} <em>{t('p.savedItem', { n: b.candidates.length })}</em>
                </span>
                <Button small onClick={() => push({ kind: 'ai', text: t('p.candTitle', { n: b.candidates.length }), batch: b })} data-testid="saved-open">
                  {t('p.savedOpen')}
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="k3-compose">
        <textarea
          className="k-input"
          rows={3}
          value={text}
          placeholder={mode === 'scene' ? t('w3.aiPh') : t('p.iconPh')}
          aria-label={t('w3.aiSay')}
          disabled={off}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && send()}
        />
        <Button variant="primary" block icon="spark" disabled={off || !!stage || !!confirm || !text.trim() || !agentOk || (mode === 'icon' && !iconOk)} onClick={send} data-testid="ai-send">
          {stage ? t('w3.running') : mode === 'scene' ? t('w3.applyScene') : t('p.makeIcon')}
        </Button>
      </div>
        </>
      )}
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
