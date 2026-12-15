// 시안 D 의 선 아이콘 (16 격자, 선 1.5). 쓰는 법: <Icon name="flame" /> 크기는 size="s" | "xs"
import type { ReactNode } from 'react'

const P: Record<string, ReactNode> = {
  pinch: (
    <>
      <path d="M2.5 8c0-3.2 2.3-5.5 5.5-5.5s5.5 2.3 5.5 5.5-2.3 5.5-5.5 5.5S2.5 11.2 2.5 8z" />
      <path d="M5.6 8h4.8" />
    </>
  ),
  check: <path d="M3.5 8.5l3 3 6-7" />,
  flame: <path d="M8 14c2.4 0 4.2-1.7 4.2-4 0-2-1.3-3-2-4.6-.3 1-.9 1.5-1.5 1.7.2-1.8-.4-3.8-2.1-5.1.2 2-2.8 3.7-2.8 7.2C3.8 12 5.6 14 8 14z" />,
  wand: <path d="M3 13l6.5-6.5M11.5 2v3M10 3.5h3M13 8.5v2M12 9.5h2M5.5 3v1.5" />,
  edit: <path d="M3 13l.6-2.9L10.8 3a1.4 1.4 0 0 1 2 2l-7.2 7.1zM9.6 4.3l2 2" />,
  plus: <path d="M8 3.5v9M3.5 8h9" />,
  pin: (
    <>
      <circle cx="8" cy="6.5" r="3.5" />
      <path d="M8 10v4" />
    </>
  ),
  chevR: <path d="M6 3.5l4.5 4.5L6 12.5" />,
  chevD: <path d="M3.5 6l4.5 4.5L12.5 6" />,
  code: <path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5" />,
  spark: <path d="M8 2.5l1.4 4.1 4.1 1.4-4.1 1.4L8 13.5l-1.4-4.1L2.5 8l4.1-1.4z" />,
  checks: <path d="M2.5 4.5l1.2 1.2 2-2.4M9 4.5h4.5M2.5 11l1.2 1.2 2-2.4M9 11h4.5" />,
  sliders: (
    <>
      <path d="M2.5 4.5h5M11 4.5h2.5M2.5 11.5h2.5M8.5 11.5h5" />
      <circle cx="9.2" cy="4.5" r="1.7" />
      <circle cx="6.7" cy="11.5" r="1.7" />
    </>
  ),
  layers: (
    <>
      <path d="M8 2.5l5.5 3L8 8.5l-5.5-3z" />
      <path d="M2.5 8.5L8 11.5l5.5-3" />
    </>
  ),
  lock: (
    <>
      <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" />
      <path d="M5.5 7V5.5a2.5 2.5 0 0 1 5 0V7" />
    </>
  ),
  monitor: (
    <>
      <rect x="2" y="3" width="12" height="8" rx="1.5" />
      <path d="M6 13.5h4M8 11v2.5" />
    </>
  ),
  minus: <path d="M3.5 8h9" />,
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  copy: (
    <>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M10.5 5.5V4a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5" />
    </>
  ),
  save: (
    <>
      <rect x="2.5" y="3.5" width="11" height="9" rx="1.5" />
      <path d="M2.5 6.5h11M5 10h2" />
    </>
  ),
  key: (
    <>
      <circle cx="5.5" cy="10.5" r="2.5" />
      <path d="M7.3 8.7L13 3M10.5 5.5l1.5 1.5" />
    </>
  ),
  home: <path d="M2.5 7.5L8 3l5.5 4.5M4 6.5v6.5h8V6.5" />,
  search: (
    <>
      <circle cx="7" cy="7" r="4" />
      <path d="M10 10l3 3" />
    </>
  ),
  hand: (
    <>
      <path d="M5.5 8V3.8a1 1 0 0 1 2 0V7M7.5 7V2.8a1 1 0 0 1 2 0V7M9.5 7V3.8a1 1 0 0 1 2 0V9M5.5 8L4.4 6.6a1 1 0 0 0-1.6 1.2L5 11.6c.8 1.5 2 2.4 3.6 2.4h.6c2 0 3.3-1.5 3.3-3.6V9" />
    </>
  ),
  filter: <path d="M2.5 4.5h11M4.5 8h7M6.5 11.5h3" />,
  grid: (
    <>
      <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" />
      <rect x="9" y="2.5" width="4.5" height="4.5" rx="1" />
      <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" />
      <rect x="9" y="9" width="4.5" height="4.5" rx="1" />
    </>
  ),
  clip: (
    <>
      <rect x="3.5" y="3.5" width="9" height="10" rx="1.5" />
      <path d="M6 3.5v-1h4v1M6 7.5h4M6 10h2.5" />
    </>
  ),
  folder: <path d="M2.5 4.5a1 1 0 0 1 1-1h3l1.5 1.8h4.5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z" />,
  phone: (
    <>
      <rect x="4.5" y="2" width="7" height="12" rx="1.6" />
      <path d="M7 11.8h2" />
    </>
  ),
  cube: (
    <>
      <path d="M8 2l5 2.8v6.4L8 14l-5-2.8V4.8z" />
      <path d="M3 4.8l5 2.8 5-2.8M8 7.6V14" />
    </>
  ),
  shapes: (
    <>
      <circle cx="5.2" cy="5.2" r="2.7" />
      <rect x="8.6" y="8.6" width="5" height="5" rx="1.2" />
    </>
  ),
  layout: (
    <>
      <rect x="2.5" y="3" width="11" height="10" rx="1.5" />
      <path d="M2.5 6.5h11M7 6.5v6.5" />
    </>
  ),
  eye: (
    <>
      <path d="M1.8 8s2.2-4.2 6.2-4.2S14.2 8 14.2 8s-2.2 4.2-6.2 4.2S1.8 8 1.8 8z" />
      <circle cx="8" cy="8" r="1.8" />
    </>
  ),
  link: <path d="M6.8 9.2l2.4-2.4M7 5l.9-.9a2.4 2.4 0 0 1 3.4 3.4l-.9.9M9 11l-.9.9a2.4 2.4 0 0 1-3.4-3.4l.9-.9" />,
  stack: (
    <>
      <path d="M8 2.5l5.5 3L8 8.5l-5.5-3z" />
      <path d="M2.5 8.5L8 11.5l5.5-3M2.5 11L8 14l5.5-3" />
    </>
  ),
  download: <path d="M8 2.5v7M5 7l3 3 3-3M3 12.5h10" />,
  clock: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 5v3.2l2 1.3" />
    </>
  ),
  info: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 7.2v3.6M8 5.1v.1" />
    </>
  ),
  undo: <path d="M5.5 3.5L2.5 6.5l3 3M3 6.5h5.5a3.5 3.5 0 0 1 0 7H6" />,
  redo: <path d="M10.5 3.5l3 3-3 3M13 6.5H7.5a3.5 3.5 0 0 0 0 7H10" />,
  alert: (
    <>
      <path d="M8 2.5l6 10.5H2z" />
      <path d="M8 6.5v3M8 11.2v.1" />
    </>
  ),
}

export type IconName = keyof typeof P

export function Icon({ name, size, className = '' }: { name: IconName; size?: 's' | 'xs'; className?: string }) {
  return (
    <svg className={`k-ic ${size ? `is-${size}` : ''} ${className}`} viewBox="0 0 16 16" aria-hidden="true">
      {P[name]}
    </svg>
  )
}
