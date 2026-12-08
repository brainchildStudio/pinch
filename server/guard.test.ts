import { describe, expect, test } from 'vitest'
import { guardRequest } from './guard.ts'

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
