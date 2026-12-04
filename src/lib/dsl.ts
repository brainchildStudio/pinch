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
