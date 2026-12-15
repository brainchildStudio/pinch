import { describe, expect, test } from 'vitest'
import { appOrigins, guardRequest, originAllowed, tokenReply } from './guard.ts'

const ok = { host: '127.0.0.1:8787' }

describe('브리지 요청 검문', () => {
  test('Host 가 이 PC 의 브리지 주소일 때만 통과한다', () => {
    expect(guardRequest({ method: 'GET', headers: ok }, 8787)).toBeNull()
    expect(guardRequest({ method: 'GET', headers: { host: 'localhost:8787' } }, 8787)).toBeNull()
    expect(guardRequest({ method: 'GET', headers: { host: 'evil.example:8787' } }, 8787)?.code).toBe(403)
    expect(guardRequest({ method: 'GET', headers: { host: '127.0.0.1:9999' } }, 8787)?.code).toBe(403)
    expect(guardRequest({ method: 'GET', headers: {} }, 8787)?.code).toBe(403)
  })
  test('Origin 이 있으면 localhost 나 127.0.0.1 이어야 한다', () => {
    expect(guardRequest({ method: 'GET', headers: { ...ok, origin: 'http://localhost:5173' } }, 8787)).toBeNull()
    expect(guardRequest({ method: 'GET', headers: { ...ok, origin: 'http://127.0.0.1:5173' } }, 8787)).toBeNull()
    expect(guardRequest({ method: 'GET', headers: { ...ok, origin: 'https://evil.example' } }, 8787)?.code).toBe(403)
    expect(guardRequest({ method: 'GET', headers: { ...ok, origin: 'http://localhost.evil.example' } }, 8787)?.code).toBe(403)
    expect(guardRequest({ method: 'GET', headers: { ...ok, origin: 'null' } }, 8787)?.code).toBe(403)
  })
  test('POST 는 json 이나 octet-stream 만 받는다', () => {
    expect(guardRequest({ method: 'POST', headers: { ...ok, 'content-type': 'application/json' } }, 8787)).toBeNull()
    expect(guardRequest({ method: 'POST', headers: { ...ok, 'content-type': 'application/json; charset=utf-8' } }, 8787)).toBeNull()
    expect(guardRequest({ method: 'POST', headers: { ...ok, 'content-type': 'application/octet-stream' } }, 8787)).toBeNull()
    expect(guardRequest({ method: 'POST', headers: { ...ok, 'content-type': 'text/plain' } }, 8787)?.code).toBe(415)
    expect(guardRequest({ method: 'POST', headers: ok }, 8787)?.code).toBe(415)
  })
})

describe('브리지 요청 검문: 앱 Origin 만 믿는다 (M1)', () => {
  const withOrigin = (origin: string) => ({ ...ok, origin })
  test('다른 포트의 localhost 페이지는 거부한다', () => {
    for (const o of ['http://localhost:3000', 'http://127.0.0.1:8123', 'http://localhost', 'http://localhost:51730', 'http://localhost:517', 'https://localhost:5173'])
      expect(guardRequest({ method: 'GET', headers: withOrigin(o) }, 8787)?.code, o).toBe(403)
  })
  test('앱 Origin(기본 5173)은 허용한다', () => {
    expect(guardRequest({ method: 'GET', headers: withOrigin('http://localhost:5173') }, 8787)).toBeNull()
    expect(guardRequest({ method: 'GET', headers: withOrigin('http://127.0.0.1:5173') }, 8787)).toBeNull()
  })
  test('앱 포트를 바꾸면 그 포트만 허용한다', () => {
    expect(guardRequest({ method: 'GET', headers: withOrigin('http://localhost:5199') }, 8787, { appPort: 5199 })).toBeNull()
    expect(guardRequest({ method: 'GET', headers: withOrigin('http://localhost:5173') }, 8787, { appPort: 5199 })?.code).toBe(403)
    expect(appOrigins(5199)).toEqual(['http://localhost:5199', 'http://127.0.0.1:5199'])
    expect(originAllowed('http://localhost:3000', 5173)).toBe(false)
  })
  test('Origin 이 없어도 다른 페이지가 보낸 요청(Sec-Fetch-Site)은 거부한다 (L1)', () => {
    for (const site of ['cross-site', 'same-site']) expect(guardRequest({ method: 'GET', headers: { ...ok, 'sec-fetch-site': site } }, 8787)?.code, site).toBe(403)
    expect(guardRequest({ method: 'GET', headers: { ...ok, 'sec-fetch-site': 'none' } }, 8787)).toBeNull()
    expect(guardRequest({ method: 'GET', headers: ok }, 8787)).toBeNull() // curl 같은 브라우저 아닌 도구는 토큰이 지킨다
  })
  test('토큰을 주면 같은 헤더가 없거나 다른 요청은 거부한다 (L7)', () => {
    const opts = { token: 'abc123' }
    const origin = 'http://localhost:5173'
    expect(guardRequest({ method: 'GET', headers: { ...ok, origin } }, 8787, opts)?.code).toBe(403)
    expect(guardRequest({ method: 'GET', headers: { ...ok, origin, 'x-pinch-token': 'nope00' } }, 8787, opts)?.code).toBe(403)
    expect(guardRequest({ method: 'GET', headers: { ...ok, origin, 'x-pinch-token': 'abc12' } }, 8787, opts)?.code).toBe(403)
    expect(guardRequest({ method: 'GET', headers: { ...ok, origin, 'x-pinch-token': 'abc123' } }, 8787, opts)).toBeNull()
    expect(guardRequest({ method: 'GET', headers: { ...ok, 'x-pinch-token': 'abc123' } }, 8787, opts)).toBeNull() // Origin 없는 로컬 도구도 토큰이 있으면 통과
    expect(guardRequest({ method: 'GET', headers: ok }, 8787, opts)?.code).toBe(403)
    expect(guardRequest({ method: 'POST', headers: { ...ok, 'content-type': 'application/json' } }, 8787, opts)?.code).toBe(403)
  })
  test('프리플라이트(OPTIONS)는 토큰 없이 통과하지만 다른 포트 Origin 은 거부한다', () => {
    const opts = { token: 'abc123' }
    expect(guardRequest({ method: 'OPTIONS', headers: { ...ok, origin: 'http://localhost:5173' } }, 8787, opts)).toBeNull()
    expect(guardRequest({ method: 'OPTIONS', headers: { ...ok, origin: 'http://localhost:3000' } }, 8787, opts)?.code).toBe(403)
  })
})

describe('토큰 받아 가는 길 (/__pinch/token)', () => {
  const same = { host: 'localhost:5173', 'sec-fetch-site': 'same-origin' }
  const read = () => 'tok'
  test('앱 페이지 자기 서버로 보낸 fetch(same-origin)만 받는다', () => {
    expect(tokenReply(same, 5173, read)).toEqual({ code: 200, body: { token: 'tok' } })
    expect(tokenReply({ ...same, origin: 'http://localhost:5173' }, 5173, read).code).toBe(200)
  })
  test('다른 포트 페이지(<script src>, fetch)는 same-site 나 cross-site 라 거부한다', () => {
    for (const site of ['same-site', 'cross-site', 'none', undefined]) expect(tokenReply({ host: 'localhost:5173', 'sec-fetch-site': site }, 5173, read).code, String(site)).toBe(403)
    expect(tokenReply({ ...same, origin: 'http://localhost:3000' }, 5173, read).code).toBe(403)
  })
  test('Host 가 앱 주소가 아니면(재바인딩) 거부하고, 브리지가 꺼져 있으면 404', () => {
    expect(tokenReply({ ...same, host: 'evil.example:5173' }, 5173, read).code).toBe(403)
    expect(tokenReply(same, 5173, () => null).code).toBe(404)
  })
})

