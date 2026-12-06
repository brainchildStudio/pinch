# 진행

## 한 일 (M1)
- 새 레포 세팅, 지시서를 `PLAN.md` 로 복사
- 자산: 캐릭터 5(붐치 6차, 호치 리그 판, 솔치, 멘치 v3, 단디 v1) + 클레이 아이콘 12 x 3결(클레이, 글로시, 글래스). 아이콘은 하네스 `clay_build.py` 를 exec 로 불러 Blender 헤드리스로 .glb 내보냄. 재질 색이 .glb 에 살아 있음을 화면에서 확인
- 호치는 팀 레포 리그 판(1.3MB, 뼈대 1, 애니메이션 8)과 개인 판(2.4MB, 뼈대 없음) 중 앞의 것을 씀
- 화면: 왼쪽 자산 목록, 가운데 3D(끌어서 회전, 휠 확대, 점 격자 바탕, 내보내기 영역 표시), 오른쪽 속성(각도 Y·X·Z 숫자와 슬라이더, 프리셋 5, 카메라 거리·시야각, 배경 투명·단색, 조명 3, 재질 결 3, 내보내기)과 AI 탭
- PNG 내보내기 512, 1024, 2048, 파일명 `<자산>-<각도>.png`, 투명 배경. 내려받은 파일의 알파를 실측(모서리 알파 0)
- AI 브리지(`server/`): `claude -p`, `codex exec` 를 띄움. 장면 조작은 동작 JSON 을 받아 검증 후 적용, 새 아이콘은 정의 검사 후 Blender 로 만들어 목록에 추가. 꺼져 있으면 실행 명령 안내
- `pnpm test` 18개 통과, `pnpm build` 통과

## 한 일 (편집 기본기, 일괄 내보내기, 캐릭터 기능)
- 되돌리기·다시하기: `src/lib/history.ts` 순수 함수(vitest 9개). 선택 자산, 회전, 프리셋, 카메라, 팬, 배경, 조명, 재질 결 기록. 슬라이더·끌기·색 고르기는 한 단계로 묶고(포인터를 떼거나 0.5초 멈추면 끝), AI 동작 적용도 한 단계. ⌘Z, ⌘⇧Z(또는 ⌘Y), 상단 버튼
- 카메라 팬: 우클릭 끌기 또는 스페이스+끌기, 「화면 맞춤」으로 원위치. 내보내기 PNG 에 그대로 반영
- 일괄 내보내기: 왼쪽 목록에서 ⌘ 클릭, ⇧ 클릭, 체크 칸으로 여러 자산 고르기 + 각도 여러 개 + 512·1024·2048 -> zip(fflate). 진행 표시. 파일명 `<자산>-<각도>.png`
- 캐릭터 재질 결: 원본, 클레이, 글로시, 글래스. 원래 색과 무늬는 두고 거칠기·코팅·투과만 하네스 결 토큰 값으로 바꿈
- 애니메이션: glb 에 클립이 있으면(호치 8개) 고르기, 재생/멈춤, 시간 슬라이더. 멈춘 프레임 그대로 PNG 내보내기
- 실측(`node e2e/edit.ts`, 헤드리스): 되돌리기·다시하기, 팬이 PNG 에 반영, 재질 결 네 가지가 서로 다른 그림, 프레임별 다른 자세, 3 자산 x 3 각도 zip 을 받아 풀어 9장·모서리 알파 0

## 남은 것 / 흠
- 애니메이션 상태(고른 클립, 시간)는 되돌리기 기록에 넣지 않음. AI 동작에도 팬, 캐릭터 재질 결, 애니메이션이 없음
- 일괄 내보내기는 캐릭터를 기본 자세로 찍음(애니메이션 프레임은 현재 자산 한 장 내보내기에서만). 크기는 한 번에 한 가지
- 일괄 내보내기 진행 중에는 뷰포트에 자산이 차례로 바뀌어 보임(화면에 그려서 찍는 방식)
- ⇧ 클릭 범위 선택은 코드만 있고 헤드리스로 확인하지 않음(⌘ 클릭, 체크 칸은 확인)

## AI 아이콘 품질과 삭제 (12-05)
- 프롬프트(`server/prompts.ts`): 색 역할 4개와 실제 색감, 요청 색이 없을 때 가까운 역할로 바꾸고 `colorNote` 로 알리는 규칙, 만드는 법, 하네스 좋은 예 3개(동전, 방패, 선물)
- 생성 뒤 점검(`checkQuality`, `src/lib/dsl.ts`): 부품 수 3~12, 몸통에서 먼 부품, 떠 있는 부품, 묻힌 부품, 한 역할 몰빵. 걸리면 이유를 붙여 에이전트에게 한 번 다시 시킴. 다시 써도 남은 이유는 응답 목록에 적고 그대로 만듦(규칙 위반만 오류)
- AI 패널: 색 안내와 점검 메모, 만든 미리보기 PNG 를 응답에 보여 줌
- 삭제: `DELETE /api/generated/<id>` (`server/generated.ts`, 목록에 있는 생성물만, id 모양 검사). 왼쪽 목록의 생성 아이콘에 삭제 버튼(확인 한 번). `LeftPanel` 의 `onDeleted` 를 `App.tsx` 가 받아 목록에서 빼고 선택을 붐치로 돌려야 함
- 하네스 compare 는 안 씀: 기준 그림(GPT 이미지 생성, 크레딧)이 있어야 IoU 를 재는데 새 아이콘엔 기준이 없음. 대신 Blender 가 만든 정지 PNG 를 미리보기로 씀
- 전후 비교: `docs/shots/ai-icons/before-after.png` (요청 3개 x 에이전트 2개). 점검 한계: 상자는 회전을 무시한 대략치라 모양이 실제로 예쁜지는 못 가림

## 12-06 독립 결정 (킬른에서 넘어옴)
- 사용자 결정: 3D 는 킬른 작업대가 아니라 이 레포에서 독립 제품으로. 이름 **Pinch(핀치)** (빚기 핀치 → 굽기 킬른). 상표·도메인 확인 전, 레포 이름 변경(watiya/clay-studio → pinch)도 아직.
- 킬른에서만 자란 것(bench3d: tint·face·gizmo·groups·checks·actions·bridge·devModels, Wk3·Viewport3d·ViewGizmo, 샘플 마스코트 다섯)을 이쪽으로 되가져올 후보. 인계 `.omc/handoffs/from-kiln-1206.md`.
- 킬른 미커밋 아이콘 교체분: **Hunyuan 종만 가져옴**, 하네스 아이콘 12개 교체분은 버림. 아이콘은 puffy(풍선 결)로 새로 그림.

## 12-06 킬른에서 되가져옴
- 옮김: 주색 바꾸기(`src/lib/tint.ts`, 속성 「색」: 견본 6 + 직접 고르기 + 원본), 마스코트 표정 일곱(`face.ts`, 속성 「표정」, 캐릭터이고 표정 부품이 있을 때만), 보기 기즈모(`gizmo.ts` + `components/ViewGizmo.tsx`, 오른쪽 위 축 원과 돋보기·손). 킬른의 theme/kit/i18n·k-* 클래스는 안 가져오고 이 레포 토큰과 클래스로 다시 입힘. groups.ts·checks.ts 는 위 기능이 안 써서 안 가져옴
- `SceneState` 에 `tint`, `face` 추가. 되돌리기 기록에 들어감(표정 슬픔 -> 되돌리기 -> 윙크 확인). 표정 부품이 다 켜져 겹치던 문제(킬른 0acfa8c)는 `faceVisibility` 로 고른 표정 부품만 켜서 해결. 자산을 바꾸면 주색은 비움
- 기즈모는 뷰포트 바깥 형제 요소라 기존 끌기 회전·우클릭 팬·스페이스 팬·휠과 안 겹침(헤드리스로 확인). 확대·이동 끌기는 각도를 안 바꿈. 일괄 내보내기 중에는 기즈모를 숨김. 내보내기 PNG 에는 안 찍힘
- 마스코트 파일: 호치·멘치·단디는 킬른과 바이트 동일. 붐치(10MB -> 2.0MB)와 솔치(sheen 색을 바탕색으로 옮긴 판)는 킬른 것으로 교체, 썸네일 다시 찍음
- 종 아이콘: Hunyuan 판(`kiln/.omc/icon-revert-backup/.../icon-bell.glb`)으로 기존 Blender 종을 대체. 한 파일뿐이라 icons.json 의 종은 클레이 결만 있음(글로시·글래스 파일 삭제). 하네스 아이콘 12개 교체분·glass/gloss 는 안 가져옴
- 확인: `pnpm test` 58개 통과, `pnpm build` 통과, `node e2e/bench.ts`(dev 서버 필요) 11개 통과. 캡처 `docs/shots/1206/` 01~11
- 남은 흠
  - AI 동작(actions.ts)에 tint·face 가 없음. 공유 링크 해시에는 들어감
  - 표정은 킬른 마스코트 구성(Eyes*·Mouth*·Brows)에만 반응. 다른 캐릭터(호치 등)는 표정 칸이 안 보일 수 있음
  - 종은 결 비교(클레이·글로시·글래스)가 안 됨. `pnpm icons` 를 돌리면 종이 Blender 판으로 되돌아옴(export-icons 에 종 예외 필요)
  - 일괄 내보내기는 주색·표정을 현재 장면 값 그대로 쓰지 않음(자산마다 기본 표정, 주색은 모델 안 맞으면 무시)
  - 이름 말고 견본 색 6개는 임의 값(하네스 토큰 아님)

## 12-06 킬른 화면 구조 + 블루 톤
- 사용자 결정: 「킬른 구조 가져오고 색만 블루톤」. 기준 시안 `.omc/samples/kiln-blue/kiln-blue.png`, 색은 같은 폴더 `blue.css` 값을 `src/app/theme.css` 토큰에 직접 넣음(주황 자리 `--accent` 는 블루 #4d6bff).
- 옮김(킬른 읽기·복사만): `src/app/` 에 Wk3 -> `Pinch.tsx`, `Wk3Parts.tsx`, `Viewport3d.tsx`, `ViewGizmo.tsx`, `kit.tsx`·`kit.css`·`icons.tsx`·`theme.css`·`wk.css`·`wk3.css`. `src/lib/` 에 `checks.ts`(점수·점검, 테스트 포함)·`useHistory.ts`. `src/i18n/`(EN 기본, KO 전환, 쓰는 키 192개 + 핀치 전용 `p.*`).
- 클래스 접두는 `.kiln-app` -> `.pinch-app`. 저장 키는 `pinch:lang`, `pinch:doc`.
- 바꿈
  - 맨 위 바: 로고·이름 Pinch, Screen/3D/Icon 전환·프로젝트 칩·작업 이름 바꾸기 뺌. 단계는 Import > Refine > Export(킬른의 Fire 는 굽기라 핀치 단어로 바꿈). 가운데 주소 칸은 `자산 이름 / 각도`
  - Score·Issues·점검 탭 유지(배경은 팔레트 색만, 정면 시작, 그림자 0.4 이하, 1024 이상). 이유: 내보내기 전 점검이 핀치에도 의미 있고 기준 시안 구조가 같아짐. 「Bake」 단추는 `Export`(블루)로 바꿔 일괄 ZIP 내보내기에 연결. 점검에 걸리면 못 누름(「안전하게 고치기」로 풀림). PNG 한 장 내보내기는 점검과 무관하게 속성 탭에서 항상 가능. 맨 위 바에 `Share link`(장면 링크 복사) 추가
  - 데이터: 킬른의 IndexedDB 프로젝트·작업·가져온 파일 저장을 뺌. 장면(`state`, 크기, 각도, 낸 표시)은 localStorage `pinch:doc` 에 400ms 모아 저장, 공유 링크(`#s=`)가 있으면 그것이 먼저. 왼쪽 「Import other 3D」의 glb 는 이번 방문 동안만 유지(새로 고치면 사라짐), 썸네일은 아이콘 대신 큐브
  - 자산: `public/models` 마스코트 5(멘치 호치 붐치 단디 솔치 순서, 기본 선택 멘치) + 아이콘 12(Hunyuan 종 포함) + AI 가 만든 아이콘. 킬른 `public/samples` 는 안 가져옴
  - 바닥 그림자(킬른 `shadow`, 기본 0.3)를 장면 상태에 추가. 내보내기 PNG 에도 찍힘. 썸네일 촬영(`?thumb=`)은 0
  - 재질 결: 캐릭터와 가져온 파일은 `charFinish`(원본·클레이·글로시·글래스, 런타임), 결별 파일이 있는 아이콘은 `finish`(파일 교체), 종처럼 클레이뿐이면 칸을 숨김
- 유지한 핀치 기능: 일괄 ZIP(⌘ 클릭 여러 자산 x 각도 여러 개 x 크기, 진행 표시), 애니메이션(클립·재생·프레임 내보내기), 되돌리기·다시하기(⌘Z, ⌘⇧Z, 하단 막대 버튼), 주색·표정·보기 기즈모, AI 탭(Claude/Codex, 장면 조작 + 새 아이콘 + 생성 아이콘 삭제 확인), 썸네일 촬영 모드(`pnpm thumbs`)
- 뺌: 옛 화면(`App.tsx`, `components/*`, `app.css`, `tokens.css`), 배경 직접 고르는 색(점검이 「팔레트 밖」을 오류로 잡아서), 「배경색 넣기」 체크(단색 배경이면 넣고 투명이면 투명), `e2e/bench.ts`(`e2e/blue.ts` 가 대체)
- 확인: `pnpm test` 70개 통과, `pnpm build` 통과, `node e2e/edit.ts`(되돌리기·팬·결 넷·애니메이션·ZIP 9장) 통과, `node e2e/blue.ts` 캡처 7장 `docs/shots/1206-blue/`. dev 는 이미 떠 있던 5199 서버로 `BASE=http://localhost:5199`
- 남은 흠
  - `wk.css`(1249줄)에 화면 작업대 전용 규칙이 그대로 남아 안 쓰는 선택자가 많음(정리 안 함)
  - 가져온 glb 는 저장·썸네일 없음. AI 동작에 shadow·tint·face 없음
  - `scripts/shots.ts` 는 옛 화면 기준이라 안 맞음
  - 상태 막대 오른쪽 「Pinch palette」는 킬른 「Default style」 자리를 채운 문구일 뿐 실제 스타일 선택은 없음

## 12-06 가져온 3D 남기기 + Blender 폴더
- 가져온 glb 보관: `src/lib/imports.ts`(IndexedDB `pinch-imports`, Blob 그대로). 가져올 때 정면 한 장을 160px PNG(dataURL)로 찍어 목록 아이콘으로(`shoot`, 뷰포트 override 로 정면을 잠깐 띄움). 이름 바꾸기(항목의 연필 또는 이름 더블클릭, Enter·Esc), 삭제(확인 한 번). 장면 저장(`pinch:doc`)이 가져온 자산을 가리켜도 목록 로딩(자산 + IndexedDB)이 끝난 뒤에 확인하므로 복원됨
- Blender 폴더: 브리지가 지켜보는 폴더(기본 `~/Pinch/inbox`, 환경 변수 `PINCH_INBOX`, 없으면 만듦). `server/inbox.ts`: 폴더 훑기, 쓰이는 중인 파일(600ms 이내)·빈 파일·점 파일 제외, 읽기 경로는 폴더 안으로 가둠(`safeName`, `resolveInside`). `GET /api/inbox`(목록, 변환 중, 변환 오류), `GET /api/inbox/file?name=`
- `.blend`: 브리지가 1초마다 훑어 새 것·바뀐 것을 `scripts/blend_to_glb.py`(Blender 헤드리스, 애니메이션·꼭짓점 색·재질·모디파이어 적용)로 `.converted/<이름>.glb` 에 내보냄. 반쯤 쓴 파일을 안 읽게 임시 이름으로 쓴 뒤 바꿈. 변환 실패는 같은 수정 시각에서 다시 시도하지 않음
- 화면: 1.5초마다 폴링(SSE 대신 단순한 쪽). 같은 이름은 같은 자산(`inbox-<이름>`), 지금 보고 있으면 각도·카메라(장면 상태)는 두고 모델만 다시 불러옴. 첫 훑기는 조용히 목록에만, 이후 새로 온 파일은 선택까지(캐릭터 탭으로). 이미 반영한 수정 시각은 localStorage `pinch:inbox-seen`(지운 파일이 되살아나지 않음). 왼쪽 「Import other 3D」에 「Blender 폴더」 줄(경로, 연결 점, 폴더 경로 복사, 변환 중·실패 표시). 브리지가 꺼져 있으면 「Bridge off」 안내만
- 같이 고침: 브리지가 `src/i18n` 디렉터리 import 때문에 안 켜지던 것(`../i18n` -> `../i18n/index.ts`, `index.ts` 의 `./en.ts`)
- 확인: `pnpm test` 81개(새 11: 경로 가둠·훑기·변환 대상·id·변경 판정·이름 정리), `pnpm build` 통과, `node e2e/import.ts` 20개(가져오기 -> 새로 고침 뒤 남음·썸네일·복원 화면 동일, 이름, 삭제, inbox glb 반영, 덮어쓰기 때 각도 유지·모델 교체, `.blend` 변환·클립 유지, 폴더 밖 경로 404). 캡처 `docs/shots/1206-import/`
- 쓰는 법: Blender 에서 File > Export > glTF 2.0(.glb) 로 `~/Pinch/inbox` 에 같은 이름으로 저장하면 화면이 바뀜. 또는 .blend 를 그 폴더에 저장하면 브리지가 변환
- 남은 흠
  - 지금 보는 자산이 갱신되면 썸네일은 옛 것 그대로(다른 자산을 볼 때 갱신분부터 새로 찍음)
  - 이름을 바꾼 inbox 자산도 파일이 갱신되면 이름은 유지, 파일 이름이 바뀐 것은 새 자산으로 들어옴
  - 가져온 자산은 `pnpm bridge` 가 없어도 남지만 inbox 반영은 브리지가 켜져 있어야 함. 일괄 내보내기 중에는 썸네일을 찍지 않음
  - Blender 5.3 에서만 확인(꼭짓점 색 옵션 이름은 4.2 이상)

## 12-06 고퀄 렌더
- 내보내기 구역 「PNG 내보내기」 아래에 「고퀄 렌더」(빠름 48 spp / 최종 128 spp, 크기는 내보내기 크기). 지금 화면 한 장만. 기존 PNG·일괄 ZIP 은 그대로
- 흐름: 웹이 같은 순간에 웹 PNG 와 glb 를 뽑음 -> 브리지 `POST /api/hq`(본문 glb, 장면 값은 `x-pinch-hq` 헤더) -> `scripts/hq_render.py`(Blender 헤드리스, Cycles, Metal GPU 없으면 CPU, 노이즈 제거) 가 선형 EXR 로 그림 -> `scripts/hq_post.py` 가 three ACESFilmic 식 + 노출 -> sRGB, 접지 그림자 정리, 단색 배경이면 합성 -> PNG. 진행은 단계(보내기·준비·렌더·후처리)와 경과 초. 끝나면 웹 PNG 대비 모달 + 내려받기(`<자산>-<각도>-hq.png`). 브리지가 꺼져 있으면 AI 탭처럼 안내(`pnpm bridge`), 동시 요청은 `409 busy`, 실패는 Blender 끝 로그를 이유로 보여 줌. 결과 PNG 는 임시 폴더 `pinch-hq` 에 최근 6개만
- 방식 선택: **웹에서 GLTFExporter 로 장면 모델을 glb 로 보냄**(`ViewportHandle.exportGlb`). 이유: 주색 tint(색상각 계열)·표정(켜진 부품만)·애니메이션 자세·회전·팬·재질 결(clearcoat·transmission 확장 포함)·IndexedDB 가져온 것·생성 아이콘·inbox 가 자산 경로 해석이나 규칙 이식 없이 웹과 같게 나옴. Blender 쪽엔 카메라·조명·접지·톤만 있음. 원본 재질 참조(`userData.origMaterial`)는 내보내는 동안만 치움
- 톤 한 곳: `src/lib/render-config.ts` 의 `TONE`(ACESFilmic, 노출 1)을 웹 Canvas 가 쓰고 같은 값을 요청에 실어 브리지가 받음. 웹 조명 세기(`WEB_LIGHTS`)도 여기서 읽음. Cycles 광량은 soft 가 시안 (d)안(월드 0.45, 키 1000, 필 200, 림 450), studio·rim 은 웹 세기 비율로 환산(색 차이는 안 맞춤)
- 노출 배율 `HQ_EXPOSURE_CAL`: 시안 0.39 에서 파랑 멘치가 ΔE 4.3 이라 0.31~0.39 를 다시 훑어 0.36 으로(0.35~0.37 이 최소)
- 그림자: Cycles 접지판(shadow catcher)을 웹 그림자 판 높이(-1.02, 팬 따라 이동)에 두고, 발밑 타원(카메라 거리·시야각·팬에 맞춰 계산) 밖은 지움, 알파에 `그림자 슬라이더 / 0.3` 을 곱함(0 이면 없음, 기본 0.3 이면 Cycles 그대로)
- 시안 파일(`.omc/samples/hq-render`)은 그대로. 정본은 `scripts/hq_render.py`, `hq_post.py`, 색 차이 재는 `hq_compare.py`
- 확인: `pnpm test` 88개(새: 조명 환산·타원·Blender 값·요청 검사·파일명·한 번에 하나·출력 줄 읽기·결과 정리), `pnpm build`, `node e2e/hq.ts`(dev 5199 + 브리지) 멘치(파랑+윙크)·종·가져온 glb. 웹 PNG 대비 ΔE: 멘치 2.1, 종 0.6, 가져온 호치 2.35(빠름·최종 같음). 시간(1024px, 이 맥 Metal, 버튼 누른 뒤 모달까지): 빠름 약 9~10초, 최종 약 11~12초. 캡처 `docs/shots/1206-hq/`(웹·고퀄 PNG, 비교판 `*-sheet.png`, 진행·모달·Bridge off)
- 남은 흠
  - 멘치 파랑은 웹보다 채도가 조금 낮음(dS -0.05, 포화 파랑이 톤 곡선에서 눌림)
  - studio·rim 조명, 글로시·글래스 결, 2048px 은 ΔE 를 재지 않음
  - 진행은 샘플 단위 퍼센트 없이 단계와 경과 초만(Cycles 가 배경 실행에서 샘플 로그를 안 줌)
  - 재생 중이면 누른 순간의 자세로 그림(애니메이션 한 프레임). 고퀄은 장면 한 장 전용이라 클립 연속 렌더 없음
  - 웹 환경광(Lightformer)과 Cycles 월드는 다른 모델이라 반사 하이라이트 모양은 다름

## 12-06 풍선 결 + 자기 검토
- 풍선 결(puffy): `src/lib/dsl.ts` 가 puffy 도형(outline 3~40점·교차 검사, size 2, pleat 0~1, gradient 톤)을 받고 `checkQuality(def, style)` 이 결을 앎(풍선인데 puffy 없음, puffy 4개 이상). 프롬프트(`server/prompts.ts`)에 결 선택(clay | puffy), 풍선 레시피와 하네스 좋은 예(하트, 종). AI 탭에 「결」(클레이 쌓기 / 풍선 결)과 「자기 검토」 스위치.
- 파일 크기: `scripts/blender_export.py --maxkb 600` 이 한도를 넘으면 Decimate(풍선 몸통 많이, 작은 부품 0.3 이상)로 줄여 다시 내보냄. COLOR_0 유지, Draco 안 씀(뷰어가 해제기를 못 받음). 하나 520~590KB.
- 주색 바꾸기: 꼭짓점 색 재질은 꼭짓점 색 평균을 대표색으로 보고 같은 계열 꼭짓점만 옮김(`retintVertex`, 테스트 2개). `Viewport3d.tsx` 가 색을 옮긴 복제 지오메트리를 씀.
- 자기 검토: 아이콘 정의를 쓴 뒤 Blender 로 정면·3/4 그림(512, `--views`)을 찍어 에이전트에게 이미지로 보여 주고 흠(떠 있음, 뾰족함, 한 색 몰빵, 모양 불일치, 싸 보이는 마감)과 고친 정의를 받음. 최대 2번 고치고 멈춤, 회차별 그림과 지적을 AI 탭에 보여 줌. 끄기: 스위치(`review:false`). 그림은 `public/models/generated/review/`(삭제 시 같이 지움).
  - 이미지 넘기기: claude -p 에는 이미지 옵션이 없어 `--input-format stream-json` 에 base64 이미지 블록, 출력은 `--output-format stream-json --verbose` 의 result 줄. codex exec 는 `-i <파일>` 이고 프롬프트는 stdin(위치 인자를 주면 -i 가 삼킴).
- 실측(`node e2e/puffy.ts`, 5199 + 브리지): 종·하트 x claude·codex. 결과 `docs/shots/1206-puffy/` (`compare.png` 회차별 비교, `*-ai.png` AI 탭, `result.json`).
- 남은 흠: codex 는 검토에서 거의 항상 「고칠 점 없음」, 하네스 예와 거의 같은 그림. claude 는 고침이 규칙 위반(gradient 값 등)이면 버림. 고침이 늘 나아지진 않음(하트 2회차 하이라이트가 오히려 어색). 풍선 몸통 테두리에 잔주름 노이즈가 보일 때 있음. 검토 그림은 clay 결 기준.

## 12-06 후보 고르기 · 형태 확인 · 보내기 전 요약 · 에이전트 전용 카메라
- 후보 고르기: 새 아이콘은 후보 1~3안(기본 3). 에이전트가 안마다 정의를 따로 쓰고(`VARIANT_HINTS`), Blender 가 안마다 미리보기 시트와 클레이 glb 를 만듦. AI 탭에 나란히 보이고 「화면에서 보기」(임시 자산으로 뷰포트에 올림)와 「이 안으로 진행」을 고름. 고른 안만 자기 검토·빌드·추가(`POST /api/icon/pick`). 고르지 않은 안은 `public/models/generated/candidates/<id>/` 에 남고(gitignore) AI 탭 「보관한 후보」에서 다시 엶(`GET /api/candidates`). 후보 1이면 예전 한 번에 흐름.
- 형태 확인: 뷰포트 도구줄 「형태만」(한 색 회색 클레이), 「와이어」, 「한 바퀴」(3.5초). 보기만 바꾸고 내보내기(PNG·glb)에는 안 섞임(`Exporter` 가 잠시 끔).
- 보내기 전 요약: `src/lib/aiplan.ts`(순수 함수, 테스트 있음)가 후보 수·검토 최대 2번·에이전트 호출·Blender 렌더 수·예상 분을 계산, 확인 카드에서 「진행」「취소」. 진행 중엔 단계 표시와 장면 동작이 바꾸는 자리(각도·조명·배경 등) 강조(`data-ai-target`, `data-ai-flash`).
- 에이전트 전용 카메라: 검토·미리보기 그림은 Blender 가 정면·3/4·옆 세 시점을 한 장 시트로 합침(`blender_export.py --views ... --sheet`). 사용자 편집 카메라는 안 건드림. 검토 회차는 `{n, sheet, issues, ok}`.
- 확인: `pnpm test`, `pnpm build`, `BASE=http://localhost:5190 node e2e/aiflow.ts`(브리지 `BRIDGE_PORT=8790`, 화면 `VITE_BRIDGE_PORT=8790`). 캡처 `docs/shots/1206-ai-flow/`(01~15). 실제 생성 1건(claude, 작은 로켓, 후보 3, 검토 켬).
- 남은 흠: `e2e/puffy.ts` 는 확인 카드·시트 파일명 이전 기준이라 낡음. codex 경로는 안 돌림. 예상 시간(`EST`)은 한 번 실측만으로 맞춤.
