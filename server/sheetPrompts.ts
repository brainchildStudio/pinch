import { STOP_COLOR, STOP_DETAIL, STOP_IOU, STOP_PROP, STOP_WIDTH, viewsOf, type Kind, type Measure } from "../src/lib/sheet.ts";
import { HOLE_JUDGED, holeLine, type HoleScore } from "../src/lib/holes.ts";
import { type DetailScore } from "../src/lib/detail.ts";
import { judgedViews, proportionLine, type PropScore } from "../src/lib/proportion.ts";
import { colorName, regionLine, type ColorScore } from "../src/lib/colorScore.ts";
import { shapeExamples, shapeToolGuide } from "./shapeGuide.ts";

// 시트 먼저 흐름에 쓰는 글. 규칙은 docs/sheet-rules.md. 순수 함수라 테스트할 수 있다. 결 문장은 하네스 tools/clay/refs/prompts/clay/*.txt 를 따랐다.

/** GPT 그림: 한 장에 정면, 3/4, 옆 세 시점. 바탕은 흰색이고 그림자는 없다(겹침 점수를 재야 해서) */
export function sheetPrompt(request: string): string {
  return `Create ONE image: a model sheet of a simple clay 3D icon. The SAME single object is drawn three times side by side in one wide landscape image (3:2), in three equal columns with the same scale and the same height, each object centered in its own column, no overlap between columns. Left to right: (1) straight front view, (2) three-quarter view turned about 35 degrees, (3) pure side view turned 90 degrees. The object is identical in all three, only the viewing angle changes. Camera at about eye level (a few degrees above), no perspective exaggeration.

Material and look: soft matte clay like hand-modelled polymer clay, tiny fingerprint softness, no gloss, rounded chunky forms, minimal decoration, gentle soft light from upper left front. The attached pictures only show the clay material, palette and softness (each shows a different single object from one angle); do NOT copy their objects or their layout.
Palette: if the request names a color for a part, use that color for that part. Every other part uses these role colors (flat): primary = lavender #a495f0 (shade #7b69c6), secondary = pink #cd87d1, neutral = light grey #c4c4c4, white = off-white #f4f4f4.
Background: pure flat white #ffffff everywhere, NO ground shadow, no floor line, no column dividers, no labels. No text, no letters, no numbers, no logo, no sparkles, no hands, no characters, no faces (unless the object itself is a face). Each object fills about 70 percent of the image height.
Save the PNG into the current directory as sheet.png.

Object: ${request}`
}

/** 캐릭터 시트: 다섯 방향 한 줄, 웜 오프화이트 바탕. 첨부 순서는 (확정 그림) + 시리즈 참고 + 배치 그림(맨 끝). 문장은 docs/sheet-rules.md 2절 */
export function charSheetPrompt(request: string, hasBase: boolean): string {
  return `Create ONE image: a character turnaround sheet. It shows ONE real felt plush doll photographed from five angles, standing in a single row in one wide landscape image, same scale, same height, feet on the same line, evenly spaced, no overlap. Left to right: (1) front, (2) three-quarter view turned to its left, (3) pure side, (4) three-quarter view turned to its right, (5) back.

Attached pictures: ${hasBase ? "the FIRST picture is the approved design of this character. The front view must match it EXACTLY in proportions and silhouette. " : ""}the LAST picture is only a layout guide (five grey blobs show where the five full-body views go; do not draw the blobs, do not copy their shape). Any other pictures show sibling characters of the same series for material and style only; the new character must have its own silhouette, do not copy them.

Series look: one-head-tall chunky blob body, dot or arc eyes, small mouth, pink cheeks, short thick mitten arms (never long, never bent like an elbow), round feet, a landmark-themed hat on the head, felt texture with soft fuzz.
Rules for the five views:
- It is the same single doll in all five; only the camera angle changes.
- The footprint is round, so the side and back views are as plump and wide as the front.
- The hat and decorations rotate together with the body; the side and back views show their back faces.
- The back view has no face and no cheeks; only the arm tips and feet stick out.
- Arms stay short and thick in every view.
Background: one flat very light warm off-white (#f6f1ea) everywhere, no ground shadow, no floor line, no dividers. No text, no letters, no labels, no numbers, no sparkles.
Save the PNG into the current directory as sheet.png.

Character: ${request}`;
}

/** 결 기준으로 붙일 그림 이름(하네스 public/clay/ref/clay/personal/<이름>.webp). 요청한 물건과 같은 그림은 뺀다(그대로 따라 그림) */
const STYLE_REFS: [string, RegExp][] = [
  ["bell", /종|알림|bell/i],
  ["piggy", /돼지|저금|pig/i],
  ["home", /집|home|house/i],
  ["lock", /자물쇠|잠금|lock/i],
];
export const pickStyleRefs = (request: string, n = 2): string[] => STYLE_REFS.filter(([, re]) => !re.test(request)).slice(0, n).map(([name]) => name);

/** 도형 정의 방식에서 곧은 벽, 큰 모서리, 굵은 손잡이를 만드는 법. cylinder 의 bevel 은 하네스에서 작게 잘려 큰 모서리가 안 나온다(12-15 머그 실측) */
const dslTips = `
## 곧은 벽, 큰 모서리, 굵은 손잡이 (컵, 통, 상자 같은 물건)
- cylinder 의 bevel 은 1 을 줘도 모서리가 작게 잘립니다. 시트의 모서리 반지름이 높이의 10% 를 넘으면 cylinder 한 개로 만들지 않습니다.
- 큰 둥근 모서리가 있는 곧은 몸통: 몸통 cylinder 는 모서리 반지름 rc 만큼 안쪽으로 줄여(높이를 위아래 rc 씩 줄이고) 두고, 아래 모서리에 torus(큰 반지름 = 몸통 반지름 - rc, 작은 반지름 = rc)를 pos 높이 rc 에 놓아 둥글립니다. 바닥 가운데는 반지름 (몸통 반지름 - rc)인 얇은 cylinder 로 채웁니다. 위 모서리도 시트가 둥글면 같게 합니다. 벽은 반지름 하나로 곧게 둡니다(몸통을 부풀리거나 입구를 벌리지 않습니다).
- 손잡이는 torus 를 rot [90,0,0] 으로 세워 몸통 옆면에 반쯤 묻어 만듭니다. 작은 반지름 = 시트의 「구멍 둘레 살 두께」의 절반(높이 대비 비율 x 몸통 높이 / 2). 가늘게 만들지 않고, 구멍 크기는 시트와 같게 큰 반지름으로 맞춥니다.
`;

/** 첫 회차(도형 정의 방식)에 붙이는 글 */
export const dslSheetNote = `
## 기준 시트 (그림 첨부)
첨부한 그림 한 장은 이 아이콘의 기준 시트입니다. 같은 물건을 왼쪽부터 정면, 3/4, 옆모습으로 그렸습니다. 정의는 이 그림의 실루엣, 비율, 부품 배치, 색 역할을 최대한 똑같이 따라야 합니다. 그림에 없는 부품은 더하지 않습니다. 정면, 3/4, 옆모습이 모두 그림과 맞아야 합니다.
${dslTips}`;

/** 도형 정의 방식에 시트 색을 알리는 글. 정의에는 hex 를 쓰지 않고 sheet1, sheet2 ... 역할 이름만 쓴다(hex 는 서버가 sheetColors 로 넣음) */
export function sheetColorsNote(colors: readonly { hex: string; share: number }[]): string {
  if (!colors.length) return "";
  return `
## 이 시트의 색 (이 시트에서는 색 역할이 아래로 바뀝니다)
${colors.map((c, i) => `- sheet${i + 1} ${colorName(c.hex)} ${c.hex} (면적 ${Math.round(c.share * 100)}%)`).join("\n")}
부품의 color 에는 sheet1${colors.length > 1 ? `~sheet${colors.length}` : ""} 만 씁니다. primary, secondary, neutral, white 는 이 시트에서 쓰지 않습니다(앞의 「색 역할」 표와 colorNote 안내는 무시). 그림에서 부품의 색에 가장 가까운 sheet 번호를 고릅니다. 색 값은 이미 맞춰 있으니 hex 는 쓰지 않고, sheetColors 키도 쓰지 않습니다. 같은 sheet 색 안의 명암은 tone(soft, base, deep)으로 나눕니다. colorNote 는 빈 문자열입니다.
`;
}

type ScoreIn = { views: readonly number[]; mean: number; color?: ColorScore; prop?: PropScore; hole?: HoleScore; detail?: DetailScore; detailNotes?: string[] };
/** 점수 글: 실루엣 겹침 한 줄, 색 영역 겹침은 시점마다 묶음별 점수와 빠진 곳, 넘친 곳, 비율은 시점마다 어긋난 줄 묶음 */
export function scoreLine(kind: Kind, s: ScoreIn): string {
  const vs = viewsOf(kind);
  const sil = `실루엣 겹침: ${vs.map((v, i) => `${v.ko} ${s.views[i]}`).join(", ")}, 평균 ${s.mean} (1 이 완전히 같음, 기준 ${STOP_IOU})${kind === "char" ? ". 시트끼리 어긋나면 정면을 기준으로 삼습니다." : ""}`;
  if (!s.color) return sil;
  const c = s.color;
  const colors = `색 영역 겹침: ${vs.map((v, i) => `${v.ko} ${c.views[i]}`).join(", ")}, 평균 ${c.mean} (기준 ${STOP_COLOR}).
색 영역별(시트의 색 묶음마다 점수. 빠진 곳 = 시트에는 그 색이 있는데 모델에는 없는 넓이, 넘친 곳 = 모델에만 그 색이 있는 넓이, 괄호는 몰린 자리):
("색이 다름"으로 적힌 묶음은 모델 색이 시트 색과 달라 점수가 깎인 것입니다. 모양이 맞아도 색부터 맞춰야 합니다.)
${vs.map((v, i) => `- ${v.ko}: ${regionLine({ iou: c.views[i], regions: c.regions[i] ?? [] })}`).join("\n")}`;
  if (!s.prop) return `${sil}\n${colors}\n두 점수가 모두 기준을 넘어야 끝납니다.`;
  const p = s.prop;
  const js = judgedViews(kind);
  const hole = s.hole ? holeLine(s.hole.detail[HOLE_JUDGED[0]], s.hole.score) : "";
  const detail = s.detail ? detailBlock(s.detail, s.detailNotes ?? []) : "";
  return `${sil}
${colors}
비율: ${js.map((i) => `${vs[i].ko} ${p.views[i]}`).join(", ")}, 가장 낮은 값 ${p.score} (1 - 줄별 폭 차이의 최대, 기준 ${STOP_PROP} = 모든 줄의 폭 차이 ${STOP_WIDTH} 안). 세 점수가 모두 기준을 넘어야 끝납니다.
비율별(실루엣을 위에서 아래로 ${p.detail[js[0]]?.sheet.length ?? 0}줄로 나눠 잰 폭, 가장 넓은 폭 = 1. 아래는 시트와 어긋난 부위입니다. 그 부위의 폭을 시트 값에 맞추세요. 비율의 폭은 손잡이처럼 튀어나온 부품까지 합친 전체 폭이니, 그 폭을 몸통을 부풀려 채우지 말고 부품 길이로 맞춥니다):
${js.map((i) => `- ${vs[i].ko}: ${proportionLine(p.detail[i])}\n  모델 ${p.detail[i].model.join(" ")}\n  시트 ${p.detail[i].sheet.join(" ")}`).join("\n")}${hole ? `\n${hole}` : ""}${detail ? `\n${detail}` : ""}`;
}

/** 모양 세부 점수 글: 손잡이를 뺀 몸통 벽, 모서리 둥글기, 손잡이 굵기(detail.ts). 어긋난 곳이 있으면 어디를 어떻게 고칠지까지 */
function detailBlock(d: DetailScore, notes: readonly string[]): string {
  const head = `모양 세부: ${d.score} (기준 ${STOP_DETAIL}. 몸통 벽 ${d.wall}, 모서리 둥글기 ${d.corner}${d.ring == null ? "" : `, 손잡이 굵기 ${d.ring}`}. 정면과 옆 가운데 낮은 값)`;
  return notes.length ? `${head}\n${notes.map((n) => `- ${n}`).join("\n")}` : `${head}. 시트와 어긋난 곳이 없습니다.`;
}

const overlayGuide = `겹침 그림은 두 실루엣을 같은 크기로 맞춰 겹친 것입니다(회색 = 같이 찬 곳, 빨강 = 기준에만 있는 곳, 파랑 = 모델에만 있는 곳). 빨강은 모델에 더 채워야 할 곳, 파랑은 줄여야 할 곳입니다. 색 영역 그림은 같은 자리 맞춤으로 안쪽 색을 견준 것입니다(연한 색 = 시트와 모델이 같은 색인 곳, 진한 색 = 시트는 그 색인데 모델은 다른 색이거나 빈 곳, 짙은 회색 = 시트에는 없는데 모델만 찬 곳). 진한 색이 보이는 자리에 그 색 부품이 와야 합니다(예: 몸통 한가운데 진한 분홍 세로 띠 = 리본이 거기까지 이어져야 함). 실루엣이 맞아도 색 영역이 어긋나면 부품의 길이, 굵기, 자리가 틀린 것입니다. 폭 비교 그림은 두 실루엣의 높이별 폭을 높이와 가장 넓은 폭에 맞춰 가운데로 모아 겹친 것입니다(회색 = 같은 폭, 빨강 = 시트가 더 넓은 높이, 파랑 = 모델이 더 넓은 높이, 왼쪽 검은 눈금 = 기준을 넘은 줄). 몸통이 홀쭉하거나 뚜껑만 튀어나온 것, 바닥 모서리의 둥근 정도가 여기서 보입니다. 구멍 그림은 물체 안에 갇힌 바탕(고리 구멍, 손잡이 안쪽)만 따로 견준 것입니다(회색 = 같은 자리의 구멍, 빨강 = 시트에만 있는 구멍이라 모델에서 더 뚫어야 할 곳, 파랑 = 모델에만 있는 구멍이라 메워야 할 곳, 구멍이 없으면 빈칸). 세 그림에서 가장 큰 어긋남부터 고치세요.`;
const boardGuide = (kind: Kind) =>
  kind === "char"
    ? `첨부한 그림은 비교판입니다. 맨 윗줄은 기준 시트 다섯 방향(왼쪽부터 ${viewsOf("char").map((v) => v.ko).join(", ")}), 둘째 줄은 지금 모델을 Blender 로 같은 각도에서 찍은 그림, 셋째 줄은 겹침 그림, 넷째 줄은 색 영역 그림, 다섯째 줄은 폭 비교 그림, 여섯째 줄은 구멍 그림입니다. ${overlayGuide} 각도별 윤곽 폭이 시트와 3~5% 안으로 맞아야 합니다.`
    : `첨부한 그림은 비교판입니다. 위부터 정면, 3/4, 옆 줄이고, 칸은 왼쪽부터 기준 시트, 지금 모델을 Blender 로 찍은 그림, 겹침 그림, 색 영역 그림, 폭 비교 그림, 여섯째 칸은 구멍 그림입니다. ${overlayGuide}`;

/** 시트 픽셀 실측을 글로. 눈대중 대신 이 숫자로 치수를 잡게 한다 */
export function measureText(kind: Kind, measures: readonly (Measure | null)[]): string {
  const lines = viewsOf(kind).flatMap((v, i) => (measures[i] ? [`- ${v.ko}: 가로/세로 ${measures[i]!.aspect}, 높이별 폭(위에서 아래로, 가장 넓은 폭 = 1) ${measures[i]!.widths.join(" ")}`] : []));
  return lines.length ? `## 시트 실측 (픽셀로 잰 실루엣. 눈대중 대신 이 숫자를 따르세요)\n${lines.join("\n")}\n` : "";
}

/** 도형 정의 방식의 다음 회차: 비교판을 보고 정의를 고친다 */
export function dslFixPrompt(request: string, def: string, round: number, max: number, score: ScoreIn, note: string, measures = "", colors: readonly { hex: string; share: number }[] = []): string {
  const palette = colors.length > 0;
  return `당신은 클레이 3D 아이콘 모델러입니다. 아래 도형 정의로 Blender 에서 모델을 만들었고, 기준 시트와 견준 비교판을 첨부했습니다.

${boardGuide("icon")}

## 원래 요청
${request}

${measures}
${dslTips}
## 회차 ${round}/${max} 점수
${scoreLine("icon", score)}
${note ? `\n## 사용자 메모 (꼭 반영)\n${note}\n` : ""}
## 지금 정의
${def}

${palette ? `${sheetColorsNote(colors)}(색은 위 sheet 역할만 씁니다. 「색이 다름」이 나오면 그 부품의 sheet 번호를 시트 색에 가장 가까운 것으로 다시 고르세요. sheetColors 키는 그대로 두거나 빼도 됩니다.)` : "(도형 정의는 색 역할 넷(primary 초록, secondary 분홍, neutral 회색, white 흰색)만 씁니다. 「색이 다름」이 나오면 시트 색에 가장 가까운 역할을 다시 고르고, 가까운 역할이 없으면 colorNote 에 한 문장으로 적으세요.)"}

## 답
고친 정의 전체를 JSON 객체 하나로만 답하세요(설명, 코드펜스 없음). 형식과 규칙은 처음과 같습니다: id, name, motion, colorNote, parts. 색은 ${palette ? `sheet 역할(sheet1~sheet${colors.length})` : "역할(primary, secondary, neutral, white)"}과 tone 만 쓰고 hex 는 쓰지 않습니다. 같은 id 를 씁니다. 잘 맞는 부분은 건드리지 않고, 가장 크게 어긋난 곳부터 부품 크기, 위치, 개수를 고칩니다.
`;
}

/** Blender 파이썬 직접 방식. 돌릴 때 이 준비물이 이미 있다: 도형 도구(shapeGuide.ts), bpy, bmesh, math, Vector, mat(), smooth() */
const bpyRules = `## 환경
- Blender 5.x 헤드리스. 장면은 이미 비어 있습니다. 모델 부품만 만드세요. 조명, 카메라, 바닥, 월드, 렌더, 내보내기는 만들지 않습니다(바깥에서 같은 조명과 같은 카메라로 정면, 3/4, 옆을 찍습니다).
- 이미 들어 있는 것: 아래 「도형 도구」, bpy, bmesh, math, Vector(mathutils), mat(name, hex, rough=0.55, coat=0.0), smooth(obj).
  - mat: 클레이 재질 하나. 거칠기를 바꾸고 싶을 때만 씁니다. 보통은 도형의 색 자리에 "#53bd83" 같은 hex 를 바로 적습니다. 그림에서 본 색을 그대로 씁니다.
- 파일 읽기와 쓰기, os, sys, subprocess, open, exec, eval, 네트워크, bpy.ops.wm, 내보내기, 렌더는 금지이고 막힙니다. import 는 쓰지 않습니다(run() 도 없습니다).
- 부품 이름은 짧게. 그림에 없는 부품은 더하지 않습니다.
- 치수는 눈대중으로 잡지 않습니다. 아래 「시트 실측」 숫자에서 기준 길이 하나를 1.0 으로 두고(예: 몸 반폭) 높이별 폭과 옆 두께 비율을 계산해 씁니다. 스크립트 맨 위에 그 숫자를 변수로 적습니다.
- 부품은 따로 만들고 몸 표면의 법선 방향으로 반쯤 묻습니다(옆에서 떠 보이지 않게). 부품이 서로 닿거나 겹쳐 하나로 읽혀야 합니다.

${shapeToolGuide}`;

const charRules = `## 캐릭터 규칙
- 실제 펠트 인형 하나를 다섯 각도에서 찍은 시트입니다. 1등신 덩어리 몸, 점이나 호 모양 눈, 작은 입, 분홍 볼, 짧고 굵은 벙어리장갑 팔(팔꿈치처럼 꺾지 않음), 둥근 발.
- 정면 비율과 실루엣을 먼저 정확히 맞춥니다. 시트끼리 어긋나면 정면이 기준입니다.
- 발자국이 둥글어 옆과 뒤도 정면과 같은 통통한 폭입니다(옆 두께는 정면 폭의 0.65~0.8).
- 모자와 장식은 몸과 함께 돌아가야 하니 뒷면까지 입체로 만듭니다. 얼굴과 볼은 앞쪽(-y)에만 둡니다.`;

const sheetIntro = (kind: Kind) => (kind === "char" ? `첨부한 그림은 이 캐릭터의 기준 시트로, 같은 캐릭터를 왼쪽부터 ${viewsOf("char").map((v) => v.ko).join(", ")} 순서로 한 줄에 그렸습니다` : "첨부한 그림은 이 아이콘의 기준 시트로, 같은 물건을 왼쪽부터 정면, 3/4, 옆모습으로 그렸습니다");
const rulesOf = (kind: Kind, request: string) => `${bpyRules}\n\n${shapeExamples(request)}${kind === "char" ? `\n\n${charRules}` : ""}`;

export function bpyPrompt(request: string, kind: Kind = "icon", measures = ""): string {
  return `당신은 Blender 모델러입니다. ${sheetIntro(kind)}. 이 그림과 실루엣, 비율, 색이 똑같은 3D 모델을 Blender 파이썬 스크립트 하나(도형 도구로 쓴 build() 함수)로 만드세요.

${rulesOf(kind, request)}

## 요청
${request}

${measures}
## 답
파이썬 코드만 \`\`\`python 코드펜스 하나에 답합니다. \`def build():\` 를 정의하고 끝에서 부르지 않습니다. 설명은 코드 주석 한두 줄까지만.
`;
}

export function bpyFixPrompt(request: string, script: string, round: number, max: number, score: ScoreIn, note: string, kind: Kind = "icon", measures = ""): string {
  return `당신은 Blender 모델러입니다. 아래 스크립트로 모델을 만들었고, 기준 시트와 견준 비교판을 첨부했습니다.

${boardGuide(kind)}

${rulesOf(kind, request)}

## 요청
${request}

${measures}
## 회차 ${round}/${max} 점수
${scoreLine(kind, score)}
${note ? `\n## 사용자 메모 (꼭 반영)\n${note}\n` : ""}
## 지금 스크립트
\`\`\`python
${script}
\`\`\`

## 답
고친 스크립트 전체를 \`\`\`python 코드펜스 하나에 답합니다. 맨 bpy 로 쓴 부분은 될 수 있으면 도형 도구로 바꿉니다. 잘 맞는 부분은 그대로 두고 가장 크게 어긋난 곳부터 고칩니다.
`;
}
