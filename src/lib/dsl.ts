// 새 아이콘 정의(하네스 tools/clay/dsl.ts 규칙)를 검사한다. 순수 함수. 규칙은 하네스 lint.ts 의 lintDefinition 과 같다.
export const SHAPES = ["sphere", "capsule", "roundbox", "cylinder", "torus", "glyph"] as const;
export const ROLES = ["primary", "secondary", "neutral", "white"] as const;
export const TONES = ["soft", "base", "deep"] as const;
export const MOTIONS = ["bounce", "wiggle", "breathe", "pop"] as const;
export const GLYPH_FONTS = ["Pretendard", "Apple SD Gothic Neo"] as const;
const ARITY: Record<(typeof SHAPES)[number], number> = { sphere: 3, roundbox: 3, cylinder: 2, capsule: 2, torus: 2, glyph: 2 };
export const PART_LIMIT = { min: 2, max: 14 };

const HEX = /#[0-9a-fA-F]{3,8}\b/;
const ID = /^[a-z][a-z0-9-]{1,30}$/;

export type IconDef = { id: string; name: string; motion: (typeof MOTIONS)[number]; parts: Record<string, unknown>[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** 이유 목록. 비어 있으면 통과. */
export function validateIcon(def: unknown): string[] {
  const out: string[] = [];
  if (!isObj(def)) return ["정의가 객체가 아니에요"];
  if (HEX.test(JSON.stringify(def))) out.push("정의 안에 hex 색 값이 있어요 (색은 역할만)");
  if (typeof def.id !== "string" || !ID.test(def.id)) out.push("id 는 영소문자로 시작하는 영소문자, 숫자, 하이픈 2~31자여야 해요");
  if (typeof def.name !== "string" || !def.name.trim()) out.push("name 이 비었어요");
  if (!MOTIONS.includes(def.motion as never)) out.push(`motion 은 ${MOTIONS.join(", ")} 중 하나여야 해요`);
  const parts = Array.isArray(def.parts) ? (def.parts as unknown[]) : [];
  if (!parts.length) return [...out, "parts 가 비었어요"];
  parts.forEach((raw, i) => {
    const at = `parts[${i}]`;
    if (!isObj(raw)) {
      out.push(`${at} 가 객체가 아니에요`);
      return;
    }
    const p = raw;
    if (!ROLES.includes(p.color as never)) out.push(`${at} 의 color 가 역할이 아니에요: ${String(p.color)}`);
    if (p.material !== undefined && p.material !== "accent") out.push(`${at} 의 material 은 accent 만 쓸 수 있어요`);
    if (p.tone !== undefined && !TONES.includes(p.tone as never)) out.push(`${at} 의 tone 이 soft, base, deep 이 아니에요`);
    if (!SHAPES.includes(p.shape as never)) {
      out.push(`${at} 의 도형을 몰라요: ${String(p.shape)}`);
      return;
    }
    const want = ARITY[p.shape as (typeof SHAPES)[number]];
    if (!Array.isArray(p.size) || p.size.length !== want || p.size.some((n) => typeof n !== "number" || !(n > 0))) out.push(`${at} 의 size 는 양수 ${want}개여야 해요`);
    if (!Array.isArray(p.pos) || p.pos.length !== 3 || p.pos.some((n) => typeof n !== "number")) out.push(`${at} 의 pos 는 숫자 3개여야 해요`);
    if (p.rot !== undefined && (!Array.isArray(p.rot) || p.rot.length !== 3 || p.rot.some((n) => typeof n !== "number"))) out.push(`${at} 의 rot 는 숫자 3개여야 해요`);
    if (p.shape === "glyph") {
      if (typeof p.text !== "string" || !p.text.trim()) out.push(`${at} 의 text 가 비었어요`);
      if (!GLYPH_FONTS.includes(p.font as never)) out.push(`${at} 의 font 는 ${GLYPH_FONTS.join(", ")} 중 하나여야 해요`);
      if (typeof p.weight !== "number" || p.weight < 400 || p.weight > 900) out.push(`${at} 의 weight 는 400~900 이어야 해요`);
      if (typeof p.round !== "number" || p.round < 0 || p.round > 1) out.push(`${at} 의 round 는 0~1 이어야 해요`);
    }
  });
  const minParts = parts.every((p) => isObj(p) && p.shape === "glyph") ? 1 : PART_LIMIT.min;
  if (parts.length < minParts || parts.length > PART_LIMIT.max) out.push(`부품이 ${parts.length}개예요 (${minParts}~${PART_LIMIT.max}개)`);
  return out;
}

/** 이름에서 id 후보를 만든다. 영문이 없으면 icon */
export function slugify(s: string): string {
  const t = s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
  return /^[a-z]/.test(t) ? t : `icon-${t}`.replace(/-$/, "");
}

// ---- 품질 점검 ----
// validateIcon 은 규칙 위반(막아야 하는 것)을, checkQuality 는 규칙은 지켰지만 모양이 나쁠 조짐을 잡는다.
// 상자는 회전을 무시한 대략치다. 회전한 부품은 가장 긴 변의 정육면체로 본다.
export const QUALITY = { minParts: 3, maxParts: 12, outsideRatio: 3, floatGap: 0.06, hiddenShare: 0.3, roleShare: 0.92 };

type Box = { min: number[]; max: number[]; rotated: boolean; role: string; vol: number };

function extentOf(p: Record<string, unknown>): number[] {
  const s = p.size as number[];
  switch (p.shape) {
    case "sphere":
      return [s[0] * 2, s[1] * 2, s[2] * 2];
    case "roundbox":
      return [s[0], s[1], s[2]];
    case "cylinder":
    case "capsule":
      return [s[0] * 2, s[0] * 2, s[1]];
    case "torus":
      return [(s[0] + s[1]) * 2, (s[0] + s[1]) * 2, s[1] * 2];
    default:
      return [s[0] * String(p.text ?? "a").length, s[1], s[0]];
  }
}

function boxesOf(parts: Record<string, unknown>[]): Box[] {
  const out: Box[] = [];
  for (const p of parts) {
    let e = extentOf(p);
    const rot = Array.isArray(p.rot) && p.rot.some((n) => n !== 0);
    if (rot) e = [Math.max(...e), Math.max(...e), Math.max(...e)];
    const mirror = p.mirrorX === true;
    for (const sign of mirror ? [1, -1] : [1]) {
      const pos = (p.pos as number[]).slice();
      pos[0] *= sign;
      out.push({ min: pos.map((c, i) => c - e[i] / 2), max: pos.map((c, i) => c + e[i] / 2), rotated: rot, role: String(p.color), vol: e[0] * e[1] * e[2] });
    }
  }
  return out;
}

const overlapLen = (a: Box, b: Box, i: number, gap = 0) => Math.min(a.max[i], b.max[i]) - Math.max(a.min[i], b.min[i]) + gap;
const touches = (a: Box, b: Box, gap: number) => [0, 1, 2].every((i) => overlapLen(a, b, i, gap) >= 0);
const inter = (a: Box, b: Box) => [0, 1, 2].reduce((v, i) => v * Math.max(0, overlapLen(a, b, i)), 1);

/** 검사를 통과한 정의의 모양 점검. 이유 목록, 비어 있으면 통과. 규칙 위반이 있는 정의는 validateIcon 이 먼저 거른다. */
export function checkQuality(def: unknown): string[] {
  if (!isObj(def) || !Array.isArray(def.parts)) return [];
  const parts = (def.parts as unknown[]).filter(isObj);
  const out: string[] = [];
  const glyphOnly = parts.length > 0 && parts.every((p) => p.shape === "glyph");
  if (!glyphOnly && (parts.length < QUALITY.minParts || parts.length > QUALITY.maxParts)) out.push(`부품이 ${parts.length}개예요. ${QUALITY.minParts}~${QUALITY.maxParts}개로 맞추세요`);
  const boxes = boxesOf(parts);
  if (!boxes.length) return out;

  // 화면 밖: 좌표가 터무니없이 크거나, 몸통(부피가 큰 쪽 절반)에서 크게 떨어진 부품
  const centers = boxes.map((b) => b.min.map((m, i) => (m + b.max[i]) / 2));
  const med = (i: number) => [...centers.map((c) => c[i])].sort((a, b) => a - b)[Math.floor(centers.length / 2)];
  const mid = [med(0), med(1), med(2)];
  const size = Math.max(...boxes.flatMap((b) => b.max.map((m, i) => m - b.min[i])));
  const far = centers.filter((c) => Math.hypot(c[0] - mid[0], c[1] - mid[1], c[2] - mid[2]) > size * QUALITY.outsideRatio / 2).length;
  if (far) out.push(`몸통에서 멀리 떨어진 부품이 ${far}개예요. 좌표 단위를 몸통 크기에 맞추세요`);

  // 떠 있는 부품: 어느 부품과도 닿지 않음
  const floating = boxes.filter((b, i) => !boxes.some((o, j) => j !== i && touches(b, o, QUALITY.floatGap))).length;
  if (boxes.length > 1 && floating) out.push(`어디에도 닿지 않고 떠 있는 부품이 ${floating}개예요. 서로 닿거나 겹치게 놓으세요`);

  // 겹침 과다: 더 큰 부품 안에 거의 통째로 묻힌 부품
  const hidden = boxes.filter((b, i) => !b.rotated && boxes.some((o, j) => j !== i && !o.rotated && o.vol >= b.vol && b.vol > 0 && inter(b, o) / b.vol > 0.9)).length;
  if (boxes.length > 2 && hidden / boxes.length > QUALITY.hiddenShare) out.push(`다른 부품 안에 거의 묻혀 보이지 않는 부품이 ${hidden}개예요. 겹치지 말고 앞면에 얹으세요`);

  // 한 역할 몰빵
  if (boxes.length >= 4) {
    const total = boxes.reduce((s, b) => s + b.vol, 0);
    const byRole = new Map<string, number>();
    for (const b of boxes) byRole.set(b.role, (byRole.get(b.role) ?? 0) + b.vol);
    const [role, vol] = [...byRole.entries()].sort((a, b) => b[1] - a[1])[0];
    if (byRole.size === 1) out.push(`모든 부품이 ${role} 하나예요. 포인트 색 역할을 하나 더 쓰세요`);
    else if (total > 0 && vol / total > QUALITY.roleShare) out.push(`${role} 가 부피의 ${Math.round((vol / total) * 100)}% 예요. 다른 역할로 디테일을 나누세요`);
  }
  return out;
}
