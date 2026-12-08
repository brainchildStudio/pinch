// 브리지 요청 검문. 다른 사이트나 DNS 재바인딩으로 이 PC 의 브리지를 부르는 일을 막는다.
// 통과하면 null, 막으면 상태 코드와 이유를 돌려준다.
export type Rejection = { code: 403 | 415; error: string };

const ORIGIN_OK = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const BODY_TYPES = ["application/json", "application/octet-stream"];

export function guardRequest(req: { method?: string; headers: Record<string, string | string[] | undefined> }, port: number): Rejection | null {
  const host = String(req.headers.host ?? "");
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return { code: 403, error: "허용하지 않는 Host 예요" };
  const origin = req.headers.origin;
  if (origin !== undefined && !ORIGIN_OK.test(String(origin))) return { code: 403, error: "허용하지 않는 Origin 이에요" };
  if (req.method === "POST") {
    const type = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    if (!BODY_TYPES.includes(type)) return { code: 415, error: "content-type 은 application/json 또는 application/octet-stream 이어야 해요" };
  }
  return null;
}

export const originAllowed = (origin: string): boolean => ORIGIN_OK.test(origin);
