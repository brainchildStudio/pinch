import { useRef, useState } from 'react'
import { t } from '../i18n'
import { getRun, startModel, uploadSheet, waitJob } from '../lib/bridge.ts'
import { counts, packOfChar, type Pack } from '../lib/pack.ts'
import { Icon } from './icons'
import { Button, Panel } from './kit'
import { errText, type PackCtx, type PackItem } from './PackMode'
import { PackPreview, useBones } from './PackPreview'

/** 팩이 어느 단계까지 왔는지 한 줄로 */
function stepLine(p: Pack, order: string[]): string {
  const c = counts(p, order)
  if (c.drawn > 0) return t('pk.l.sticker', { d: c.usable + c.skipped, c: c.chosen })
  if (c.chosen > 0) return t('pk.l.emotion', { c: c.chosen })
  return t('pk.l.refine', { n: p.versions.length })
}

export function PackChar({ ctx }: { ctx: PackCtx }) {
  const { health, preset, sel, pack, items } = ctx
  const [busy, setBusy] = useState(false)
  const [stage, setStage] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const run = useRef(0)
  const imgRef = useRef<HTMLInputElement>(null)
  const glbRef = useRef<HTMLInputElement>(null)

  const aiReady = !!health && health.agents.claude && health.blender && health.harness && health.sandbox !== false
  const chars = items.filter((i) => i.kind === 'character')
  const existing = sel ? packOfChar(ctx.packs, sel.id) : undefined
  const url = sel?.files.clay
  const bones = useBones(url, preset?.roles)

  const pick = (i: PackItem) => {
    ctx.setSel(i)
    ctx.setCharName(i.name)
    setErr(null)
  }

  // 그림 한 장을 올려 초안 3D 를 만든다. 취소는 기다림만 멈춤(작업은 브리지에서 끝까지 돈다)
  const draw = async (f: File) => {
    const mine = ++run.current
    setBusy(true)
    setErr(null)
    try {
      setStage(t('pk.d.sheet'))
      const sheet = await uploadSheet(f)
      const name = f.name.replace(/\.[a-z0-9]+$/i, '') || t('pk.d.name')
      const { id, runId } = await startModel({ agent: 'claude', kind: 'char', method: 'bpy', model: '', prompt: name, sheet, rounds: 1, existingIds: [] })
      setStage(t('pk.d.model'))
      const job = await waitJob(id, () => undefined)
      if (mine !== run.current) return
      if (job.status === 'error') throw new Error(job.error ?? 'error')
      const r = await getRun(runId)
      const glb = r?.rounds.at(-1)?.glb
      if (!glb) throw new Error('nomodel')
      setStage(t('pk.d.check'))
      pick({ id: `run-${runId}`, name, kind: 'character', files: { clay: glb }, thumb: null, runId })
    } catch (e) {
      if (mine === run.current) setErr(errText(e instanceof Error ? e.message : String(e)))
    } finally {
      if (mine === run.current) setBusy(false)
    }
  }
  const cancel = () => {
    run.current++
    setBusy(false)
  }

  const cta = existing ? t('pk.resume', { name: existing.name }) : t('pk.startRefine')

  return (
    <main className="k-main pk-main">
      <aside className="k-left">
        <Panel title={t('pk.myPacks')} icon="stack" count={ctx.packs.length}>
          <div className="k-pb pk-list">
            {ctx.packs.length === 0 && <p className="pk-empty-s">{t('pk.noPacks')}</p>}
            {ctx.packs.map((p) => {
              return (
                <button key={p.id} type="button" className={`pk-pack ${pack?.id === p.id ? 'is-on' : ''}`} onClick={() => ctx.open(p.id)}>
                  {p.char.thumb ? <img src={p.char.thumb} alt="" /> : <span className="pk-pack-ph"><Icon name="cube" /></span>}
                  <span className="pk-pack-t">
                    <b>{p.name}</b>
                    <small>{stepLine(p, ctx.order)}</small>
                    <span className="pk-seg5" aria-hidden="true">
                      {[0, 1, 2, 3, 4].map((i) => (
                        <i key={i} className={i < stageIndex(p, ctx.order) ? 'is-on' : ''} />
                      ))}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </Panel>
      </aside>

      <section className="pk-center">
        <div className="pk-src">
          <div className="pk-src-h">
            <b>{t('pk.src.draw')}</b>
            <span className="k-chip">{t('pk.chip.ai')}</span>
            <span className="k-chip">{t('pk.chip.slow')}</span>
          </div>
          <p>{t('pk.src.drawHint')}</p>
          {busy ? (
            <div className="pk-prog" role="status">
              <span>{stage}</span>
              <ol>
                {[t('pk.d.sheet'), t('pk.d.model'), t('pk.d.check')].map((s) => (
                  <li key={s} className={s === stage ? 'is-now' : ''}>{s}</li>
                ))}
              </ol>
              <Button small onClick={cancel}>{t('pk.cancel')}</Button>
            </div>
          ) : (
            <Button icon="plus" disabled={!aiReady} onClick={() => imgRef.current?.click()} data-testid="pk-draw">
              {t('pk.pickImage')}
            </Button>
          )}
          {!aiReady && !busy && <small className="pk-warn">{health === undefined ? t('pk.aiCheck') : t('pk.aiNeed')}</small>}
          {err && <small className="pk-bad" role="alert">{err}</small>}
          <input ref={imgRef} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void draw(f) }} />
        </div>

        <div className="pk-or">{t('pk.or')}</div>

        <div className="pk-src">
          <div className="pk-src-h">
            <b>{t('pk.src.lib')}</b>
          </div>
          <div className="pk-tiles">
            {chars.length === 0 && <p className="pk-empty-s">{t('pk.libEmpty')}</p>}
            {chars.map((c) => (
              <button key={c.id} type="button" className={`pk-tile ${sel?.id === c.id ? 'is-on' : ''}`} onClick={() => pick(c)} aria-pressed={sel?.id === c.id}>
                {c.thumb ? <img src={c.thumb} alt="" /> : <Icon name="cube" />}
                <span>{c.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="pk-or">{t('pk.or')}</div>

        <div className="pk-src">
          <div className="pk-src-h">
            <b>{t('pk.src.file')}</b>
          </div>
          <p>{t('pk.src.fileHint')}</p>
          <Button icon="folder" onClick={() => glbRef.current?.click()}>{t('pk.pickGlb')}</Button>
          <input ref={glbRef} type="file" accept=".glb" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) pick(ctx.importFile(f)) }} />
        </div>
      </section>

      <aside className="k-right">
        <Panel title={t('pk.preview')} icon="eye">
          <div className="k-pb pk-side">
            {sel && url ? <PackPreview url={url} label={sel.name} /> : <div className="pk-vp pk-vp-empty">{t('pk.pickFirst')}</div>}
            <label className="k-field">
              <span className="k-label">{t('pk.charName')}</span>
              <input className="k-input" value={ctx.charName} maxLength={24} disabled={!sel} onChange={(e) => ctx.setCharName(e.target.value)} />
            </label>
            {sel && <small className="pk-hint">{t('pk.willName', { name: ctx.charName.trim() || sel.name })}</small>}

            {sel && (
              <div className="pk-card">
                <div className="pk-card-h">
                  <b>{t('pk.skel')}</b>
                  {bones.state === 'ready' && <span className={`k-chip ${bones.ok ? 'is-ok' : ''}`}>{bones.ok ? t('pk.skelOk') : t('pk.skelRef')}</span>}
                  {bones.state === 'loading' && <span className="k-chip">{t('pk.skelLoading')}</span>}
                  {bones.state === 'error' && <span className="k-chip">{t('pk.skelRef')}</span>}
                </div>
                {bones.state === 'ready' && bones.ok && (
                  <dl className="pk-roles">
                    <div><dt>{t('pk.armL')}</dt><dd>{bones.roles.armL}</dd></div>
                    <div><dt>{t('pk.armR')}</dt><dd>{bones.roles.armR}</dd></div>
                    <div><dt>{t('pk.head')}</dt><dd>{bones.roles.head}</dd></div>
                  </dl>
                )}
                {(bones.state === 'error' || (bones.state === 'ready' && !bones.ok)) && <p>{t('pk.skelNone')}</p>}
              </div>
            )}

            {existing && (
              <div className="pk-card is-resume">
                <b>{t('pk.hasPack')}</b>
                <p>{t('pk.hasPackHint', { name: existing.name })}</p>
              </div>
            )}

            <Button variant="primary" block disabled={!sel && !pack} onClick={ctx.begin} data-testid="pk-start">
              {cta}
            </Button>
          </div>
        </Panel>
      </aside>
    </main>
  )
}

/** 막대에 채울 칸 수(1에서 5): 해당 팩이 지나온 단계 */
function stageIndex(p: Pack, order: string[]): number {
  const c = counts(p, order)
  if (c.usable > 0 && c.usable === c.chosen) return 5
  if (c.drawn > 0) return 4
  if (c.chosen > 0) return 3
  return p.versions.length > 1 ? 2 : 1
}
