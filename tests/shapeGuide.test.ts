import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { SHAPE_TOOLS, shapeExamples, shapeToolGuide } from "../server/shapeGuide.ts";
import { bpyFixPrompt, bpyPrompt } from "../server/sheetPrompts.ts";
import { checkBpyScript, extractPython } from "../src/lib/sheet.ts";

const scripts = join(import.meta.dirname, "../scripts");

describe("도형 도구 안내", () => {
  test("안내한 도구가 shape_tools.py 에 있고 bpy_round.py 가 넘김", () => {
    const py = readFileSync(join(scripts, "shape_tools.py"), "utf8");
    const round = readFileSync(join(scripts, "bpy_round.py"), "utf8");
    for (const name of SHAPE_TOOLS) {
      expect(py).toContain(`def ${name}(`);
      expect(round).toContain(`"${name}"`);
      expect(shapeToolGuide).toContain(`${name}(`);
    }
  });
  test("요청한 물건과 같은 예시는 뺌", () => {
    expect(shapeExamples("분홍 리본이 달린 초록 선물 상자")).not.toContain("선물 상자 (");
    expect(shapeExamples("분홍 리본이 달린 초록 선물 상자")).toContain("돼지 저금통");
    expect(shapeExamples("돼지 저금통")).toContain("선물 상자 (");
  });
  test("리본, 띠가 든 요청에는 리본 부품 예시를 앞에 놓음", () => {
    const g = shapeExamples("분홍 리본이 달린 초록 선물 상자");
    expect(g.indexOf("리본 단 화환")).toBeGreaterThan(-1);
    expect(g.indexOf("리본 단 화환")).toBeLessThan(g.indexOf("돼지 저금통"));
    expect(shapeExamples("종")).not.toContain("리본 단 화환");
    expect(shapeExamples("리본 단 화환")).not.toContain("리본 단 화환 (");
    expect(shapeToolGuide).toContain("tube, torus, ball 로 만들지 않습니다");
  });
  test("예시 코드는 스크립트 검사를 통과하고 build() 를 정의함", () => {
    for (const req of ["선물", "돼지", "집", "리본 화환"]) {
      for (const m of shapeExamples(req).matchAll(/```python\n([\s\S]*?)```/g)) {
        expect(checkBpyScript(m[1])).toEqual([]);
        expect(m[1]).toMatch(/^def build\(\):/);
      }
    }
  });
  test("bpy 프롬프트에 도구, 좌표, 예시가 들어감", () => {
    for (const p of [bpyPrompt("종"), bpyFixPrompt("종", "def build():\n    pass", 2, 3, { views: [0.9, 0.8, 0.8], mean: 0.83 }, "")]) {
      expect(p).toContain("## 도형 도구");
      expect(p).toContain("바닥은 z = 0");
      expect(p).toContain("## 좋은 예");
      expect(p).not.toContain("—");
    }
    expect(extractPython("```python\ndef build():\n    pass\n```")).toContain("def build()");
  });
});
