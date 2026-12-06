// e2e/puffy.ts 가 만든 회차별 그림을 한 장으로 모은다: docs/shots/1206-puffy/compare.png
import { chromium } from "playwright";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const dir = resolve(import.meta.dirname, "../docs/shots/1206-puffy");
type R = { key: string; what: string; id: string; sec: number; files: string[]; sizesKB: Record<string, number> };
const results = JSON.parse(readFileSync(`${dir}/result.json`, "utf8")) as R[];
const cell = (f: string) => `<img src="file://${dir}/${f}">`;
const rows = results
  .map((r) => {
    const rounds = [0, 1, 2].filter((n) => r.files.some((f) => f.includes(`-r${n}-`)));
    return `<section><h3>${r.key} / ${r.what} (${r.id}) ${r.sec}s, ${r.sizesKB.clay}KB</h3><div class="row">${rounds
      .map((n) => `<div><b>${n === 0 ? "first" : `after fix ${n}`}</b><div class="pair">${cell(`${r.key}-${r.what}-r${n}-front.png`)}${cell(`${r.key}-${r.what}-r${n}-three.png`)}</div></div>`)
      .join("")}</div></section>`;
  })
  .join("");
const html = `<body style="margin:0;background:#fff;font:13px sans-serif"><style>section{padding:8px 12px;border-bottom:1px solid #ddd}.row{display:flex;gap:16px}.pair{display:flex}img{width:190px;height:190px}h3{margin:0 0 4px}</style>${rows}</body>`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
writeFileSync(`${dir}/_sheet.html`, html);
await p.goto(`file://${dir}/_sheet.html`);
await p.waitForTimeout(500);
await p.screenshot({ path: `${dir}/compare.png`, fullPage: true });
rmSync(`${dir}/_sheet.html`);
await b.close();
