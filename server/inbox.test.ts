import { describe, expect, it } from "vitest";
import { blendArgs } from "./inbox.ts";

describe("Blender 폴더 변환 인자", () => {
  it("받은 .blend 의 스크립트 자동 실행을 파일을 열기 전에 끈다", () => {
    const args = blendArgs("/in/a.blend", "/s/blend_to_glb.py", "/out/a.glb");
    expect(args.indexOf("--disable-autoexec")).toBeGreaterThan(-1);
    expect(args.indexOf("--disable-autoexec")).toBeLessThan(args.indexOf("/in/a.blend"));
    expect(args).toEqual(["-b", "--disable-autoexec", "/in/a.blend", "--python", "/s/blend_to_glb.py", "--", "/out/a.glb"]);
  });
});
