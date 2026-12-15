import { useState } from 'react'
import { t } from '../i18n'
import { getRun, startModel, waitJob } from '../lib/bridge.ts'
import { adopt, addVersion, adoptedVersion } from '../lib/pack.ts'
import { Icon } from './icons'
import { Button, Panel, Seg } from './kit'
import { errText, type PackCtx } from './PackMode'
import { PackPreview } from './PackPreview'

type View = 'now' | 'prev' | 'both'
const MAX = 300

export function PackRefine({ ctx }: { ctx: PackCtx }) {
  const { pack, health } = ctx
  const [view, setView] = useState<View>('now')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [stage, setStage] = useState('')
  const [fail, setFail] = useState<string | null>(null)
  const [ref, setRef] = useState<number | null>(null)
  if (!pack) return <main className="k-main pk-main"><p className="pk-empty-s">{t('pk.noPack')}</p></main>

  const cur = adoptedVersion(pack)
  const vers = [...pack.versions].sort((a, b) => b.n - a.n)
  const prev = pack.versions.find((v) => v.n === (ref ?? cur.n - 1)) ?? null
  const canEdit = !!pack.runId && !!health && health.agents.claude && health.blender && health.harness && health.sandbox !== false
  const lockWhy = !pack.runId ? t('pk.edit.noRun') : health === undefined ? t('pk.aiCheck') : t('pk.aiNeed')
  const examples = [t('pk.ex1'), t('pk.ex2'), t('pk.ex3')]

  // 같은 AI 작업에 이어서 한 회차만 돌린다. 새로 생긴 회차가 새 버전이 되어 바로 채택된다
  const send = async () => {
    const note = text.trim()
    if (!note || busy || !pack.runId) return
    setBusy(true)
    setFail(null)
    try {
      const run = await getRun(pack.runId)
      if (!run) throw new Error('norun')
      const known = new Set(pack.versions.map((v) => v.url))
      const { id } = await startModel({ agent: 'claude', kind: 'char', method: run.method, model: '', prompt: run.prompt, sheet: run.sheet, rounds: 1, note, existingIds: [], runId: pack.runId })
      const job = await waitJob(id, (s) => setStage(s))
      if (job.status === 'error') throw new Error(job.error ?? 'error')
      const after = await getRun(pack.runId)
      const round = after?.rounds.filter((r) => !known.has(r.glb)).at(-1)
      if (!round) throw new Error('nomodel')
      ctx.update((p) => addVersion(p, { url: round.glb, note, at: Date.now() }))
      setText('')
      setView('now')
      setRef(null)
    } catch (e) {
      setFail(errText(e instanceof Error ? e.message : String(e)))
    } finally {
      setBusy(false)
      setStage('')
    }
  }

  const nextN = Math.max(...pack.versions.map((v) => v.n)) + 1

  return (
    <main className="k-main pk-main">
      <aside className="k-left">
        <Panel title={t('pk.vers')} icon="layers" count={pack.versions.length}>
          <div className="k-pb pk-list">
            {vers.map((v) => (
              <div key={v.n} className={`pk-ver ${v.n === cur.n ? 'is-on' : ''}`}>
                <button type="button" className="pk-ver-b" onClick={() => { setRef(v.n === cur.n ? null : v.n); setView(v.n === cur.n ? 'now' : 'both') }}>
                  <b className="k-m">v{v.n}</b>
                  <span>{v.note || t('pk.v1')}</span>
                  {v.n === cur.n && <span className="k-chip is-ok">{t('pk.adoptChip')}</span>}
                </button>
                {v.n !== cur.n && (
                  <Button small onClick={() => { ctx.update((p) => adopt(p, v.n)); setRef(null); setView('now') }}>
                    {t('pk.adoptN', { n: v.n })}
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Panel>
      </aside>

      <section className="pk-center">
        <div className="pk-viewbar">
          <Seg<View> label={t('pk.view')} value={view} onChange={setView} small options={[{ value: 'now', label: t('pk.view.now') }, { value: 'prev', label: t('pk.view.prev'), icon: 'undo' }, { value: 'both', label: t('pk.view.both') }]} />
          <span className="k-m pk-vlabel">{view === 'prev' && prev ? `v${prev.n}` : `v${cur.n}`}</span>
        </div>
        <div className={`pk-views is-${view}`}>
          {view !== 'prev' && (
            <figure>
              <PackPreview url={ctx.versionUrl(cur)} label={`v${cur.n}`} />
              <figcaption>{t('pk.view.nowCap', { n: cur.n })}</figcaption>
            </figure>
          )}
          {view !== 'now' && (
            <figure>
              {prev ? <PackPreview url={ctx.versionUrl(prev)} label={`v${prev.n}`} /> : <div className="pk-vp pk-vp-empty">{t('pk.noPrev')}</div>}
              <figcaption>{prev ? t('pk.view.prevCap', { n: prev.n }) : ''}</figcaption>
            </figure>
          )}
        </div>
      </section>

      <aside className="k-right">
        <Panel title={t('pk.chat')} icon="edit">
          <div className="k-pb pk-chat">
            {!canEdit && (
              <div className="pk-card">
                <b>{t('pk.edit.locked')}</b>
                <p>{lockWhy}</p>
              </div>
            )}
            <div className="pk-ex" aria-label={t('pk.exLabel')}>
              {examples.map((e) => (
                <button key={e} type="button" className="k-chip" disabled={!canEdit || busy} onClick={() => setText(e)}>{e}</button>
              ))}
            </div>
            <textarea className="k-input" rows={5} maxLength={MAX} value={text} disabled={!canEdit || busy} placeholder={t('pk.chatPh')} aria-label={t('pk.chat')} onChange={(e) => setText(e.target.value)} />
            <div className="pk-count k-m">{text.length} / {MAX}</div>
            {busy && (
              <div className="pk-prog" role="status">
                <span>{t('pk.making', { n: nextN })}</span>
                {stage && <small>{stage}</small>}
              </div>
            )}
            {fail && (
              <div className="pk-card is-fail" role="alert">
                <b>{t('pk.failTitle')}</b>
                <p>{fail}</p>
                <div className="pk-row">
                  <Button small onClick={() => void send()} disabled={!text.trim() || busy}>{t('pk.retry')}</Button>
                  <Button small variant="ghost" onClick={() => setFail(null)}>{t('pk.editText')}</Button>
                </div>
              </div>
            )}
            <Button variant="primary" block icon="spark" disabled={!canEdit || busy || !text.trim()} onClick={() => void send()} data-testid="pk-send">
              {busy ? t('pk.making', { n: nextN }) : t('pk.send')}
            </Button>
            <small className="pk-hint"><Icon name="info" size="xs" /> {t('pk.autoAdopt')}</small>
          </div>
        </Panel>
      </aside>
    </main>
  )
}
