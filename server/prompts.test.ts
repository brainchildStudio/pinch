import { describe, expect, test } from "vitest";
import { iconPrompt, reviewPrompt, variantNote } from "./prompts.ts";

describe("후보 안 프롬프트", () => {
  test("안마다 방향이 다름", () => {
    expect(variantNote({ n: 1, total: 3 })).not.toBe(variantNote({ n: 2, total: 3 }));
    expect(variantNote({ n: 2, total: 3 })).toContain("2번째");
  });
  test("variant 가 있을 때만 후보 안 절이 붙음", () => {
    expect(iconPrompt("종", [])).not.toContain("## 후보 안");
    expect(iconPrompt("종", [], { variant: { n: 3, total: 3 } })).toContain("## 후보 안");
  });
  test("검토 프롬프트는 시트 한 장(정면, 3/4, 옆)을 말함", () => {
    expect(reviewPrompt("종", "{}", "clay", 1, 2)).toContain("정면, 3/4, 옆모습");
  });
});
