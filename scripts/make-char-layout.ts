// 캐릭터 시트 배치 그림: 웜 오프화이트 바탕에 전신 자리 다섯 개(회색 덩어리)만 보여 준다. GPT 에 -i 로 붙여 배치만 따르게 한다.
//   node scripts/make-char-layout.ts  →  server/char-layout.png
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { encodePng } from "../server/png.ts";

const W = 1800;
const H = 720;
const data = new Uint8Array(W * H * 4);
for (let i = 0; i < W * H; i++) data.set([246, 241, 234, 255], i * 4);
const rx = 120;
const ry = 190;
const cy = 380;
for (let k = 0; k < 5; k++) {
  const cx = (W * (k + 0.5)) / 5;
  for (let y = cy - ry; y <= cy + ry; y++)
    for (let x = Math.round(cx - rx); x <= cx + rx; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) data.set([196, 196, 196, 255], (y * W + x) * 4);
}
writeFileSync(resolve(import.meta.dirname, "../server/char-layout.png"), encodePng({ w: W, h: H, data }));
