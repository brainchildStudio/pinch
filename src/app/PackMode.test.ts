import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { expect, test } from 'vitest'
import { ModeSwitch } from './PackMode'

const noop = () => undefined

test('모드 전환은 현재 모드를 눌림 상태로 보임', () => {
  const html = renderToString(createElement(ModeSwitch, { mode: 'pack', onMode: noop }))
  expect(html).toMatch(/aria-pressed="true"[^>]*data-testid="mode-pack"|data-testid="mode-pack"[^>]*aria-pressed="true"/)
})
