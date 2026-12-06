// 에이전트에 보낼 글. 순수 함수라 테스트할 수 있다.
import type { SceneState } from "../src/lib/scene.ts";
import type { IconStyle } from "../src/lib/dsl.ts";

export type AssetBrief = { id: string; name: string };

export function scenePrompt(state: SceneState, assets: readonly AssetBrief[], request: string): string {
  return `당신은 3D 캐릭터 편집기의 장면 조작 도우미입니다. 사용자의 말을 아래 동작 목록(JSON)으로만 옮기세요. 설명, 인사, 코드펜스 없이 JSON 하나만 답합니다.

## 현재 장면
${JSON.stringify(state)}

## 고를 수 있는 자산 (id: 이름)
${assets.map((a) => `${a.id}: ${a.name}`).join("\n")}

## 출력 형식
{"actions":[ ...동작 ]}

## 동작 (type 별)
- {"type":"rotate","x":도,"y":도,"z":도,"mode":"set"|"add"}  x, y, z 는 있는 것만. set 은 그 값으로 맞춤(-180~180), add 는 지금 값에 더함. y 양수는 정면이 화면 오른쪽으로 돌아감, x 양수는 위쪽이 카메라 쪽으로 기울어 위에서 본 모습이 됨.
- {"type":"preset","name":"front"|"three-quarter"|"side"|"back"|"top"}  정면, 3/4, 옆, 뒤, 위에서
- {"type":"camera","distance":2.5~12,"fov":15~60}  있는 것만. distance 가 작을수록 크게 보임.
- {"type":"background","mode":"transparent"}  또는 {"type":"background","mode":"solid","color":"#rrggbb"}
- {"type":"light","name":"soft"|"studio"|"rim"}  부드러운 빛, 스튜디오, 뒤쪽 빛
- {"type":"pose","name":"wave"|"cheer"|"jump"|"run"|"walk"|"dance"|"curious"|"lookup"|"shy"|"none"}  고정 자세: 손 흔들기, 만세, 점프, 달리기, 걷기, 춤, 갸웃, 올려다보기, 부끄러움, 기본 자세. 뼈 있는 마스코트(멘치, 호치, 타치, 소프치)에만 적용되고 다른 자산에서는 무시됨
- {"type":"select","asset":"자산 id"}  위 목록에 있는 id 만
- {"type":"export","size":512|1024|2048}  PNG 내보내기. 사용자가 저장, 내보내기, 받기를 말했을 때만

규칙: 사용자가 말하지 않은 것은 건드리지 않습니다. 순서대로 적용됩니다(자산을 바꾼 뒤 각도를 맞추고 내보내기). 할 수 없는 요청이면 {"actions":[]} 만 답합니다.

## 사용자 요청
${request}
`;
}

/** 후보 안 하나. n 번째(1부터) / 전체 total. 서로 다른 구도가 나오도록 안마다 방향을 준다 */
export type Variant = { n: number; total: number };
const VARIANT_HINTS = ["가장 정석적이고 한눈에 읽히는 형태", "실루엣을 단순하고 과감하게 줄인 형태(부품 수를 적게)", "디테일과 포인트 색을 더 살린 형태(색 역할 3개 사용)"];
export const variantNote = (v: Variant) => `이번 요청은 서로 다른 ${v.total}안 중 ${v.n}번째 안입니다. 다른 안과 구도와 실루엣이 확실히 달라야 합니다. 이 안의 방향: ${VARIANT_HINTS[(v.n - 1) % VARIANT_HINTS.length]}.`;

export type IconOpts = { style?: IconStyle; variant?: Variant; retry?: { previous: string; problems: readonly string[] } };

const PUFFY_GUIDE = `
## 결: 풍선 (이번 요청은 풍선 결로 만듭니다)
몸통을 도형 조합이 아니라 puffy 부품 하나로 그립니다. puffy 는 정면(xz 평면)에서 본 닫힌 외곽선을 베개처럼 부풀린 도형입니다. 풍선, 쿠션, 젤리 같은 통통한 결이 나옵니다.
- puffy 부품: {"shape":"puffy","outline":[[x,z],...],"size":[두께,거리],"pleat":0~1,"pos":[0,0,0],"color":역할,"tone":"deep","gradient":"soft"}
  - outline: 시계나 반시계로 이어지는 닫힌 외곽선 꼭짓점 [x, z] 6~16개. 정면 실루엣을 그대로 그립니다. 마지막 점은 첫 점으로 이어집니다(적지 않음). 변끼리 교차하면 안 됩니다. x 오른쪽, z 위, 한 변이 약 2.0~2.6 크기.
  - 모서리는 빌더가 둥글게 깎으므로 뾰족한 꼭짓점도 둥글어집니다. 대신 꼭짓점이 너무 촘촘하면 울퉁불퉁해지니 큰 굴곡만 점으로 찍습니다. 대칭 모양(하트, 종)은 좌우 같은 값을 적습니다.
  - size [두께, 거리]: 두께는 한쪽으로 부푸는 높이(0.5~0.8), 거리는 가장자리에서 꼭대기까지 닿는 거리(0.6~0.9). 둘 다 클수록 빵빵합니다. 두께는 외곽선의 짧은 쪽 길이의 절반보다 크게 잡지 않습니다.
  - pleat: 테두리 이음선 잔주름 0~1. 0.4 가 풍선 느낌. 매끈한 젤리는 0.
  - color, tone: 몸통 역할과 아래쪽 톤. gradient: 위와 오른쪽 끝 톤(soft, base, deep 중 하나. 흐름이 필요 없으면 키를 아예 적지 않습니다). 보통 tone "deep", gradient "soft" 로 아래는 진하고 위는 연한 색이 흐릅니다.
- 몸통 puffy 1개(많아야 3개)에 작은 부품(sphere, capsule, roundbox)으로 광택 점, 방울, 눈, 점 같은 디테일을 더합니다. 부품은 2~8개.
- 디테일 부품은 puffy 의 앞면(-y 쪽) 가까이, 몸통 안쪽에 놓습니다. puffy 두께의 절반쯤이 앞면 높이이므로 y 는 -두께*0.6 정도. 몸통에서 떠 있거나 비죽 튀어나오면 안 됩니다.
- 광택 점은 흰색(white) 작은 납작한 타원(sphere size [0.16,0.08,0.1])을 위쪽 왼쪽에.
- 풍선 결에서는 roundbox 로 몸통을 만들지 않습니다.
풍선 결 좋은 예(하트, 종):
{"id":"puffy-heart","name":"하트(풍선)","motion":"breathe","colorNote":"","parts":[
{"shape":"puffy","outline":[[0,-1.0],[0.6,-0.4],[1.05,0.15],[1.05,0.65],[0.72,0.95],[0.3,0.9],[0,0.55],[-0.3,0.9],[-0.72,0.95],[-1.05,0.65],[-1.05,0.15],[-0.6,-0.4]],"size":[0.6,0.75],"pleat":0.4,"pos":[0,0,0],"color":"secondary","tone":"deep","gradient":"soft"},
{"shape":"sphere","size":[0.16,0.08,0.1],"pos":[-0.5,-0.5,0.45],"rot":[0,0,25],"color":"white"}]}
{"id":"puffy-bell","name":"알림 종(풍선)","motion":"wiggle","colorNote":"","parts":[
{"shape":"puffy","outline":[[1.2,-0.95],[1.25,-0.6],[0.85,-0.45],[0.8,0.35],[0.55,0.85],[0,0.98],[-0.55,0.85],[-0.8,0.35],[-0.85,-0.45],[-1.25,-0.6],[-1.2,-0.95]],"size":[0.62,0.7],"pleat":0.4,"pos":[0,0,0],"color":"primary","tone":"deep","gradient":"soft"},
{"shape":"sphere","size":[0.24,0.24,0.24],"pos":[0,0,-1.12],"color":"white"}]}
`;

export function iconPrompt(request: string, existingIds: readonly string[], opts: IconOpts = {}): string {
  const { style = "clay", retry, variant } = opts;
  return `당신은 클레이 3D 아이콘 디자이너입니다. 사용자의 설명에 맞는 아이콘 정의를 JSON 하나로만 답하세요. 설명, 인사, 코드펜스 없이 JSON 객체 하나만 냅니다.

## 정의 모양
{"id":"영소문자-하이픈 id","name":"한글 이름","motion":"bounce"|"wiggle"|"breathe"|"pop","colorNote":"색 안내 한 문장(없으면 빈 문자열)","parts":[ ...부품 3~12개 ]}

아이콘은 둥근 도형 몇 개의 조합입니다. 좌표는 x 오른쪽, y 깊이(카메라 쪽이 -y), z 위. 단위는 임의이고 빌더가 긴 변을 2.0 으로 맞춥니다. 바닥에 놓이는 물건이면 z 가 0 이상이 되게 합니다.

## 부품
{"shape":도형,"pos":[x,y,z],"size":[...],"rot":[도,도,도],"color":역할,"tone":"soft"|"base"|"deep","material":"accent","bevel":0~1,"mirrorX":true}
- shape 와 size
  - puffy: 풍선 결 몸통 전용(풍선 결 요청일 때만 설명이 따로 붙습니다). 풍선 결 요청이 아니면 쓰지 않습니다.
  - sphere: [rx, ry, rz] 반지름 3개
  - roundbox: [가로, 깊이, 높이] 전체 길이 (납작한 판, 막대, 별 꼭짓점도 이것)
  - cylinder: [반지름, 두께] 축은 z (원판, 동전은 rot [90,0,0] 으로 눕혀 정면을 향하게)
  - capsule: [반지름, 전체 길이] 축은 z (획, 체크 표시, 막대. rot [0,각도,0] 으로 기울임)
  - torus: [큰 반지름, 작은 반지름] 축은 z
  - glyph: 글자 부품. {"shape":"glyph","pos":[..],"size":[글자 높이, 압출 두께],"text":"글자","font":"Pretendard","weight":900,"round":0.6,"color":..}
- rot, tone, material, bevel, mirrorX 는 필요할 때만. mirrorX 는 x 를 뒤집은 짝을 하나 더 만듦(pos 의 x 는 한쪽 값만 적음).
- material "accent" 는 동전, 자물쇠, 리본처럼 값어치가 있는 물건에만.

## 색 역할 (이 넷뿐, hex 색 값은 절대 쓰지 않습니다)
실제 색감(클레이 결, soft / base / deep):
- primary 초록: #acdfbf / #53bd83 / #009258
- secondary 분홍: #f0c0e2 / #d883c2 / #ad5698
- neutral 회색: #dedede / #c4c4c4 / #a4a4a4
- white 흰색: #fdfdfd / #f4f4f4 / #ebebeb
요청한 색이 이 넷에 없으면 가장 가까운 역할로 바꾸고, 그 사실을 colorNote 에 한국어 한 문장으로 적습니다(예: "노랑은 팔레트에 없어 흰색에 포인트 재질을 썼어요"). 요청한 색이 있으면 colorNote 는 빈 문자열.
- 초록, 파랑, 청록, 연두 계열: primary
- 빨강, 주황, 분홍, 보라 계열: secondary
- 노랑, 금색, 베이지, 크림: white 에 material accent(포인트 재질)와 tone 으로 결을 줌
- 검정, 갈색, 은색, 회청: neutral 의 deep, base
- 한 아이콘에 역할을 2~3개 씁니다. 큰 덩어리는 한 역할, 디테일과 포인트는 다른 역할. 같은 역할 안에서는 tone 으로 명암(바닥판은 deep, 앞면은 base, 하이라이트는 soft)을 나눕니다.

## 만드는 법
1. 실루엣을 먼저 잡습니다. 큰 부품 1~3개(몸통, 바탕판)로 전체 모양을 만들고, 작은 부품(표식, 장식)은 그 앞면(-y 쪽)에 얹습니다.
2. 부품은 서로 닿거나 겹쳐 하나의 덩어리로 읽혀야 합니다. 떠 있는 부품, 다른 부품 속에 통째로 묻힌 부품, 몸통에서 멀리 떨어진 부품은 금지.
3. 앞면 장식은 몸통보다 y 로 0.2~0.3 앞(더 작은 y)에 둡니다. 같은 깊이에 겹치면 면이 깜박입니다.
4. 별, 하트 같은 도형은 roundbox 나 capsule 을 rot 로 기울여 겹쳐 만들고, 가운데는 sphere 나 두꺼운 roundbox 로 채웁니다.
5. 모서리는 둥글게. roundbox 의 bevel 은 0.6~0.9 가 클레이답습니다.
6. 부품은 3~12개. 많다고 좋은 게 아닙니다.

## 예 (좋은 정의)
동전, 값어치 있는 물건은 accent:
{"id":"coin","name":"동전","motion":"bounce","colorNote":"","parts":[
{"shape":"cylinder","pos":[0,0,1],"size":[1,0.4],"rot":[90,0,0],"color":"secondary","material":"accent"},
{"shape":"cylinder","pos":[0,-0.2,1],"size":[0.72,0.12],"rot":[90,0,0],"color":"white"},
{"shape":"capsule","pos":[-0.27,-0.27,1],"size":[0.06,0.62],"rot":[0,-14,0],"color":"secondary","mirrorX":true},
{"shape":"capsule","pos":[-0.09,-0.27,1],"size":[0.06,0.62],"rot":[0,14,0],"color":"secondary","mirrorX":true},
{"shape":"capsule","pos":[0,-0.27,1.1],"size":[0.05,0.78],"rot":[0,90,0],"color":"secondary"},
{"shape":"capsule","pos":[0,-0.27,0.9],"size":[0.05,0.78],"rot":[0,90,0],"color":"secondary"}]}
방패와 체크, 큰 덩어리 둘 + 앞면 + 체크 표시:
{"id":"shield","name":"방패와 체크","motion":"pop","colorNote":"","parts":[
{"shape":"roundbox","pos":[0,0,1.6],"size":[1.45,0.7,1.0],"bevel":0.9,"color":"primary","tone":"deep"},
{"shape":"roundbox","pos":[0,0,1.0],"size":[1.02,0.7,1.02],"rot":[0,45,0],"bevel":0.9,"color":"primary","tone":"deep"},
{"shape":"roundbox","pos":[0,-0.3,1.62],"size":[1.05,0.3,0.75],"bevel":0.9,"color":"primary"},
{"shape":"roundbox","pos":[0,-0.3,1.1],"size":[0.7,0.3,0.7],"rot":[0,45,0],"bevel":0.8,"color":"primary"},
{"shape":"capsule","pos":[-0.24,-0.5,1.3],"size":[0.13,0.4],"rot":[0,-45,0],"color":"white"},
{"shape":"capsule","pos":[0.1,-0.5,1.46],"size":[0.13,0.72],"rot":[0,45,0],"color":"white"}]}
선물, 상자 + 뚜껑 + 리본(accent) + 매듭:
{"id":"gift","name":"선물","motion":"bounce","colorNote":"","parts":[
{"shape":"roundbox","pos":[0,0,0.6],"size":[1.7,1.7,1.2],"color":"primary"},
{"shape":"roundbox","pos":[0,0,1.4],"size":[1.86,1.86,0.42],"color":"primary","tone":"deep"},
{"shape":"roundbox","pos":[0,0,0.78],"size":[0.4,1.74,1.58],"color":"white","material":"accent"},
{"shape":"roundbox","pos":[0,0,1.42],"size":[1.9,0.4,0.46],"color":"white","material":"accent"},
{"shape":"sphere","pos":[-0.3,0,1.85],"size":[0.38,0.14,0.22],"rot":[0,-25,0],"color":"white","material":"accent"},
{"shape":"sphere","pos":[0.3,0,1.85],"size":[0.38,0.14,0.22],"rot":[0,25,0],"color":"white","material":"accent"}]}

${style === "puffy" ? PUFFY_GUIDE : "\n(결은 클레이 쌓기입니다. puffy 도형은 쓰지 않습니다.)\n"}
이미 있는 id 는 쓰지 않습니다: ${existingIds.join(", ") || "(없음)"}
${
  retry
    ? `
## 다시 쓰기
앞서 쓴 정의가 아래 이유로 걸렸습니다. 이유를 고친 정의를 JSON 하나로 다시 답하세요.
이유: ${retry.problems.join(" / ")}
앞서 쓴 정의: ${retry.previous}
`
    : ""
}
${variant ? `\n## 후보 안\n${variantNote(variant)}\n` : ""}
## 사용자 설명
${request}
`;
}

/** 자기 검토. 정면과 3/4 그림을 에이전트에게 보여 주고 고친 정의를 받는다. 그림은 에이전트 쪽에서 이미지로 붙는다. */
export function reviewPrompt(request: string, def: string, style: IconStyle, round: number, max: number): string {
  return `당신은 3D 아이콘 검수자입니다. 첨부한 그림 한 장은 가로로 이어 붙인 시트로, 왼쪽부터 정면, 3/4, 옆모습입니다. 이 그림은 아래 정의로 Blender 에서 실제로 그린 결과입니다. 그림을 눈으로 보고 판단하세요. 정의 숫자만 보고 짐작하지 않습니다.

## 원래 요청
${request}

## 결
${style === "puffy" ? "풍선 결(몸통은 puffy 도형, 통통하고 매끈하며 위가 연한 색 흐름)" : "클레이 쌓기(둥근 도형을 겹쳐 쌓은 클레이 덩어리)"}

## 지금 정의 (검토 ${round}/${max}회차)
${def}

## 살필 것
1. 떠 있는 부품: 몸통에서 떨어져 허공에 뜬 조각
2. 뾰족함: 찌르듯 뾰족한 모서리나 꼭짓점, 울퉁불퉁하거나 찢어진 외곽선
3. 한 색 몰빵: 한 색이 거의 전부이고 포인트나 명암이 안 보임
4. 모양이 요청과 안 맞음: 한눈에 요청한 물건으로 안 읽히거나 비율이 이상함
5. 싸 보이는 마감: 납작하고 단조로움, 광택과 입체감 부족, 디테일이 엉성함, 정면과 옆 모양이 크게 어긋남

## 답 (JSON 객체 하나만, 설명과 코드펜스 없이. issues 는 한국어로)
{"ok":true|false,"issues":["고칠 점 한 문장씩, 없으면 빈 배열"],"def":고친 정의 전체 또는 null}
- 눈에 띄는 흠이 없으면 ok true, issues [], def null.
- 흠이 있으면 ok false, issues 에 그림에서 본 흠을 쓰고(최대 4개), def 에 그것을 고친 정의 전체를 같은 형식(id, name, motion, colorNote, parts)으로 씁니다. 색은 역할만, 같은 id 를 씁니다. 고치지 않을 부분은 그대로 둡니다.
- 사소한 취향 차이로 고치지 않습니다. 확실히 나아질 때만 고칩니다.
`;
}
