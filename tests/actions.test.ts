import { describe, expect, it } from "vitest";
import { applyActions, extractJson, parseActions } from "../src/lib/actions.ts";
import { DEFAULT_STATE, angleSlug, exportFileName, wrapDegrees } from "../src/lib/scene.ts";
import { slugify, validateIcon } from "../src/lib/dsl.ts";
import { iconPrompt, scenePrompt } from "../server/prompts.ts";

const ids = ["boomchi", "coin"];

describe("extractJson", () => {
  it("코드펜스와 앞뒤 설명을 견딤", () => {
    expect(extractJson('네, 여기요\n```json\n{"actions":[]}\n```\n끝')).toEqual({ actions: [] });
  });
  it("문자열 속 괄호를 셈하지 않음", () => {
    expect(extractJson('{"a":"}{","b":1} 뒤')).toEqual({ a: "}{", b: 1 });
  });
  it("JSON 이 없으면 던짐", () => {
    expect(() => extractJson("없음")).toThrow();
  });
});

describe("parseActions", () => {
  it("정상 동작을 통과시킴", () => {
    const r = parseActions('{"actions":[{"type":"preset","name":"side"},{"type":"export","size":1024}]}', ids);
    expect(r.errors).toEqual([]);
    expect(r.actions).toHaveLength(2);
  });
  it("배열만 와도 받음", () => {
    expect(parseActions('[{"type":"light","name":"rim"}]', ids).actions).toHaveLength(1);
  });
  it("잘못된 동작은 이유와 함께 버림", () => {
    const r = parseActions(
      '{"actions":[{"type":"preset","name":"x"},{"type":"select","asset":"nope"},{"type":"export","size":300},{"type":"background","mode":"solid","color":"red"},{"type":"fly"},{"type":"rotate"}]}',
      ids,
    );
    expect(r.actions).toEqual([]);
    expect(r.errors).toHaveLength(6);
  });
  it("범위를 넘는 숫자는 범위로 맞춤", () => {
    const r = parseActions('[{"type":"camera","distance":99,"fov":1},{"type":"rotate","y":500,"mode":"set"}]', ids);
    expect(r.actions[0]).toEqual({ type: "camera", distance: 12, fov: 15 });
    expect(r.actions[1]).toMatchObject({ y: 180 });
  });
  it("actions 가 없으면 던짐", () => {
    expect(() => parseActions('{"x":1}', ids)).toThrow();
  });
});

describe("applyActions", () => {
  it("차례대로 적용하고 내보내기는 모음", () => {
    const r = applyActions(DEFAULT_STATE, [
      { type: "select", asset: "coin" },
      { type: "rotate", y: 20, mode: "add" },
      { type: "rotate", y: 20, mode: "add" },
      { type: "background", mode: "solid", color: "#acdfbf" },
      { type: "export", size: 512 },
    ]);
    expect(r.state.assetId).toBe("coin");
    expect(r.state.rotation.y).toBe(40);
    expect(r.state.background).toEqual({ mode: "solid", color: "#acdfbf" });
    expect(r.exports).toEqual([512]);
    expect(DEFAULT_STATE.rotation.y).toBe(0);
  });
});

describe("scene", () => {
  it("각도 이름과 파일명", () => {
    expect(angleSlug({ x: 0, y: 90, z: 0 })).toBe("side");
    expect(angleSlug({ x: 5, y: -30, z: 0 })).toBe("ym30x5z0");
    expect(exportFileName("boomchi", { x: 8, y: 35, z: 0 })).toBe("boomchi-three-quarter.png");
  });
  it("회전을 감음", () => {
    expect(wrapDegrees(190)).toBe(-170);
    expect(wrapDegrees(-181)).toBe(179);
  });
});

describe("validateIcon", () => {
  const ok = {
    id: "star-badge",
    name: "별 배지",
    motion: "pop",
    parts: [
      { shape: "cylinder", pos: [0, 0, 1], size: [1, 0.3], color: "secondary" },
      { shape: "sphere", pos: [0, -0.2, 1], size: [0.3, 0.3, 0.3], color: "white", tone: "soft" },
    ],
  };
  it("정상 정의 통과", () => expect(validateIcon(ok)).toEqual([]));
  it("hex 금지", () => expect(validateIcon({ ...ok, parts: [{ ...ok.parts[0], color: "#fff" }, ok.parts[1]] }).join()).toContain("hex"));
  it("부품 수와 size 검사", () => {
    expect(validateIcon({ ...ok, parts: [ok.parts[0]] }).join()).toContain("부품이 1개");
    expect(validateIcon({ ...ok, parts: [{ ...ok.parts[0], size: [1] }, ok.parts[1]] }).join()).toContain("size");
  });
  it("id 형식", () => expect(validateIcon({ ...ok, id: "Bad Id" }).join()).toContain("id"));
  it("슬러그", () => expect(slugify("Star Badge!")).toBe("star-badge"));
});

describe("prompts", () => {
  it("장면 글에 상태와 자산이 들어감", () => {
    const p = scenePrompt(DEFAULT_STATE, [{ id: "coin", name: "동전" }], "돌려줘");
    expect(p).toContain('"assetId":"menchi"');
    expect(p).toContain("coin: 동전");
    expect(p).toContain("돌려줘");
  });
  it("아이콘 글에 기존 id 가 들어감", () => expect(iconPrompt("별", ["coin"])).toContain("coin"));
});

describe("pose 동작", () => {
  it("자세 id 를 통과시키고 none 은 빈 값", () => {
    const r = parseActions('{"actions":[{"type":"pose","name":"wave"},{"type":"pose","name":"none"}]}', ids);
    expect(r.errors).toEqual([]);
    expect(r.actions).toEqual([{ type: "pose", name: "wave" }, { type: "pose", name: "" }]);
  });
  it("모르는 자세는 오류", () => {
    const r = parseActions('{"actions":[{"type":"pose","name":"flip"},{"type":"pose"}]}', ids);
    expect(r.actions).toEqual([]);
    expect(r.errors).toHaveLength(2);
  });
  it("적용하면 장면 pose 가 바뀜", () => {
    const a = applyActions(DEFAULT_STATE, [{ type: "pose", name: "jump" }]);
    expect(a.state.pose).toBe("jump");
    expect(applyActions(a.state, [{ type: "pose", name: "" }]).state.pose).toBe("");
  });
  it("프롬프트에 자세 동작이 있음", () => {
    expect(scenePrompt(DEFAULT_STATE, [{ id: "menchi", name: "멘치" }], "손 흔들어")).toContain('"type":"pose"');
  });
});
