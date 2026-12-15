import { useEffect, useMemo, useState } from 'react'
import { t } from '../i18n'
import { adoptedVersion, cellOf, counts, usableIds } from '../lib/pack.ts'
import { buildZip, zipFile, zipPlan, type ZipRange } from '../lib/packZip.ts'
import { cleanPrefix } from '../lib/sticker.ts'
import { allOk } from '../lib/webp.ts'
import { Button, Panel, Seg } from './kit'
import type { PackCtx } from './PackMode'
import { PackPreview } from './PackPreview'
import { checkFile, loadSticker, useSticker } from './stickerFiles'

const EXAMPLES = ['hochi', 'mochi', 'bori']

export function PackGet({ ctx }: { ctx: PackCtx }) {
  const { pack, preset } = ctx
  const order = useMemo(() => preset?.emotions.map((e) => e.id) ?? [], [preset])
  const [range, setRange] = useState<ZipRange>('all')
  const [prefix, setPrefix] = useState(pack?.prefix ?? '')
  const [busy, setBusy] = useState(false)
  const [bad, setBad] = useState<string[]>([])
  const [done, setDone] = useState(false)
  const [pick, setPick] = useState<string | null>(null)
  const [spec, setSpec] = useState<{ ok: number; n: number } | null>(null)
  const ids = pack ? usableIds(pack, order) : []
  const cur = pick && ids.includes(pick) ? pick : ids[0] ?? null
  const view = useSticker(pack?.id ?? '', cur, 'still', pack && cur ? cellOf(pack, cur) : undefined)
  const sig = pack ? ids.map((id) => `${id}:${cellOf(pack, id).at}`).join() : ''

  // 규격 점검: 팩에 들어갈 칸의 움직임 파일을 모두 읽어 센다
  useEffect(() => {
    if (!pack || !ids.length) {
      setSpec(null)
      return
    }
    let live = true
    void Promise.all(ids.map((id) => loadSticker(pack.id, id, 'motion', cellOf(pack, id)).then((f) => { const c = checkFile(f); return !!c && allOk(c) }, () => false))).then((r) => live && setSpec({ ok: r.filter(Boolean).length, n: r.length }))
    return () => {
      live = false
    }
    // sig 가 칸 내용의 바뀜을 나타낸다
  }, [sig])

  if (!pack) return <main className="k-main pk-main"><p className="pk-empty-s">{t('pk.noPack')}</p></main>

  const c = counts(pack, order)
  const missing = order.filter((id) => pack.chosen.includes(id) && !ids.includes(id))
  const skipped = c.stale + c.skipped
  const pre = cleanPrefix(prefix)
  const adopted = adoptedVersion(pack)
  const label = (id: string) => preset?.emotions.find((e) => e.id === id)?.label ?? id
  const plan = zipPlan(pack, order, range, pre)

  const bundle = async () => {
    setBusy(true)
    setBad([])
    setDone(false)
    const files: Record<string, Uint8Array> = {}
    const miss: string[] = []
    for (const it of plan) {
      try {
        const f = await loadSticker(pack.id, it.id, it.kind, cellOf(pack, it.id))
        files[it.name] = f.bytes
      } catch {
        miss.push(it.name)
      }
    }
    if (miss.length) {
      setBad(miss)
    } else {
      const blob = new Blob([buildZip(files) as BlobPart], { type: 'application/zip' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = zipFile(pack, order, pre)
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      setDone(true)
    }
    setBusy(false)
  }

  return (
    <main className="k-main pk-main">
      <aside className="k-left">
        <Panel title={t('pk.adoptedModel')} icon="cube">
          <div className="k-pb pk-side">
            <PackPreview url={ctx.versionUrl(adopted)} label={pack.char.name} />
            <div className="pk-card">
              <b>{pack.char.name}</b>
              <small className="k-m">v{adopted.n}</small>
            </div>
            <div className="pk-card">
              <b>{t('pk.spec')}</b>
              <ul className="pk-checks">
                <li className={spec && spec.ok === spec.n ? 'is-ok' : spec ? 'is-bad' : ''}>{spec ? t('pk.spec.pass', { a: spec.ok, n: spec.n }) : t('pk.checking')}</li>
                <li className="is-ok">{t('pk.spec.rule')}</li>
              </ul>
            </div>
            <Button small variant="ghost" onClick={() => ctx.go(4)}>{t('pk.backSticker')}</Button>
          </div>
        </Panel>
      </aside>

      <section className="pk-center">
        <div className="pk-grid is-pack six" role="list">
          {order.filter((id) => pack.chosen.includes(id)).map((id) => {
            const ok = ids.includes(id)
            return ok ? (
              <GetCell key={id} ctx={ctx} id={id} label={label(id)} on={cur === id} onPick={() => setPick(id)} />
            ) : (
              <div key={id} role="listitem" className="pk-cell is-empty"><b>{label(id)}</b><small>{t('pk.emptyCell')}</small></div>
            )
          })}
        </div>
        {missing.length > 0 && (
          <div className="pk-card is-warn" role="status">
            <p>{t('pk.missing', { n: missing.length, f: c.failed, i: c.idle, s: skipped })}</p>
            <Button small onClick={() => ctx.go(4)}>{t('pk.goDraw', { n: missing.length })}</Button>
          </div>
        )}
        {view && view !== 'error' && (
          <div className="pk-chat-prev is-big" aria-label={t('pk.chatSize')}>
            <div className="is-light"><img src={view.url} width={124} height={124} alt="" /></div>
            <div className="is-dark"><img src={view.url} width={124} height={124} alt="" /></div>
          </div>
        )}
      </section>

      <aside className="k-right">
        <Panel title={t('pk.receive')} icon="download">
          <div className="k-pb pk-side">
            <label className="k-field">
              <span className="k-label">{t('pk.prefix')}</span>
              <input className="k-input" value={prefix} maxLength={24} placeholder={EXAMPLES[0]} onChange={(e) => setPrefix(e.target.value)} />
            </label>
            <small className="pk-hint">{t('pk.prefixHint', { ex: EXAMPLES.join(', '), s: pre })}</small>
            <Seg<ZipRange> label={t('pk.range')} value={range} onChange={setRange} options={[{ value: 'all', label: t('pk.r.all') }, { value: 'motion', label: t('pk.r.motion') }, { value: 'still', label: t('pk.r.still') }]} />
            <Button variant="fire" className="is-ready" block icon="download" disabled={busy || ids.length === 0} onClick={() => void bundle()} data-testid="pk-zip">
              {busy ? t('pk.zipping') : t('pk.zip', { n: ids.length })}
            </Button>
            <small className="k-m pk-hint">{zipFile(pack, order, pre)}</small>
            {done && <small className="pk-ok" role="status">{t('pk.zipDone')}</small>}
            {bad.length > 0 && (
              <div className="pk-card is-fail" role="alert">
                <b>{t('pk.zipFail')}</b>
                <ul className="pk-redo">{bad.map((b) => <li key={b} className="k-m">{b}</li>)}</ul>
                <p>{t('pk.zipAlt')}</p>
                <Button small onClick={() => void bundle()}>{t('pk.zipAgain')}</Button>
              </div>
            )}
            <div className="pk-card">
              <b>{t('pk.share')}</b>
              <p>{t('pk.shareNote')}</p>
              <Button small variant="ghost" icon="link" onClick={ctx.share}>{t('pk.copyScene')}</Button>
            </div>
          </div>
        </Panel>
      </aside>
    </main>
  )
}

function GetCell({ ctx, id, label, on, onPick }: { ctx: PackCtx; id: string; label: string; on: boolean; onPick: () => void }) {
  const cell = cellOf(ctx.pack!, id)
  const f = useSticker(ctx.pack!.id, id, 'still', cell)
  return (
    <div role="listitem" className={`pk-cell is-done ${on ? 'is-cur' : ''}`}>
      <button type="button" className="pk-cell-b" onClick={onPick} aria-pressed={on}>
        {f && f !== 'error' ? <img className="pk-th" src={f.url} alt="" /> : <span className="pk-th is-wait" />}
        <b>{label}</b>
        <small className="k-m">{cell.kb} KB</small>
      </button>
    </div>
  )
}
