import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { tokenReply } from "./server/guard.ts";

const APP_PORT = 5173;
const BRIDGE_PORT = Number(process.env.VITE_BRIDGE_PORT ?? 8787);

/**
 * 브리지 토큰을 앱 페이지에만 건네는 길(/__pinch/token). 브리지가 `.bridge/token-<포트>`(권한 600)에 쓴 값을 읽어 준다.
 * 같은 PC 의 다른 포트 페이지는 Sec-Fetch-Site 가 달라 받지 못한다(server/guard.ts tokenReply).
 */
function pinchToken(): Plugin {
  const handler = (appPort: () => number) => (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.url?.split("?")[0] !== "/__pinch/token") return next();
    const r = tokenReply(req.headers, appPort(), () => {
      try {
        return readFileSync(join(import.meta.dirname, ".bridge", `token-${BRIDGE_PORT}`), "utf8").trim() || null;
      } catch {
        return null;
      }
    });
    res.writeHead(r.code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify(r.body));
  };
  const portOf = (server: { httpServer: { address(): unknown } | null }, fallback: number) => {
    const a = server.httpServer?.address() as { port?: number } | null | undefined;
    return a?.port ?? fallback;
  };
  return {
    name: "pinch-token",
    configureServer(server) {
      server.middlewares.use(handler(() => portOf(server, server.config.server.port ?? APP_PORT)));
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler(() => portOf(server, server.config.preview.port ?? APP_PORT)));
    },
  };
}

export default defineConfig({
  plugins: [react(), pinchToken()],
  server: { port: APP_PORT, strictPort: true },
  test: { include: ["tests/**/*.test.ts", "src/**/*.test.ts", "server/**/*.test.ts"] },
});
