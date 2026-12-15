import { useEffect, useState } from 'react'
import { t } from '../i18n'
import { fetchPresetFile, listPresetFiles } from '../lib/bridge.ts'
import { LIMITS, firstThree, poseIssues, type Emotion, type Pose } from '../lib/emotions.ts'
import { cellOf, cellView, setTweak, toggleChosen, withTweak, type Pack } from '../lib/pack.ts'
import { hasProp, PROP_KINDS, RENDER } from '../lib/sticker.ts'
import { Button, Panel } from './kit'
import { useBones } from './PackPreview'
import type { PackCtx } from './PackMode'

type Filter = 'all' | 'idle' | 'done' | 'off'

const state = (p: Pack, id: string): Filter => {
  if (!p.chosen.includes(id)) return 'off'
  const v = cellView(p, id)
  return v === 'done' || v === 'stale' ? 'done' : 'idle'
}

const POSE_KEYS: { k: keyof Pose; label: 'pk.armL' | 'pk.armR' | 'pk.head'; max: number; lim: number }[] = [
  { k: 'armL', label: 'pk.armL', max: 180, lim: LIMITS.arm },
  { k: 'armR', label: 'pk.armR', max: 180, lim: LIMITS.arm },
  { k: 'head', label: 'pk.head', max: 90, lim: LIMITS.head },
]

export function PackEmotion({ ctx }: { ctx: PackCtx }) {
  const { pack, preset, health } = ctx
  const [filter, setFilter] = useState<Filter>('all')
  const [focus, setFocus] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const [files, setFiles] = useState<string[] | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const adopted = pack ? pack.versions.find((v) => v.n === pack.adopted) : undefined
  const bones = useBones(adopted ? ctx.versionUrl(adopted) : undefined, preset?.roles)

  useEffect(() => {
    if (!menu) return
    let live = true
    void listPresetFiles().then((r) => live && setFiles(r?.files ?? []))
    return () => {
      live = false
    }
  }, [menu])

  if (!pack) return <main className="k-main pk-main"><p className="pk-empty-s">{t('pk.noPack')}</p></main>

  const load = async (name: string, read: () => Promise<string>) => {
    try {
      const r = ctx.loadPreset(name, await read())
      setLoadErr(r.ok ? null : t(`pk.pe.${r.error.code}`, { d: r.error.detail ?? '' }))
      if (r.ok) setMenu(false)
    } catch {
      setLoadErr(t('pk.pe.read'))
    }
  }

  const emotions = preset?.emotions ?? []
  const shown = emotions.filter((e) => filter === 'all' || state(pack, e.id) === filter)
  const sel: Emotion | undefined = emotions.find((e) => e.id === focus) ?? emotions[0]
  const eff = sel ? withTweak(pack, sel) : undefined
  const bad = eff ? poseIssues(eff.pose) : []
  const chosenAll = (ids: string[]) => ctx.update((p) => ({ ...p, chosen: emotions.map((e) => e.id).filter((id) => ids.includes(id)), updated: Date.now() }))
  const aiOn = !!health && (health.agents.claude || health.agents.codex)

  const setPose = (k: keyof Pose, v: number) => sel && ctx.update((p) => setTweak(p, sel.id, { pose: { [k]: v } }))
  const fixPose = () => sel && ctx.update((p) => setTweak(p, sel.id, { pose: Object.fromEntries(bad.map((k) => [k, 0])) }))

  return (
    <main className="k-main pk-main">
      <aside className="k-left">
        <Panel title={t('pk.preset')} icon="sliders">
          <div className="k-pb pk-side">
            {preset ? (
              <div className="pk-card">
                <b>{preset.name}</b>
                <small className="k-m">{ctx.presetFile}</small>
                <small>{t('pk.presetCount', { n: emotions.length })}</small>
              </div>
            ) : (
              <div className="pk-card is-dash">
                <b>{t('pk.noPreset')}</b>
                <p>{t('pk.noPresetHint')}</p>
              </div>
            )}
            <Button small onClick={() => setMenu((m) => !m)} aria-expanded={menu} data-testid="pk-preset-load">{t('pk.loadOther')}</Button>
            {menu && (
              <div className="pk-menu">
                {files === null && <small>{t('pk.checking')}</small>}
                {files?.length === 0 && <small>{t('pk.noPresetFiles')}</small>}
                {files?.map((f) => (
                  <button key={f} type="button" onClick={() => void load(f, () => fetchPresetFile(f))}>{f}</button>
                ))}
                <label className="pk-filebtn">
                  {t('pk.pickJson')}
                  <input type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void load(f.name, () => f.text()) }} />
                </label>
              </div>
            )}
            {(loadErr || ctx.presetError) && <small className="pk-bad" role="alert">{loadErr ?? (ctx.presetError ? t(`pk.pe.${ctx.presetError}`, { d: '' }) : '')}</small>}
            <div className="pk-card">
              <b>{t('pk.shoot')}</b>
              <dl className="pk-roles">
                <div><dt>{t('pk.shoot.cam')}</dt><dd>{t('pk.shoot.front')}</dd></div>
                <div><dt>{t('pk.shoot.light')}</dt><dd>{t('pk.shoot.soft')}</dd></div>
                <div><dt>{t('pk.shoot.size')}</dt><dd className="k-m">{RENDER.size}px</dd></div>
              </dl>
              <small>{t('pk.shoot.fixed')}</small>
            </div>
          </div>
        </Panel>
      </aside>

      <section className="pk-center">
        <div className="pk-viewbar">
          <div className="k-seg" role="tablist" aria-label={t('pk.filter')}>
            {(['all', 'idle', 'done', 'off'] as Filter[]).map((f) => (
              <button key={f} type="button" role="tab" aria-selected={filter === f} className={filter === f ? 'is-on' : ''} onClick={() => setFilter(f)}>
                {t(`pk.f.${f}`)}
              </button>
            ))}
          </div>
          <span className="pk-bulk">
            <Button small variant="ghost" disabled={!preset} onClick={() => chosenAll(emotions.map((e) => e.id))}>{t('pk.all')}</Button>
            <Button small variant="ghost" disabled={!preset} onClick={() => chosenAll(firstThree(emotions))}>{t('pk.first3')}</Button>
            <Button small variant="ghost" disabled={!preset} onClick={() => chosenAll([])}>{t('pk.none')}</Button>
          </span>
        </div>
        {preset ? (
          <div className="pk-grid" role="list">
            {shown.map((e) => {
              const st = state(pack, e.id)
              const eff2 = withTweak(pack, e)
              const v = cellView(pack, e.id)
              return (
                <div key={e.id} role="listitem" className={`pk-emo is-${st} ${sel?.id === e.id ? 'is-cur' : ''}`}>
                  <button type="button" className="pk-emo-pick" aria-pressed={pack.chosen.includes(e.id)} aria-label={t('pk.togglePick', { name: e.label })} onClick={() => ctx.update((p) => toggleChosen(p, e.id))} />
                  <button type="button" className="pk-emo-body" onClick={() => setFocus(e.id)}>
                    <span className="k-m">{e.id}</span>
                    <b>{e.label}</b>
                    <span className={`pk-prop ${eff2.prop && !hasProp(eff2.prop) ? 'is-need' : ''}`}>
                      {eff2.prop ? (hasProp(eff2.prop) ? eff2.prop : t('pk.propNeed')) : t('pk.propNone')}
                    </span>
                    <small>{st === 'off' ? t('pk.s.off') : v === 'done' || v === 'stale' ? t('pk.s.done') : t('pk.s.chosen')}{cellOf(pack, e.id).flag ? ` · ${t('pk.s.redo')}` : ''}</small>
                  </button>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="pk-grid is-empty" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => <div key={i} className="pk-emo is-dash" />)}
            <p className="pk-empty-c">{t('pk.noPresetHint')}</p>
          </div>
        )}
        <ul className="pk-legend">
          <li><i className="is-chosen" />{t('pk.s.chosen')}</li>
          <li><i className="is-done" />{t('pk.s.done')}</li>
          <li><i className="is-off" />{t('pk.s.off')}</li>
        </ul>
      </section>

      <aside className="k-right">
        <Panel title={sel ? `${sel.label}` : t('pk.pose')} icon="hand" right={sel ? <span className="k-m">{sel.id}</span> : undefined}>
          <div className="k-pb pk-side">
            {!sel || !eff ? (
              <p className="pk-empty-s">{t('pk.pickEmotion')}</p>
            ) : (
              <>
                {!bones.ok && bones.state === 'ready' && <small className="pk-hint">{t('pk.skelNone')}</small>}
                {POSE_KEYS.map(({ k, label, max, lim }) => (
                  <label key={k} className="pk-slider">
                    <span>{t(label)}<b className="k-m">{eff.pose[k]}°</b></span>
                    <input
                      type="range"
                      min={-max}
                      max={max}
                      value={eff.pose[k]}
                      style={{ ['--lim' as string]: `${(lim / max) * 50}%` }}
                      className={bad.includes(k) ? 'is-out' : ''}
                      onChange={(e) => setPose(k, Number(e.target.value))}
                    />
                  </label>
                ))}
                {bad.length > 0 && (
                  <div className="pk-card is-warn" role="alert">
                    <p>{t('pk.outRange', { a: LIMITS.arm, h: LIMITS.head })}</p>
                    <Button small onClick={fixPose}>{t('pk.toDefault')}</Button>
                  </div>
                )}
                <div className="pk-block">
                  <span className="k-label">{t('pk.face')}</span>
                  <div className="pk-chips">
                    {Object.keys(preset?.faces ?? {}).map((f) => (
                      <button key={f} type="button" className={`k-chip ${eff.face === f ? 'is-solid' : ''}`} aria-pressed={eff.face === f} onClick={() => ctx.update((p) => setTweak(p, sel.id, { face: f }))}>{f}</button>
                    ))}
                  </div>
                </div>
                <div className="pk-block">
                  <span className="k-label">{t('pk.prop')}</span>
                  <div className="pk-chips">
                    <button type="button" className={`k-chip ${eff.prop === null ? 'is-solid' : ''}`} aria-pressed={eff.prop === null} onClick={() => ctx.update((p) => setTweak(p, sel.id, { prop: null }))}>{t('pk.propNone')}</button>
                    {PROP_KINDS.map((k) => (
                      <button key={k} type="button" className={`k-chip ${eff.prop === k ? 'is-solid' : ''}`} aria-pressed={eff.prop === k} onClick={() => ctx.update((p) => setTweak(p, sel.id, { prop: k }))}>{k}</button>
                    ))}
                    <button type="button" className="k-chip pk-dashed" disabled={!aiOn} onClick={ctx.toBench} title={aiOn ? undefined : t('pk.aiNeed')}>{t('pk.makeProp')}</button>
                  </div>
                </div>
                <Button small variant="ghost" disabled={!pack.tweaks?.[sel.id]} onClick={() => ctx.update((p) => setTweak(p, sel.id, {}, true))}>{t('pk.resetEmo')}</Button>
              </>
            )}
          </div>
        </Panel>
      </aside>
    </main>
  )
}
