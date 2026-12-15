import { useState } from 'react'
import { t } from '../i18n'
import { cellOf, cellView, counts, firstDone, pendingIds, redrawIds, setCell, type Pack } from '../lib/pack.ts'
import { STICKER } from '../lib/sticker.ts'
import { Button, Panel, Seg } from './kit'
import { errText, type PackCtx } from './PackMode'
import { checkFile, useSticker, type Kind } from './stickerFiles'

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

function Thumb({ pack, id, view }: { pack: Pack; id: string; view: string }) {
  const f = useSticker(pack.id, id, 'still', cellOf(pack, id))
  if (view === 'idle' || view === 'running') return null
  if (!f || f === 'error') return <span className="pk-th is-wait" />
  return <img className="pk-th" src={f.url} alt="" />
}

export function PackSticker({ ctx }: { ctx: PackCtx }) {
  const { pack, preset, health } = ctx
  const [pick, setPick] = useState<string | null>(null)
  const [kind, setKind] = useState<Kind>(reduced() ? 'still' : 'motion')
  const cell = pack && pick ? cellOf(pack, pick) : undefined
  const file = useSticker(pack?.id ?? '', pick, kind, cell)
  if (!pack) return <main className="k-main pk-main"><p className="pk-empty-s">{t('pk.noPack')}</p></main>

  const emotions = preset?.emotions ?? []
  const order = emotions.map((e) => e.id)
  const chosen = emotions.filter((e) => pack.chosen.includes(e.id))
  const c = counts(pack, order)
  const running = c.running > 0 || !!ctx.stage
  const toolOk = health?.sticker !== false && !!health
  const pending = pendingIds(pack, order)
  const redo = redrawIds(pack, order)
  const start = c.chosen > 0 && c.idle === c.chosen && !running
  const firstOk = firstDone(pack, emotions.filter((e) => e.first).map((e) => e.id))
  const cur = pick ?? chosen[0]?.id ?? null
  const curCell = cur ? cellOf(pack, cur) : undefined
  const curView = cur ? cellView(pack, cur) : 'idle'
  const shown = useSticker(pack.id, cur, kind, curCell)
  const f = pick ? file : shown
  const checks = f && f !== 'error' ? checkFile(f) : null
  const why = !preset ? t('pk.noPresetHint') : c.chosen === 0 ? t('pk.nothingChosen') : health === undefined ? t('pk.aiCheck') : !health ? t('pk.bridgeOff') : !toolOk ? t('pk.noTool') : null

  const mark = (id: string, patch: { flag?: boolean; skip?: boolean }) => ctx.update((p) => setCell(p, id, patch))
  const label = (id: string) => emotions.find((e) => e.id === id)?.label ?? id

  const rail = (
    <ol className="pk-rail" aria-label={t('pk.rail')}>
      <li className={firstOk || !start ? 'is-done' : 'is-now'}>{t('pk.rail1')}</li>
      <li className={start ? '' : pending.length ? 'is-now' : 'is-done'}>{t('pk.rail2', { n: pending.length })}</li>
    </ol>
  )

  if (start) {
    return (
      <main className="k-main pk-main is-single">
        <section className="pk-center pk-startbox">
          {rail}
          <div className="pk-card pk-bigcard">
            <b>{t('pk.startTitle', { n: c.chosen })}</b>
            <p>{t('pk.startHint')}</p>
            <Button variant="primary" disabled={!!why || running} onClick={() => void ctx.draw('first')} data-testid="pk-first">
              {t('pk.first3btn')}
            </Button>
            {why && <small className="pk-warn">{why}</small>}
            {ctx.drawError && <small className="pk-bad" role="alert">{errText(ctx.drawError)}</small>}
          </div>
        </section>
      </main>
    )
  }

  const main = pending.length ? { label: t('pk.restBtn', { n: pending.length }), run: () => void ctx.draw('rest') } : redo.length ? { label: t('pk.redoBtn', { n: redo.length }), run: () => void ctx.draw('redo') } : null

  return (
    <main className="k-main pk-main">
      <section className="pk-center pk-wide">
        {rail}
        <div className="pk-viewbar">
          <span className="k-m">{t('pk.count', { u: c.usable, c: c.chosen })}</span>
          {running && <span className="pk-prog" role="status">{t('pk.drawing')} {ctx.stage?.replace(/^(render|pack):/, '') ?? ''}</span>}
          {main && <Button variant="primary" small disabled={!!why || running} onClick={main.run} data-testid="pk-main">{main.label}</Button>}
        </div>
        {why && <small className="pk-warn">{why}</small>}
        {ctx.drawError && <small className="pk-bad" role="alert">{errText(ctx.drawError)}</small>}
        <div className="pk-grid is-cells" role="list">
          {chosen.map((e) => {
            const v = cellView(pack, e.id)
            const cc = cellOf(pack, e.id)
            return (
              <div key={e.id} role="listitem" className={`pk-cell is-${v} ${cur === e.id ? 'is-cur' : ''} ${cc.skip ? 'is-skip' : ''}`}>
                <button type="button" className="pk-cell-b" onClick={() => setPick(e.id)} aria-label={`${e.label} ${t(`pk.c.${v}`)}`}>
                  <Thumb pack={pack} id={e.id} view={v} />
                  {v === 'running' && <i className="pk-ring" aria-hidden="true" />}
                  <span className="k-m">{e.id}</span>
                  <b>{e.label}</b>
                  <small>
                    {v === 'done' && <i className="k-dot is-ok" />}
                    {cc.skip ? t('pk.c.skip') : t(`pk.c.${v}`)}
                    {v === 'stale' && <span className="k-chip">v{cc.model}</span>}
                    {cc.flag && v === 'done' && !cc.skip ? ` · ${t('pk.s.redo')}` : ''}
                  </small>
                </button>
                {v === 'stale' && !cc.skip && <Button small onClick={() => mark(e.id, { skip: true })}>{t('pk.exclude')}</Button>}
                {v === 'failed' && <Button small disabled={running || !!why} onClick={() => void ctx.draw([e.id])}>{t('pk.again')}</Button>}
              </div>
            )
          })}
        </div>
      </section>

      <aside className="k-right">
        <Panel title={cur ? label(cur) : t('pk.cellPrev')} icon="eye" right={cur ? <span className="k-m">{cur}</span> : undefined}>
          <div className="k-pb pk-side">
            {cur && (curView === 'done' || curView === 'stale') ? (
              <>
                <Seg<Kind> label={t('pk.kind')} small value={kind} onChange={setKind} options={[{ value: 'motion', label: t('pk.k.motion') }, { value: 'still', label: t('pk.k.still') }]} />
                <div className="pk-prev">
                  {f && f !== 'error' ? <img src={f.url} width={160} height={160} alt={label(cur)} /> : <span className="pk-th is-wait">{f === 'error' ? t('pk.fileErr') : ''}</span>}
                </div>
                {f && f !== 'error' && (
                  <div className="pk-chat-prev" aria-label={t('pk.chatSize')}>
                    <div className="is-light"><img src={f.url} width={96} height={96} alt="" /><img src={f.url} width={48} height={48} alt="" /></div>
                    <div className="is-dark"><img src={f.url} width={96} height={96} alt="" /><img src={f.url} width={48} height={48} alt="" /></div>
                  </div>
                )}
                {checks && (
                  <ul className="pk-checks">
                    <li className={checks.size ? 'is-ok' : 'is-bad'}>{t('pk.chk.size', { s: STICKER.size })}</li>
                    <li className={checks.frames ? 'is-ok' : 'is-bad'}>{t('pk.chk.frames', { n: STICKER.frames })}</li>
                    <li className={checks.times ? 'is-ok' : 'is-bad'}>{t('pk.chk.times', { ms: STICKER.ms.join('/') })}</li>
                    <li className={checks.kb ? 'is-ok' : 'is-bad'}>{t('pk.chk.kb', { k: Math.round((f && f !== 'error' ? f.bytes.length : 0) / 1024), m: STICKER.maxKb })}</li>
                    <li className={checks.loop ? 'is-ok' : 'is-bad'}>{t('pk.chk.loop')}</li>
                  </ul>
                )}
                <div className="pk-row">
                  <Button small disabled={running || !!why} onClick={() => void ctx.draw([cur])}>{t('pk.redoOne')}</Button>
                  <Button small variant={curCell?.flag ? 'primary' : 'secondary'} aria-pressed={!!curCell?.flag} onClick={() => mark(cur, { flag: !curCell?.flag })}>{t('pk.dislike')}</Button>
                </div>
                <div className="pk-block">
                  <span className="k-label">{t('pk.inPack')}</span>
                  <Seg<'use' | 'skip'> label={t('pk.inPack')} small value={curCell?.skip ? 'skip' : curView === 'stale' ? 'skip' : 'use'} onChange={(v) => curView !== 'stale' && mark(cur, { skip: v === 'skip' })} options={[{ value: 'use', label: t('pk.use') }, { value: 'skip', label: t('pk.skip') }]} />
                </div>
              </>
            ) : (
              <p className="pk-empty-s">{cur && curView === 'failed' ? `${t('pk.c.failed')}: ${curCell?.error ? errText(curCell.error) : ''}` : t('pk.cellNone')}</p>
            )}
            <div className="pk-block">
              <span className="k-label">{t('pk.redoList', { n: redo.length })}</span>
              {redo.length === 0 ? <small className="pk-hint">{t('pk.redoNone')}</small> : <ul className="pk-redo">{redo.map((id) => <li key={id}><button type="button" onClick={() => setPick(id)}>{label(id)}</button></li>)}</ul>}
            </div>
          </div>
        </Panel>
      </aside>
    </main>
  )
}
