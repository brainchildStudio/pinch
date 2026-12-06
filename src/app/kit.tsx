// 킬른 앱 공통 React 부품. 스타일은 kit.css. 클래스만 써도 되는 것은 부품을 만들지 않는다.
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { getLang, setLang, t, useLang } from '../i18n'
import { Icon, type IconName } from './icons'

type Sev = 'err' | 'warn' | 'ok'

/** 심각도 점. 점수에서 색을 고를 때는 sevOfScore */
export const Dot = ({ sev, ring }: { sev?: Sev; ring?: boolean }) => <i className={`k-dot ${sev ? `is-${sev}` : ''} ${ring ? 'is-ring' : ''}`} />

/** 100 점은 ok, 70 점 이상은 warn, 그 아래는 err */
export const sevOfScore = (score: number): Sev => (score >= 100 ? 'ok' : score >= 70 ? 'warn' : 'err')

interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'secondary' | 'primary' | 'ghost' | 'fire' | 'danger'
  small?: boolean
  block?: boolean
  icon?: IconName
}

/** variant: primary 는 흰 주 버튼, fire 는 내보내기(블루) 전용 */
export function Button({ variant = 'secondary', small, block, icon, className = '', type = 'button', children, ...rest }: BtnProps) {
  const cls = ['k-btn', variant !== 'secondary' && `is-${variant}`, small && 'is-sm', block && 'is-block', className].filter(Boolean).join(' ')
  return (
    <button type={type} className={cls} {...rest}>
      {icon && <Icon name={icon} size="s" />}
      {children}
    </button>
  )
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`k-switch ${on ? 'is-on' : ''}`} onClick={() => onChange(!on)} />
}

export function Seg<T extends string | number>({ value, options, onChange, label, small }: { value: T; options: { value: T; label: ReactNode; icon?: IconName }[]; onChange: (v: T) => void; label: string; small?: boolean }) {
  return (
    <div className={`k-seg ${small ? 'is-sm' : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" className={o.value === value ? 'is-on' : ''} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.icon && <Icon name={o.icon} />}
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Panel({ title, icon, count, right, children, className = '' }: { title: string; icon?: IconName; count?: ReactNode; right?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <section className={`k-panel ${className}`}>
      <div className="k-ph">
        {icon && <Icon name={icon} />}
        <h2>{title}</h2>
        {count !== undefined && <span className="k-c k-m">{count}</span>}
        {right && <div className="k-r">{right}</div>}
      </div>
      {children}
    </section>
  )
}

/** 바닥 상태 막대. 왼쪽은 children, 오른쪽은 right. 칸 사이에는 <StatusSep /> */
export function StatusBar({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <footer className="k-status" role="status">
      {children}
      <div className="k-rt">
        {right}
        <LangToggle />
      </div>
    </footer>
  )
}
export const StatusItem = ({ icon, dot, children }: { icon?: IconName; dot?: Sev; children: ReactNode }) => (
  <span className="k-it">
    {icon && <Icon name={icon} />}
    {dot && <Dot sev={dot} />}
    {children}
  </span>
)
export const StatusSep = () => <i className="k-sp" />

/** 바닥 막대 오른쪽 끝의 EN / KO 전환 */
function LangToggle() {
  useLang()
  const cur = getLang()
  return (
    <span className="k-lang" role="group" aria-label={t('lang.label')}>
      {(['en', 'ko'] as const).map((l) => (
        <button key={l} type="button" lang={l} className={cur === l ? 'is-on' : ''} aria-pressed={cur === l} onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </span>
  )
}
