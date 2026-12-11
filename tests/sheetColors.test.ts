import { describe, expect, it } from "vitest";
import { validateIcon } from "../src/lib/dsl.ts";
import { sheetPalette } from "../src/lib/colorScore.ts";
import { dslFixPrompt, sheetColorsNote } from "../server/sheetPrompts.ts";

const part = (o: Record<string, unknown>) => ({ shape: "roundbox", pos: [0, 0, 1], size: [1, 1, 1], color: "primary", ...o });
const def = (parts: unknown[], extra: Record<string, unknown> = {}) => ({ id: "key", name: "열쇠", motion: "pop", parts, ...extra });

describe("DSL 시트 색", () => {
  it("sheetColors 가 있을 때만 sheet 역할을 받는다", () => {
    const parts = [part({ color: "sheet1" }), part({ color: "sheet2", pos: [0, 0, 2] })];
    expect(validateIcon(def(parts)).join()).toContain("역할이 아니에요: sheet1");
    expect(validateIcon(def(parts, { sheetColors: ["#e9b627", "#9f88d1"] }))).toEqual([]);
    expect(validateIcon(def(parts, { sheetColors: ["#e9b627"] })).join()).toContain("sheet2");
  });
  it("sheetColors 밖의 hex 는 계속 막고, 형식이 틀리면 알린다", () => {
    expect(validateIcon(def([part({}), part({ color: "#e9b627" })])).join()).toContain("hex");
    expect(validateIcon(def([part({}), part({})], { sheetColors: ["노랑"] })).join()).toContain("sheetColors");
    expect(validateIcon(def([part({}), part({})], { sheetColors: Array(5).fill("#e9b627") })).join()).toContain("sheetColors");
  });
  it("역할색만 쓰는 옛 정의는 그대로 통과", () => {
    expect(validateIcon(def([part({}), part({ color: "white", pos: [0, 0, 2] })]))).toEqual([]);
  });
  it("글에 sheet 역할과 시트 색을 담고 em-dash 가 없다", () => {
    const colors = [{ hex: "#e9b627", share: 0.8 }, { hex: "#f4f4f4", share: 0.2 }];
    const n = sheetColorsNote(colors);
    expect(n).toContain("sheet1 노랑 #e9b627");
    expect(n).toContain("sheet1~sheet2");
    expect(sheetColorsNote([])).toBe("");
    const s = { views: [0.8, 0.8, 0.8], mean: 0.8 };
    const f = dslFixPrompt("열쇠", "{}", 2, 3, s, "", "", colors);
    expect(f).toContain("sheet2 흰색");
    expect(dslFixPrompt("열쇠", "{}", 2, 3, s, "")).toContain("primary 초록");
    for (const x of [n, f]) expect(x).not.toContain(String.fromCharCode(0x2014));
  });
  it("시트 주요색: 단색 칸은 색 하나", () => {
    const img = (rgb: number[]) => {
      const w = 40;
      const data = new Uint8Array(w * w * 4).fill(255);
      for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) data.set([...rgb, 255], (y * w + x) * 4);
      return { w, h: w, data };
    };
    const p = sheetPalette([img([233, 182, 39]), img([235, 184, 41])]);
    expect(p).toHaveLength(1);
    expect(p[0].hex).toBe("#e9b627");
  });
});
