// 브리지 요청 검문. 다른 사이트, 같은 PC 의 다른 포트 페이지, DNS 재바인딩으로 이 PC 의 브리지를 부르는 일을 막는다.
// 통과하면 null, 막으면 상태 코드와 이유를 돌려준다.
import { timingSafeEqual } from "node:crypto";

export type Rejection = { code: 403 | 415; error: string };

export const DEFAULT_APP_PORT = 5173;
const BODY_TYPES = ["application/json", "application/octet-stream"];

/** 앱(화면) 주소. 같은 PC 의 아무 포트가 아니라 앱 포트(기본 5173, 환경 변수 PINCH_APP_PORT)만 믿는다 */
export const appOrigins = (appPort: number = DEFAULT_APP_PORT): string[] => [`http://localhost:${appPort}`, `http://127.0.0.1:${appPort}`];
export const originAllowed = (origin: string, appPort: number = DEFAULT_APP_PORT): boolean => appOrigins(appPort).includes(origin);

/** 토큰 비교(길이가 달라도 시간 차로 새지 않게) */
export function tokenMatches(given: unknown, token: string): boolean {
  if (typeof given !== "string" || !token) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type GuardOpts = {
  /** 앱 포트. 기본 5173 */
  appPort?: number;
  /** 브리지가 시작 때 만든 무작위 토큰. 주면 OPTIONS 를 뺀 모든 요청이 x-pinch-token 헤더로 보내야 한다 */
  token?: string;
};

export function guardRequest(req: { method?: string; headers: Record<string, string | string[] | undefined> }, port: number, opts: GuardOpts = {}): Rejection | null {
  const host = String(req.headers.host ?? "");
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return { code: 403, error: "허용하지 않는 Host 예요" };
  const origin = req.headers.origin;
  if (origin !== undefined && !originAllowed(String(origin), opts.appPort)) return { code: 403, error: "허용하지 않는 Origin 이에요" };
  // Origin 이 없는 요청도 브라우저가 다른 사이트에서 보낸 것이면(<img src>, 단순 GET) 막는다. 브라우저가 아닌 도구는 이 헤더가 없다
  const site = req.headers["sec-fetch-site"];
  if (origin === undefined && (site === "cross-site" || site === "same-site")) return { code: 403, error: "다른 페이지에서 직접 부를 수 없어요" };
  if (req.method === "OPTIONS") return null;
  if (req.method === "POST") {
    const type = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    if (!BODY_TYPES.includes(type)) return { code: 415, error: "content-type 은 application/json 또는 application/octet-stream 이어야 해요" };
  }
  if (opts.token !== undefined && !tokenMatches(req.headers["x-pinch-token"], opts.token)) return { code: 403, error: "토큰이 없거나 달라요 (화면을 새로 고쳐 보세요)" };
  return null;
}

/**
 * 앱이 토큰을 받아 가는 길(dev 서버의 /__pinch/token). 앱 페이지가 자기 서버로 보낸 fetch 만 받는다:
 * 브라우저가 붙이는 Sec-Fetch-Site 가 same-origin 이어야 하고, Host 가 이 서버 주소여야 하며, Origin 이 있으면 앱 주소여야 한다.
 * 같은 PC 의 다른 포트 페이지는 <script src> 든 fetch 든 Sec-Fetch-Site 가 same-site, cross-site 라 받지 못한다.
 */
export function tokenReply(headers: Record<string, string | string[] | undefined>, appPort: number, readToken: () => string | null): { code: number; body: { token?: string; error?: string } } {
  const host = String(headers.host ?? "");
  if (host !== `localhost:${appPort}` && host !== `127.0.0.1:${appPort}`) return { code: 403, body: { error: "허용하지 않는 Host 예요" } };
  if (headers["sec-fetch-site"] !== "same-origin") return { code: 403, body: { error: "앱 페이지에서만 받을 수 있어요" } };
  if (headers.origin !== undefined && !originAllowed(String(headers.origin), appPort)) return { code: 403, body: { error: "허용하지 않는 Origin 이에요" } };
  const token = readToken();
  return token ? { code: 200, body: { token } } : { code: 404, body: { error: "브리지가 꺼져 있어요" } };
}
