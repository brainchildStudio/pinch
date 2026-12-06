import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { removeGenerated } from "../server/generated.ts";
import { claudeImageInput, claudeResultText } from "../server/agents.ts";
import { iconPrompt, reviewPrompt } from "../server/prompts.ts";
import { checkQuality, selfCrosses, validateIcon } from "../src/lib/dsl.ts";

const part = (o: Record<string, unknown>) => ({ shape: "roundbox", pos: [0, 0, 1], size: [1, 1, 1], color: "primary", ...o });
const def = (parts: unknown[]) => ({ id: "star", name: "별", motion: "pop", parts });

const good = def([
  part({ size: [1.6, 0.7, 1.6], tone: "deep" }),
  part({ pos: [0, -0.3, 1], size: [1.2, 0.3, 1.2], color: "white" }),
  part({ shape: "capsule", pos: [0, -0.5, 1], size: [0.12, 0.8], rot: [0, 45, 0], color: "secondary" }),
]);

describe("checkQuality", () => {
  it("좋은 정의는 통과", () => {
    expect(validateIcon(good)).toEqual([]);
    expect(checkQuality(good)).toEqual([]);
  });
  it("부품 수 범위", () => {
    expect(checkQuality(def([part({}), part({ color: "white" })])).join()).toContain("부품이 2개");
    expect(checkQuality(def(Array.from({ length: 13 }, (_, i) => part({ color: i % 2 ? "white" : "primary" })))).join()).toContain("부품이 13개");
  });
  it("멀리 떨어진 부품", () => {
    const d = def([part({}), part({ color: "white" }), part({ color: "secondary", pos: [30, 0, 1] })]);
    expect(checkQuality(d).join()).toContain("멀리");
  });
  it("떠 있는 부품", () => {
    const d = def([part({}), part({ color: "white", pos: [0.2, 0, 1] }), part({ color: "secondary", pos: [3, 0, 1], size: [0.4, 0.4, 0.4] })]);
    expect(checkQuality(d).join()).toContain("떠 있는");
  });
  it("묻힌 부품이 많음", () => {
    const d = def([part({ size: [2, 2, 2] }), part({ size: [1, 1, 1], color: "white" }), part({ size: [0.5, 0.5, 0.5], color: "secondary" }), part({ size: [0.4, 0.4, 0.4] })]);
    expect(checkQuality(d).join()).toContain("묻혀");
  });
  it("한 역할 몰빵", () => {
    const one = def([part({}), part({ pos: [0.8, 0, 1] }), part({ pos: [1.6, 0, 1] }), part({ pos: [2.4, 0, 1] })]);
    expect(checkQuality(one).join()).toContain("하나예요");
    const heavy = def([part({ size: [3, 1, 3] }), part({ color: "white", pos: [1.6, 0, 1], size: [0.3, 0.3, 0.3] }), part({ pos: [3, 0, 1], size: [1, 1, 1] }), part({ pos: [3.9, 0, 1], size: [1, 1, 1] })]);
    expect(checkQuality(heavy).join()).toContain("부피의");
  });
  it("글자 아이콘은 부품 1개도 허용", () => {
    const g = def([{ shape: "glyph", pos: [0, 0, 1], size: [1, 0.4], text: "원", font: "Pretendard", weight: 900, round: 0.5, color: "primary" }]);
    expect(checkQuality(g)).toEqual([]);
  });
  it("mirrorX 짝을 부품으로 셈", () => {
    const d = def([part({}), part({ pos: [0.9, 0, 1], size: [0.8, 0.8, 0.8], color: "white", mirrorX: true }), part({ color: "secondary", pos: [0, -0.8, 1], size: [0.5, 0.5, 0.5] })]);
    expect(checkQuality(d).join()).not.toContain("떠 있는");
  });
});

describe("iconPrompt", () => {
  it("색 역할 실제 색, 예시, 색 안내 규칙이 들어 있음", () => {
    const p = iconPrompt("노란 별 배지", ["coin"]);
    for (const w of ["#53bd83", "#d883c2", "#c4c4c4", "#f4f4f4", "colorNote", '"id":"shield"', '"id":"gift"', '"id":"coin"', "노란 별 배지"]) expect(p).toContain(w);
  });
  it("다시 쓰기 때는 이유와 앞선 정의가 붙음", () => {
    const p = iconPrompt("별", [], { retry: { previous: '{"id":"x"}', problems: ["부품이 2개예요"] } });
    expect(p).toContain("부품이 2개예요");
    expect(p).toContain('{"id":"x"}');
  });
  it("예시 정의는 모두 규칙과 점검을 통과", () => {
    const p = iconPrompt("x", []);
    const found = [...p.matchAll(/^\{"id":"[a-z]+","name".*?\]\}$/gms)];
    expect(found.length).toBe(3);
    for (const m of found) {
      const d = JSON.parse(m[0]);
      expect(validateIcon(d), d.id).toEqual([]);
      expect(checkQuality(d), d.id).toEqual([]);
    }
  });
});

const puffyHeart = {
  id: "puffy-heart",
  name: "하트(풍선)",
  motion: "breathe",
  parts: [
    { shape: "puffy", outline: [[0, -1.0], [0.6, -0.4], [1.05, 0.15], [1.05, 0.65], [0.72, 0.95], [0.3, 0.9], [0, 0.55], [-0.3, 0.9], [-0.72, 0.95], [-1.05, 0.65], [-1.05, 0.15], [-0.6, -0.4]], size: [0.6, 0.75], pleat: 0.4, pos: [0, 0, 0], color: "secondary", tone: "deep", gradient: "soft" },
    { shape: "sphere", size: [0.16, 0.08, 0.1], pos: [-0.5, -0.5, 0.45], rot: [0, 0, 25], color: "white" },
  ],
};

describe("puffy 도형", () => {
  it("하네스 샘플과 같은 풍선 정의는 규칙과 점검을 통과", () => {
    expect(validateIcon(puffyHeart)).toEqual([]);
    expect(checkQuality(puffyHeart, "puffy")).toEqual([]);
  });
  it("외곽선이 모자라거나 교차하거나 gradient 가 틀리면 걸림", () => {
    const bad = (o: Record<string, unknown>) => validateIcon({ ...puffyHeart, parts: [{ ...puffyHeart.parts[0], ...o }, puffyHeart.parts[1]] }).join();
    expect(bad({ outline: [[0, 0], [1, 1]] })).toContain("outline");
    expect(bad({ outline: [[0, 0], [1, 1], [1, 0], [0, 1]] })).toContain("교차");
    expect(bad({ gradient: "hot" })).toContain("gradient");
    expect(bad({ pleat: 2 })).toContain("pleat");
    expect(selfCrosses([[0, 0], [1, 0], [1, 1], [0, 1]])).toBe(false);
  });
  it("풍선 결 요청인데 puffy 가 없으면 점검에 걸리고, 클레이 결에서는 걸리지 않음", () => {
    expect(checkQuality(good, "puffy").join()).toContain("puffy 도형이 없어요");
    expect(checkQuality(good).join()).not.toContain("puffy");
  });
  it("풍선 결 프롬프트에는 레시피와 좋은 예 둘이 들어 있고 예는 통과", () => {
    const p = iconPrompt("알림 종", [], { style: "puffy" });
    for (const w of ["결: 풍선", "outline", "pleat", "gradient", '"id":"puffy-heart"', '"id":"puffy-bell"']) expect(p).toContain(w);
    const found = [...p.matchAll(/^\{"id":"puffy-[a-z]+","name".*?\]\}$/gms)];
    expect(found.length).toBe(2);
    for (const m of found) {
      const d = JSON.parse(m[0]);
      expect(validateIcon(d), d.id).toEqual([]);
      expect(checkQuality(d, "puffy"), d.id).toEqual([]);
    }
    expect(iconPrompt("알림 종", [])).not.toContain("결: 풍선");
  });
});

describe("자기 검토", () => {
  it("검토 프롬프트에 살필 다섯 가지와 정의, 회차가 들어 있음", () => {
    const p = reviewPrompt("종", '{"id":"x"}', "puffy", 1, 2);
    for (const w of ["떠 있는 부품", "뾰족함", "한 색 몰빵", "요청과 안 맞음", "싸 보이는 마감", '{"id":"x"}', "1/2"]) expect(p).toContain(w);
  });
  it("claude 입력은 이미지 블록 뒤에 글, 결과는 마지막 result 줄", () => {
    const dir = mkdtempSync(join(tmpdir(), "img-"));
    const f = join(dir, "a.png");
    writeFileSync(f, "png");
    const line = JSON.parse(claudeImageInput("봐 줘", [f]));
    expect(line.message.content.map((c: { type: string }) => c.type)).toEqual(["image", "text"]);
    expect(line.message.content[0].source.data).toBe(Buffer.from("png").toString("base64"));
    expect(claudeResultText('{"type":"system"}\n{"type":"result","result":"끝","is_error":false}\n')).toBe("끝");
    expect(() => claudeResultText('{"type":"result","result":"망","is_error":true}')).toThrow("망");
  });
  it("삭제할 때 검토 그림도 지움", () => {
    const dir = mkdtempSync(join(tmpdir(), "gen-"));
    mkdirSync(join(dir, "review"));
    for (const f of ["aa-r0-front.png", "aa-r1-three.png", "aa-2-r0-front.png"]) writeFileSync(join(dir, "review", f), "x");
    writeFileSync(join(dir, "index.json"), JSON.stringify([{ id: "aa", name: "A" }]));
    expect(removeGenerated(dir, "aa")).toEqual(["review/aa-r0-front.png", "review/aa-r1-three.png"]);
    expect(readdirSync(join(dir, "review"))).toEqual(["aa-2-r0-front.png"]);
  });
});

describe("removeGenerated", () => {
  const setup = () => {
    const dir = mkdtempSync(join(tmpdir(), "gen-"));
    for (const f of ["aa.glb", "aa-gloss.glb", "aa-glass.glb", "aa.png", "aa.json", "bb.glb"]) writeFileSync(join(dir, f), "x");
    writeFileSync(join(dir, "index.json"), JSON.stringify([{ id: "aa", name: "A" }, { id: "bb", name: "B" }]));
    return dir;
  };
  it("생성물의 파일과 목록 항목만 지움", () => {
    const dir = setup();
    expect(removeGenerated(dir, "aa")).toHaveLength(5);
    expect(readdirSync(dir).sort()).toEqual(["bb.glb", "index.json"]);
    expect(JSON.parse(readFileSync(join(dir, "index.json"), "utf8"))).toEqual([{ id: "bb", name: "B" }]);
  });
  it("경로 이탈, 목록에 없는 id 는 거절", () => {
    const dir = setup();
    mkdirSync(join(dir, "sub"));
    for (const bad of ["../aa", "aa/../bb", "..", "icons", "A", 3, undefined]) expect(() => removeGenerated(dir, bad)).toThrow();
    expect(readdirSync(dir)).toContain("aa.glb");
  });
});
