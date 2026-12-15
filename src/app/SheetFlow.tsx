import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import type { Asset } from '../lib/assets.ts'
import { getRun, startFinish, startModel, startSheet, uploadSheet, waitJob, type AgentId, type Health, type Kind, type Method, type Run, type SheetItem } from '../lib/bridge.ts'
import { MAX_ROUNDS, SHEET_COUNT, STOP_COLOR, STOP_IOU, STOP_PROP, bestRound, reached } from '../lib/sheet.ts'
import { Button, Seg } from './kit'
import { FreshImg } from './FreshImg'

type Phase = 'request' | 'sheet' | 'model' | 'done'
const PHASES: Phase[] = ['request', 'sheet', 'model', 'done']
const PHASE_LABEL: Record<Phase, () => string> = { request: () => t('s.stepReq'), sheet: () => t('s.stepSheet'), model: () => t('s.stepModel'), done: () => t('s.stepDone') }

export interface SheetFlowProps {
  agent: AgentId
  assetIds: string[]
  health: Health | null | undefined
  onIconCreated: (asset: Asset) => void
  onPreview: (asset: Asset) => void
  /** 만드는 중인 대상을 아트보드 가운데에 둔다. 모델이 아직 없으면 시트 그림, null 이면 흐름 밖 */
  onFocus?: (focus: AiFocus | null) => void
  /** 자산으로 넣지 않고 처음으로 돌아갈 때. 원래 보던 자산으로 되돌린다 */
  onExit?: () => void
}

export interface AiFocus {
  name: string
  /** 모델이 아직 없을 때 아트보드에 띄울 시트 그림 */
  image?: string
  /** 지금 하는 일(그리는 중, 모델링 중 등) */
  status?: string
}

/** 「요청, GPT 시트, 시트 기준 Blender 모델링, 확인」 흐름. AI 탭의 첫 화면 */
export function SheetFlow({ agent, assetIds, health: h, onIconCreated, onPreview, onFocus, onExit }: SheetFlowProps) {
  const [prompt, setPrompt] = useState('')
  const [asked, setAsked] = useState('')
  const [count, setCount] = useState(SHEET_COUNT.def)
  const [sheets, setSheets] = useState<SheetItem[]>([])
  const [chosen, setChosen] = useState<string | null>(null)
  const [method, setMethod] = useState<Method>('dsl')
  const [kind, setKind] = useState<Kind>('icon')
  const [base, setBase] = useState('')
  const baseFile = useRef<HTMLInputElement>(null)
  const how: Method = kind === 'char' ? 'bpy' : method
  const [run, setRun] = useState<Run | null>(null)
  const [note, setNote] = useState('')
  const [modelName, setModelName] = useState('')
  const [stage, setStage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [drawn, setDrawn] = useState(0)
  const [added, setAdded] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' })
  }, [stage, run?.rounds.length])

  const busy = !!stage
  const phase: Phase = added ? 'done' : run ? 'model' : sheets.length ? 'sheet' : 'request'
  const ready = !!h && h.agents.codex && h.blender && h.harness
  const bpyOk = h?.sandbox !== false
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))
  const wrap = async (label: string, work: () => Promise<void>) => {
    setError(null)
    setStage(label)
    try {
      await work()
    } catch (e) {
      fail(e)
    } finally {
      setStage(null)
    }
  }

  const draw = (n: number, onDone: (list: SheetItem[]) => void) =>
    wrap(t('s.drawing'), async () => {
      const id = await startSheet(asked || prompt.trim(), n, kind, base)
      const job = await waitJob(id, (s) => setStage(s))
      if (job.status === 'error') throw new Error(job.error)
      const res = job.result as { sheets: SheetItem[] }
      setDrawn((d) => d + res.sheets.filter((s) => s.url).length)
      onDone(res.sheets)
    })

  const first = () => {
    const p = prompt.trim()
    if (!p || busy) return
    setAsked(p)
    setSheets([])
    setChosen(null)
    void draw(count, setSheets)
  }
  const redraw = (i: number) => void draw(1, (l) => setSheets((all) => all.map((s, k) => (k === i ? l[0] : s))))
  const upload = (f: File) =>
    wrap(t('s.drawing'), async () => {
      const url = await uploadSheet(f)
      setAsked((a) => a || prompt.trim() || f.name)
      setSheets((all) => [...all, { url }])
      setChosen(url)
    })

  const uploadBase = (f: File) =>
    wrap(t('s.drawing'), async () => {
      setBase(await uploadSheet(f))
    })

  const follow = (runId: string) => void getRun(runId).then((r) => r && setRun(r))
  const model = (rounds: number, memo: string) => {
    if (!chosen || busy) return
    void wrap(t('s.working'), async () => {
      const { id, runId } = await startModel({ agent, kind, model: modelName.trim(), prompt: asked, method: run?.method ?? how, sheet: chosen, rounds, note: memo, existingIds: assetIds, runId: run?.id })
      const job = await waitJob(id, (s) => {
        setStage(s)
        if (runId) follow(runId)
      })
      if (runId) setRun(await getRun(runId))
      if (job.status === 'error') throw new Error(job.error)
      setNote('')
    })
  }
  const finish = (n: number) => {
    if (!run || busy) return
    void wrap(t('s.working'), async () => {
      const id = await startFinish(run.id, n, assetIds)
      const job = await waitJob(id, (s) => setStage(s))
      if (job.status === 'error') throw new Error(job.error)
      const { asset } = job.result as { asset: Omit<Asset, 'kind' | 'generated'> }
      onIconCreated({ ...asset, kind: 'icon', generated: true, thumb: `${asset.thumb}?t=${Date.now()}` })
      setAdded(asset.name)
    })
  }
  const reset = () => {
    setSheets([])
    setChosen(null)
    setRun(null)
    setAdded(null)
    setBase('')
    setPrompt('')
    setAsked('')
    setError(null)
    if (!added) onExit?.()
  }
  const preview = (n: number) => run && onPreview({ id: `${run.id}-${n}`, name: asked, kind: 'icon', files: { clay: run.rounds[n].glb }, thumb: run.rounds[n].board })

  // 작업 중인 대상이 아트보드의 주인공. 회차가 끝나면 그 모델을, 그 전에는 시트 그림을 띄운다
  const rounds = run?.rounds.length ?? 0
  const shown = useRef(0)
  useEffect(() => {
    if (!run || added || rounds === 0 || shown.current === rounds) return
    shown.current = rounds
    preview(rounds - 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rounds, added])
  useEffect(() => {
    if (!run) shown.current = 0
  }, [run])
  const sheetImg = chosen ?? (sheets.length === 1 ? sheets[0].url : undefined)
  const focusName = asked || prompt.trim()
  const focusing = !added && rounds === 0 && (sheets.length > 0 || (busy && !!asked))
  useEffect(() => {
    onFocus?.(focusing ? { name: focusName, image: sheetImg, status: stage ?? undefined } : null)
  }, [focusing, focusName, sheetImg, stage, onFocus])
  useEffect(() => () => onFocus?.(null), [onFocus])

  const best = run ? bestRound(run.rounds.map((r) => r.total ?? r.mean)) : -1
  const viewLine = (v: number[]) => (kind === 'char' ? t('s.viewScoresChar', { a: v[0], b: v[1], c: v[2], d: v[3], e: v[4] }) : t('s.viewScores', { a: v[0], b: v[1], c: v[2] }))
  const last = run?.rounds[run.rounds.length - 1]

  return (
    <div className="k3-sf" data-testid="sheet-flow">
      <ol className="k3-steps" data-testid="sheet-steps">
        {PHASES.map((p, i) => (
          <li key={p} className={i < PHASES.indexOf(phase) ? 'is-done' : p === phase ? `is-now ${busy ? 'is-busy' : ''}` : ''} aria-current={p === phase ? 'step' : undefined}>
            {PHASE_LABEL[p]()}
          </li>
        ))}
      </ol>
      {h === null ? null : h && !ready && <p className="k-note">{t('s.needHarness')}</p>}
      {phase === 'request' && <p className="k-note">{t(kind === 'char' ? 's.introChar' : 's.intro')}</p>}

      <div className="k3-sf-req">
        {phase === 'request' && (
          <Seg
            label={t('s.kind')}
            value={kind}
            onChange={setKind}
            options={[
              { value: 'icon' as const, label: t('s.kindIcon') },
              { value: 'char' as const, label: t('s.kindChar') },
            ]}
          />
        )}
        <textarea className="k-input" rows={2} value={prompt} placeholder={kind === 'char' ? t('s.reqPhChar') : t('s.reqPh')} aria-label={t('s.reqLabel')} disabled={busy || phase !== 'request'} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && first()} data-testid="sheet-req" />
        {phase === 'request' && (
          <div className="k3-sf-row">
            <Seg label={t('s.count')} value={count} onChange={setCount} options={Array.from({ length: SHEET_COUNT.max }, (_, i) => ({ value: i + 1, label: String(i + 1) }))} />
            <Button variant="primary" icon="spark" disabled={!ready || busy || !prompt.trim()} onClick={first} data-testid="sheet-draw">
              {busy ? t('s.drawing') : t('s.draw')}
            </Button>
          </div>
        )}
        {phase === 'request' && kind === 'char' && (
          <div className="k3-sf-row">
            <input ref={baseFile} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => e.target.files?.[0] && void uploadBase(e.target.files[0])} data-testid="sheet-base-file" />
            <Button small disabled={busy || !ready} onClick={() => baseFile.current?.click()}>
              {t('s.baseUpload')}
            </Button>
            {base ? <FreshImg className="k3-sf-base" src={base} alt={t('s.baseAlt')} /> : <small className="k-note">{t('s.baseHint')}</small>}
          </div>
        )}
        {phase === 'request' && <p className="k-note">{t('s.quota', { n: drawn })}</p>}
      </div>

      {sheets.length > 0 && (
        <div className="k3-cands" data-testid="sheet-cands">
          {sheets.map((s, i) => (
            <figure key={i} className={`k3-cand ${chosen && s.url === chosen ? 'is-picked' : ''}`}>
              {s.url ? <FreshImg className={`k3-sf-sheet ${kind === 'char' ? 'is-char' : ''}`} src={s.url} alt={t('s.sheetAlt')} /> : <p className="k-note is-err">{t('s.failed')}: {s.error}</p>}
              <figcaption>{chosen && s.url === chosen && <span className="k-chip">{t('s.picked')}</span>}</figcaption>
              {!run && (
                <div className="k3-cand-b">
                  <Button small disabled={busy} onClick={() => redraw(i)} data-testid={`sheet-redraw-${i}`}>
                    {t('s.redraw')}
                  </Button>
                  {s.url && (
                    <Button small variant="primary" disabled={busy} onClick={() => setChosen(s.url!)} data-testid={`sheet-pick-${i}`}>
                      {t('s.usePick')}
                    </Button>
                  )}
                </div>
              )}
            </figure>
          ))}
          {!run && (
            <>
              <input ref={file} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} data-testid="sheet-file" />
              <Button small disabled={busy} onClick={() => file.current?.click()}>
                {t('s.upload')}
              </Button>
              <p className="k-note">{t('s.quota', { n: drawn })}</p>
            </>
          )}
        </div>
      )}
      {phase === 'request' && (
        <>
          <input ref={file} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          <Button small disabled={busy || !ready} onClick={() => file.current?.click()} data-testid="sheet-upload">
            {t('s.upload')}
          </Button>
        </>
      )}

      {chosen && !run && (
        <div className="k3-sf-model" data-testid="sheet-method">
          {kind === 'icon' && (
            <Seg
              label={t('s.method')}
              value={method}
              onChange={setMethod}
              options={[
                { value: 'dsl' as const, label: t('s.methodDsl') },
                { value: 'bpy' as const, label: t('s.methodBpy') },
              ]}
            />
          )}
          <label className="k3-sf-field">
            <span>{t('s.model')}</span>
            <input className="k-input" value={modelName} placeholder={t('s.modelPh')} disabled={busy} spellCheck={false} onChange={(e) => setModelName(e.target.value)} data-testid="sheet-model" />
          </label>
          <p className="k-note">{!bpyOk && how === 'bpy' ? t('s.noSandbox') : kind === 'char' ? t('s.methodCharHint') : how === 'dsl' ? t('s.methodDslHint') : t('s.methodBpyHint')}</p>
          <Button variant="primary" block disabled={busy || !ready || (how === 'bpy' && !bpyOk)} onClick={() => model(MAX_ROUNDS, '')} data-testid="sheet-start">
            {busy ? t('s.working') : t('s.start')}
          </Button>
        </div>
      )}

      {run && (
        <div className="k3-rounds k3-sf-rounds" data-testid="sheet-rounds">
          <p className="k-note">{kind === 'char' ? t('s.boardHintChar') : t('s.boardHint')}</p>
          {run.rounds.map((r, i) => (
            <figure key={r.n} className={`k3-round ${i === best ? 'is-best' : ''}`}>
              <figcaption>
                {t('s.roundTitle', { n: r.n + 1 })}{' '}
                <span className="k-m" data-testid={`sheet-score-${i}`}>
                  {t('s.score', { mean: r.mean.toFixed(3) })}
                  {r.color && ` · ${t('s.scoreColor', { mean: r.color.mean.toFixed(3) })}`}
                  {r.prop && ` · ${t('s.scoreProp', { mean: r.prop.score.toFixed(3) })}`}
                  {r.hole?.score != null && ` · ${t('s.scoreHole', { mean: r.hole.score.toFixed(3) })}`}
                  {r.detail && ` · ${t('s.scoreDetail', { mean: r.detail.score.toFixed(3) })}`}
                </span>
                {i === best && <span className="k-chip">{t('s.best')}</span>}
                <small className="k-m"> {run.agent} {r.model || t('s.modelDefault')}</small>
              </figcaption>
              <FreshImg className={`k3-sf-board ${kind === 'char' ? 'is-char' : ''}`} src={r.board} alt={t('s.boardAlt')} />
              <small className="k-m">
                {t('s.silLabel')} {viewLine(r.scores)}
                {r.color && (
                  <>
                    <br />
                    {t('s.colorLabel')} {viewLine(r.color.views)}
                  </>
                )}
                {r.prop && (
                  <>
                    <br />
                    {t('s.propLabel')} {kind === 'char' ? t('s.propViewsChar', { a: r.prop.views[0] }) : t('s.propViews', { a: r.prop.views[0], c: r.prop.views[2] })}
                  </>
                )}
              </small>
              {r.notes.length > 0 && (
                <ul>
                  {r.notes.map((x, k) => (
                    <li key={k}>{x}</li>
                  ))}
                </ul>
              )}
              {!added && (
                <div className="k3-cand-b">
                  <Button small onClick={() => preview(i)}>
                    {t('s.view')}
                  </Button>
                  <Button small variant="primary" disabled={busy} onClick={() => finish(r.n)} data-testid={`sheet-finish-${i}`}>
                    {t('s.finish')}
                  </Button>
                </div>
              )}
            </figure>
          ))}
          {last && <p className="k-note">{reached(kind === 'char' ? last.scores[0] : last.mean, last.color && (kind === 'char' ? last.color.views[0] : last.color.mean), last.prop?.score, undefined, undefined, undefined, last.hole?.score, undefined, last.detail?.score) ? t('s.reachedTarget', { t: STOP_IOU, c: STOP_COLOR, p: STOP_PROP }) : t('s.stoppedMax')}</p>}
          <p className="k-note">{t('s.checkLight')}</p>
          {run.stopped && <p className="k-note is-err">{run.stopped}</p>}
          {!added && (
            <div className="k3-sf-more">
              <label className="k3-sf-field">
                <span>{t('s.model')}</span>
                <input className="k-input" value={modelName} placeholder={t('s.modelPh')} disabled={busy} spellCheck={false} onChange={(e) => setModelName(e.target.value)} data-testid="sheet-model-more" />
              </label>
              <Button small disabled={busy} onClick={() => model(1, '')} data-testid="sheet-again">
                {t('s.again')}
              </Button>
              <textarea className="k-input" rows={2} value={note} placeholder={t('s.notePh')} aria-label={t('s.noteLabel')} onChange={(e) => setNote(e.target.value)} data-testid="sheet-note" />
              <Button small disabled={busy || !note.trim()} onClick={() => model(1, note.trim())} data-testid="sheet-notefix">
                {t('s.noteFix')}
              </Button>
            </div>
          )}
        </div>
      )}

      {added && (
        <div className="k3-msg is-ai" data-testid="sheet-added">
          {t('s.added', { name: added })}
          <Button small onClick={reset}>
            {t('s.restart')}
          </Button>
        </div>
      )}
      {stage && (
        <div className="k3-msg k3-working" data-testid="sheet-working">
          {t('w3.progress', { stage })}
        </div>
      )}
      {error && (
        <div className="k3-msg is-err" data-testid="sheet-error">
          {error}
        </div>
      )}
      <div ref={end} />
    </div>
  )
}
