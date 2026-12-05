// 에이전트에 보낼 글. 순수 함수라 테스트할 수 있다.
import type { SceneState } from "../src/lib/scene.ts";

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
- {"type":"select","asset":"자산 id"}  위 목록에 있는 id 만
- {"type":"export","size":512|1024|2048}  PNG 내보내기. 사용자가 저장, 내보내기, 받기를 말했을 때만

규칙: 사용자가 말하지 않은 것은 건드리지 않습니다. 순서대로 적용됩니다(자산을 바꾼 뒤 각도를 맞추고 내보내기). 할 수 없는 요청이면 {"actions":[]} 만 답합니다.

## 사용자 요청
${request}
`;
}

export function iconPrompt(request: string, existingIds: readonly string[], retry?: { previous: string; problems: readonly string[] }): string {
  return `당신은 클레이 3D 아이콘 디자이너입니다. 사용자의 설명에 맞는 아이콘 정의를 JSON 하나로만 답하세요. 설명, 인사, 코드펜스 없이 JSON 객체 하나만 냅니다.

## 정의 모양
{"id":"영소문자-하이픈 id","name":"한글 이름","motion":"bounce"|"wiggle"|"breathe"|"pop","colorNote":"색 안내 한 문장(없으면 빈 문자열)","parts":[ ...부품 3~12개 ]}

아이콘은 둥근 도형 몇 개의 조합입니다. 좌표는 x 오른쪽, y 깊이(카메라 쪽이 -y), z 위. 단위는 임의이고 빌더가 긴 변을 2.0 으로 맞춥니다. 바닥에 놓이는 물건이면 z 가 0 이상이 되게 합니다.

## 부품
{"shape":도형,"pos":[x,y,z],"size":[...],"rot":[도,도,도],"color":역할,"tone":"soft"|"base"|"deep","material":"accent","bevel":0~1,"mirrorX":true}
- shape 와 size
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
요청한 색이 이 넷에 없으면 가장 가까운 역할로 바꾸고, 그 사실을 colorNote 에 한 문장으로 적습니다(예: "노랑은 팔레트에 없어 흰색에 포인트 재질을 썼어요"). 요청한 색이 있으면 colorNote 는 빈 문자열.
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
## 사용자 설명
${request}
`;
}
