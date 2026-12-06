import { t } from '../i18n'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { AXIS_ENDS, dragDistance, dragPan, dragRotation, lerpRotation, projectAxis, type AxisEnd } from '../lib/gizmo.ts'
import type { Rotation, SceneState } from '../lib/scene.ts'
import { Icon } from './icons'

const C = 46 // 기즈모 가운데(92 칸의 절반)
const R = 29 // 축 끝까지의 반지름
const TAP = 3 // 이만큼 안 움직이고 떼면 누름으로 본다
const MS = 240

interface Props {
  state: SceneState
  onChange: (patch: Partial<SceneState>) => void
  /** 부드럽게 넘어가는 중간 각도를 화면에만 보인다. null 이면 끝. 기록에는 마지막 값만 한 번 남는다 */
  onPreview: (rotation: Rotation | null) => void
}

/** 오른쪽 위 보기 기즈모와 그 아래 돋보기·손. 화면 위 겹침이라 내보내기 PNG 에는 찍히지 않는다 */
export function ViewGizmo({ state, onChange, onPreview }: Props) {
  const ref = useRef(state)
  ref.current = state
  const raf = useRef(0)
  const gesture = useRef<{ kind: 'rot' | 'zoom' | 'pan'; x: number; y: number; sx: number; sy: number; moved: boolean; end: string | null; cur: SceneState } | null>(null)
  const [zoomOn, setZoomOn] = useState(false)
  const [panOn, setPanOn] = useState(false)
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current)
      onPreview(null)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const ends = useMemo(() => {
    return AXIS_ENDS.map((e) => ({ e, p: projectAxis(state.rotation, e.axis, e.sign) })).sort((a, b) => a.p.depth - b.p.depth)
  }, [state.rotation])

  const goTo = (e: AxisEnd) => {
    cancelAnimationFrame(raf.current)
    const from = ref.current.rotation
    const t0 = performance.now()
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / MS)
      if (k < 1) {
        onPreview(lerpRotation(from, e.rotation, 1 - (1 - k) ** 3))
        raf.current = requestAnimationFrame(step)
      } else {
        onPreview(null)
        onChange({ rotation: { ...e.rotation } })
      }
    }
    raf.current = requestAnimationFrame(step)
  }

  const down = (kind: 'rot' | 'zoom' | 'pan') => (ev: PointerEvent<Element>) => {
    if (ev.button !== 0) return
    cancelAnimationFrame(raf.current)
    onPreview(null)
    ev.currentTarget.setPointerCapture(ev.pointerId)
    const end = kind === 'rot' ? ((ev.target as Element).closest('[data-end]') as HTMLElement | null)?.dataset.end ?? null : null
    gesture.current = { kind, x: ev.clientX, y: ev.clientY, sx: ev.clientX, sy: ev.clientY, moved: false, end, cur: ref.current }
    if (kind === 'zoom') setZoomOn(true)
    if (kind === 'pan') setPanOn(true)
  }
  const move = (ev: PointerEvent<Element>) => {
    const g = gesture.current
    if (!g) return
    if (!g.moved && Math.hypot(ev.clientX - g.sx, ev.clientY - g.sy) < TAP) return
    g.moved = true
    const dx = ev.clientX - g.x
    const dy = ev.clientY - g.y
    g.x = ev.clientX
    g.y = ev.clientY
    if (g.kind === 'rot') {
      const rotation = dragRotation(g.cur.rotation, dx, dy)
      g.cur = { ...g.cur, rotation }
      onChange({ rotation })
    } else if (g.kind === 'zoom') {
      const distance = dragDistance(g.cur.distance, dy)
      g.cur = { ...g.cur, distance }
      onChange({ distance })
    } else {
      const h = ev.currentTarget.closest('.k3-center')?.querySelector<HTMLElement>('.k3-frame')?.clientHeight ?? 400
      const pan = dragPan(g.cur, dx, dy, h)
      g.cur = { ...g.cur, pan }
      onChange({ pan })
    }
  }
  const up = () => {
    const g = gesture.current
    gesture.current = null
    setZoomOn(false)
    setPanOn(false)
    if (g && g.kind === 'rot' && !g.moved && g.end) {
      const e = AXIS_ENDS.find((a) => a.id === g.end)
      if (e) goTo(e)
    }
  }
  const key = (e: AxisEnd) => (ev: KeyboardEvent) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault()
      goTo(e)
    }
  }
  const zoomKey = (ev: KeyboardEvent) => {
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault()
      onChange({ distance: dragDistance(ref.current.distance, ev.key === 'ArrowUp' ? -40 : 40) })
    }
  }

  return (
    <div className="k3-gz" data-testid="gizmo">
      <svg
        className="k3-gzv"
        viewBox="0 0 92 92"
        role="group"
        aria-label={t('vg.label')}
        data-testid="gizmo-disc"
        onPointerDown={down('rot')}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <title>{t('vg.rotate')}</title>
        <circle className="k3-gzbg" cx={C} cy={C} r="44" />
        {ends.map(({ e, p }) => {
          const x = C + p.x * R
          const y = C - p.y * R
          const pos = e.sign === 1
          return (
            <g key={e.id} className={`k3-gze is-${e.axis} ${pos ? 'is-pos' : 'is-neg'}`} style={{ opacity: 0.55 + 0.45 * ((p.depth + 1) / 2) }}>
              {pos && <line x1={C} y1={C} x2={x} y2={y} />}
              <g data-end={e.id} data-testid={`gz-${e.id}`} role="button" tabIndex={0} aria-label={e.label} onKeyDown={key(e)}>
                <title>{e.label}</title>
                <circle className="hit" cx={x} cy={y} r="11" />
                <circle className="dot" cx={x} cy={y} r={pos ? 8.5 : 6} />
                {pos && (
                  <text x={x} y={y + 0.5} textAnchor="middle" dominantBaseline="middle">
                    {e.axis.toUpperCase()}
                  </text>
                )}
              </g>
            </g>
          )
        })}
      </svg>
      <div className="k3-gzt">
        <button type="button" className={`k3-gzb ${zoomOn ? 'is-on' : ''}`} aria-label={t('vg.zoomLabel')} title={t('vg.zoom')} data-testid="gizmo-zoom" onPointerDown={down('zoom')} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={zoomKey}>
          <Icon name="search" />
        </button>
        <button type="button" className={`k3-gzb ${panOn ? 'is-on' : ''}`} aria-label={t('vg.panLabel')} title={t('vg.pan')} data-testid="gizmo-pan" onPointerDown={down('pan')} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <Icon name="hand" />
        </button>
      </div>
    </div>
  )
}
