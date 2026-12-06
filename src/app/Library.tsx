// 보관함(왼쪽), 버전 목록(오른쪽 탭), 세트 잠금(속성 맨 위). 데이터와 동작은 Pinch.tsx 가 쥐고 여기는 그리기만 한다.
import { useState } from 'react'
import { t } from '../i18n'
import type { PresetStore } from '../lib/presets.ts'
import { filterLib, type LibFilter, type LibItem, type LibKind, type Snap } from '../lib/snaps.ts'
import { Icon } from './icons'
import { Button } from './kit'
import { Sec } from './Wk3Parts'

const KIND_LABEL: Record<LibKind, () => string> = { icon: () => t('lib.kind.icon'), candidate: () => t('lib.kind.candidate'), scene: () => t('lib.kind.scene') }

const when = (at: number) => {
  const d = new Date(at)
  const today = new Date().toDateString() === d.toDateString()
  const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return today ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`
}

export interface LibraryProps {
  items: LibItem[]
  activeKey: string | null
  offline: boolean
  onOpen: (i: LibItem) => void
  onRename: (i: LibItem, name: string) => void
  onDelete: (i: LibItem) => void
  onSave: () => void
  canSave: boolean
}

export function LibraryPane({ items, activeKey, offline, onOpen, onRename, onDelete, onSave, canSave }: LibraryProps) {
  const [f, setF] = useState<LibFilter>({ q: '', kind: 'all', finish: 'all', range: 'all' })
  const [renaming, setRenaming] = useState<string | null>(null)
  const [ask, setAsk] = useState<string | null>(null)
  const shown = filterLib(items, f, Date.now())
  return (
    <div className="k3-lib" data-testid="library">
      <label className="k3-search">
        <Icon name="search" />
        <input type="search" placeholder={t('lib.search')} aria-label={t('lib.search')} value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} data-testid="lib-search" />
      </label>
      <div className="k3-seg k3-lib-kinds" role="group" aria-label={t('lib.kindLabel')}>
        {(['all', 'icon', 'candidate', 'scene'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={f.kind === k} className={f.kind === k ? 'is-on' : ''} onClick={() => setF({ ...f, kind: k })} data-testid={`lib-kind-${k}`}>
            {t(`lib.kind.${k}`)}
          </button>
        ))}
      </div>
      <div className="k3-lib-sel">
        <select className="k-input" aria-label={t('lib.finishLabel')} value={f.finish} onChange={(e) => setF({ ...f, finish: e.target.value as LibFilter['finish'] })} data-testid="lib-finish">
          <option value="all">{t('lib.finishAll')}</option>
          <option value="clay">{t('fin.clay')}</option>
          <option value="gloss">{t('fin.gloss')}</option>
          <option value="glass">{t('fin.glass')}</option>
        </select>
        <select className="k-input" aria-label={t('lib.rangeLabel')} value={f.range} onChange={(e) => setF({ ...f, range: e.target.value as LibFilter['range'] })} data-testid="lib-range">
          <option value="all">{t('lib.range.all')}</option>
          <option value="day">{t('lib.range.day')}</option>
          <option value="week">{t('lib.range.week')}</option>
        </select>
      </div>
      <div className="k3-lib-save">
        <Button small icon="save" block disabled={!canSave} onClick={onSave} data-testid="lib-save">
          {t('lib.saveScene')}
        </Button>
      </div>
      {shown.length === 0 ? (
        <div className="k3-aempty">
          <b>{items.length ? t('lib.noMatch') : t('lib.empty')}</b>
          {!items.length && <p>{t('lib.emptyBody')}</p>}
        </div>
      ) : (
        <ul className="k3-alist" aria-label={t('lib.list')} data-testid="lib-list">
          {shown.map((it) => (
            <li key={it.key} className={`k3-as ${activeKey === it.key ? 'is-on' : ''}`} data-lib={it.key}>
              {renaming === it.key ? (
                <input
                  className="k3-ren k-input"
                  defaultValue={it.name}
                  aria-label={t('p.rename')}
                  data-lib-rename-input={it.key}
                  autoFocus
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={(e) => {
                    setRenaming(null)
                    onRename(it, e.currentTarget.value)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                    if (e.key === 'Escape') {
                      e.currentTarget.value = it.name
                      e.currentTarget.blur()
                    }
                  }}
                />
              ) : (
                <button type="button" className="k3-pick" onClick={() => onOpen(it)} data-lib-open={it.key}>
                  <span className="k3-tl">{it.thumb ? <img src={it.thumb} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <Icon name="cube" />}</span>
                  <span className="k3-an" onDoubleClick={() => setRenaming(it.key)}>{it.name}</span>
                  <i className="k3-dev">{KIND_LABEL[it.kind]()}</i>
                </button>
              )}
              <button type="button" className="k3-del" data-lib-rename={it.key} aria-label={t('lib.rename', { name: it.name })} title={t('p.rename')} onClick={() => setRenaming(it.key)}>
                <Icon name="edit" size="xs" />
              </button>
              {ask === it.key ? (
                <button
                  type="button"
                  className="k3-del is-ask"
                  data-lib-delete={it.key}
                  autoFocus
                  onBlur={() => setAsk(null)}
                  onClick={() => {
                    setAsk(null)
                    onDelete(it)
                  }}
                >
                  {t('lib.confirm')}
                </button>
              ) : (
                <button type="button" className="k3-del" data-lib-delete-ask={it.key} aria-label={t('lib.delete', { name: it.name })} title={t('st.remove')} onClick={() => setAsk(it.key)}>
                  <Icon name="close" size="xs" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {offline && <p className="k3-hint k3-lib-off">{t('lib.offline')}</p>}
    </div>
  )
}

export function VersionsPane({ versions, onRestore, onUndoAi, canUndoAi }: { versions: Snap[]; onRestore: (v: Snap, which: 'after' | 'before') => void; onUndoAi: () => void; canUndoAi: boolean }) {
  return (
    <div className="k3-ver" data-testid="versions">
      <p className="k3-hint">{t('ver.hint')}</p>
      <Button block icon="undo" disabled={!canUndoAi} onClick={onUndoAi} data-testid="undo-ai-panel">
        {t('ver.undoAi')}
      </Button>
      {versions.length === 0 ? (
        <div className="k3-aempty">
          <b>{t('ver.empty')}</b>
          <p>{t('ver.emptyBody')}</p>
        </div>
      ) : (
        <ul className="k3-vlist" aria-label={t('ver.list')} data-testid="ver-list">
          {versions.map((v) => (
            <li key={v.id} className="k3-vrow" data-ver={v.source}>
              <span className="k3-tl">{v.thumb ? <img src={v.thumb} alt="" /> : <Icon name="cube" />}</span>
              <span className="k3-vtx">
                <b>{v.label}</b>
                <small className="k-m">
                  {when(v.at)} <i className={`k3-dev ${v.source === 'ai' ? 'is-ai' : ''}`}>{v.source === 'ai' ? t('ver.ai') : t('ver.manual')}</i>
                </small>
              </span>
              <span className="k3-vbtn">
                {v.before && (
                  <Button small variant="ghost" onClick={() => onRestore(v, 'before')} data-ver-before={v.id}>
                    {t('ver.before')}
                  </Button>
                )}
                <Button small variant="ghost" onClick={() => onRestore(v, 'after')} data-ver-restore={v.id}>
                  {t('ver.restore')}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export interface SetLockProps {
  store: PresetStore
  onPick: (id: string | null) => void
  onSave: (name: string) => void
  onUpdate: () => void
  onLock: (on: boolean) => void
  onDelete: () => void
}

export function SetLock({ store, onPick, onSave, onUpdate, onLock, onDelete }: SetLockProps) {
  const [name, setName] = useState('')
  const [ask, setAsk] = useState(false)
  const cur = store.list.find((p) => p.id === store.active)
  return (
    <Sec title={t('set.title')} icon="lock" right={store.locked ? <span className="k-chip k3-lockchip" data-testid="lock-chip">{t('set.locked')}</span> : undefined} target="setlock">
      <div className={`k3-setlock ${store.locked ? 'is-locked' : ''}`} data-testid="setlock" data-locked={store.locked ? '1' : '0'}>
        <select className="k-input" aria-label={t('set.pick')} value={store.active ?? ''} disabled={store.locked} onChange={(e) => onPick(e.target.value || null)} data-testid="preset-select">
          <option value="">{t('set.none')}</option>
          {store.list.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <Button small variant={store.locked ? 'primary' : 'secondary'} icon="lock" disabled={!cur} onClick={() => onLock(!store.locked)} data-testid="preset-lock">
          {store.locked ? t('set.unlock') : t('set.lock')}
        </Button>
        {store.locked && cur ? (
          <p className="k3-hint">{t('set.lockedNote', { name: cur.name })}</p>
        ) : (
          <>
            <p className="k3-hint">{t('set.hint')}</p>
            <div className="k3-setsave">
              <input className="k-input" value={name} placeholder={t('set.name')} aria-label={t('set.name')} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (onSave(name), setName(''))} data-testid="preset-name" />
              <Button small onClick={() => (onSave(name), setName(''))} data-testid="preset-save">
                {t('set.save')}
              </Button>
            </div>
            {cur && (
              <div className="k3-setrow">
                <Button small variant="ghost" onClick={onUpdate} data-testid="preset-update">
                  {t('set.update')}
                </Button>
                {ask ? (
                  <Button small variant="danger" autoFocus onBlur={() => setAsk(false)} onClick={() => (setAsk(false), onDelete())} data-testid="preset-delete-ok">
                    {t('lib.confirm')}
                  </Button>
                ) : (
                  <Button small variant="ghost" onClick={() => setAsk(true)} data-testid="preset-delete">
                    {t('set.delete')}
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Sec>
  )
}
