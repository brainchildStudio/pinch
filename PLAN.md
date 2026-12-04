# 클레이 스튜디오 M1 작업 지시 (2026-12-04)

## 목표
3D 캐릭터·클레이 아이콘을 골라 회전·각도를 맞추고 투명 PNG 로 받는 웹 편집기. AI(Claude·Codex 로컬 CLI)를 붙여 말로 장면을 조작하고 새 아이콘도 만든다.
하네스(lab/ai-design-harness)의 클레이 아이콘을 크게 키운 판이라고 생각하면 된다.

## 사용자 결정
- 위치: 새 레포 `~/Works_jiyu/lab/clay-studio` (개인 레인, `new-project` 스킬 규약: git init, 리모트 `git@github-personal:watiya/clay-studio.git`, 비공개 레포). 커밋 전 `git config user.email` 이 watiya noreply 인지 확인.
- 화면: 이전 샘플 의 편집기 짜임(Editor*.tsx, figma-screens.md: 왼쪽 목록, 가운데 3D, 오른쪽 설정, AI 패널)만 가져오고, 색·글꼴·모양은 하네스 토큰(`lab/ai-design-harness/src/tokens/`, `src/styles.css`)으로 새로 입힌다. 샘플 코드·그림·SVG 를 그대로 복사하지 않는다. 레포·화면·커밋 어디에도 참고 키트 이름을 쓰지 않는다.
- AI: 둘 다. (1) 말로 장면 조작 (2) 새 아이콘 생성.
- 캐릭터: 있는 것부터.

## 자산 (복사해서 `public/models/` 에)
| 캐릭터 | 원본 |
|---|---|
| 붐치 | `~/Works_jiyu/lab/app-ideas/boomchi-v2/3d/boomchi-direct.glb` (6차, 정본) |
| 호치 | `~/Works_team/brainchild-dandi-busan/public/models/hochi-v1.glb` (리그 판. 개인 `lab/app-ideas/boomchi-v2/3d/hochi/hochi.glb` 와 비교해 나은 쪽) |
| 솔치 | `~/Works_jiyu/lab/app-ideas/boomchi-v2/3d/solchi/solchi.glb` (사용자가 말한 「산치」는 기록에 없어 솔치로 봄) |
| 멘치 | `~/Works_team/brainchild-dandi-busan/public/models/menchi-v3.glb` |
| 단디 | `~/Works_team/brainchild-dandi-busan/public/models/dandi-v1.glb` |
팀 레포(`~/Works_team/**`)는 읽기·복사만. 절대 고치거나 커밋하지 않는다.

클레이 아이콘 12개: `lab/ai-design-harness/tools/clay/icons/*.json` + 빌더 `tools/clay/blender/clay_build.py` + 토큰 `tools/clay/clay-tokens.json` (presets.personal.clay). Blender 는 `/opt/homebrew/bin/blender` 헤드리스. `build_icon(icon, T)` 로 만든 뒤 glTF(.glb)로 내보내는 스크립트를 이 레포 `scripts/` 에 둔다(하네스 레포는 고치지 않는다, exec 로 불러 쓴다). 재질 색이 glb 에 살아 있는지 확인. 결 셋(clay·gloss·glass) 중 clay 는 필수, 나머지는 되면.

## 스택
Vite + React + TypeScript, pnpm, three + @react-three/fiber + @react-three/drei. 글꼴 Pretendard(명조 금지). 화면 문구는 `korean-prose` 스킬 로드 후 명사형.

## M1 기능 (완료 정의)
1. 자산 목록: 캐릭터 5 + 아이콘 12, 썸네일, 고르면 가운데에 뜸.
2. 뷰포트: 드래그 회전·확대. 오른쪽 패널에 회전 Y·X·Z 슬라이더(도 단위)와 프리셋(정면, 3/4, 옆, 뒤, 위에서), 카메라 거리·시야각, 배경(투명·단색), 조명 프리셋 2~3개.
3. PNG 내보내기: 투명 배경, 512·1024·2048, 파일명 `<자산>-<각도>.png`. 실제로 다운로드된 PNG 의 알파를 확인.
4. AI 패널(오른쪽 또는 아래 서랍): 에이전트 고르기(Claude, Codex). 로컬 브리지 서버(`server/`, Node)가 `claude -p` / `codex exec` 를 띄운다. API 키 없이.
   - 장면 조작: 현재 장면 상태 + 사용자 문장 → 에이전트가 JSON 동작 목록 반환(`rotate`, `preset`, `camera`, `background`, `light`, `select`, `export`) → 앱이 검증 후 적용. 스키마·파서는 순수 함수로 두고 vitest.
   - 새 아이콘: 문장 → 에이전트가 하네스 아이콘 DSL JSON(`tools/clay/dsl.ts` 규칙, hex 금지, 색 역할만) 작성 → 브리지가 Blender 헤드리스로 glb 생성 → 목록에 추가. 진행 상태 표시, 실패 시 이유 표시.
   - 브리지가 꺼져 있으면 패널에 실행 명령 안내(가짜 응답 금지).
5. `pnpm test` 통과, `pnpm build` 통과. Playwright 헤드리스로 화면 캡처 2~3장(`docs/shots/`) 남기기. 사용자 화면에 브라우저를 띄우지 않는다, 소리 금지.
6. README.md(실행법: `pnpm dev` + `pnpm bridge`), PROGRESS.md(한 일·남은 일).

## 하지 말 것
- em-dash 금지(주석·커밋 포함). 커밋 메시지 한국어, 끝에 Co-Authored-By 줄.
- TODO 자리표시·가짜 데이터·skip 테스트로 완료 처리 금지. 못 한 것은 PROGRESS.md 에 이유와 함께.
- 크레딧 드는 생성(Higgsfield, Hunyuan) 금지.

## 보고 (한국어)
만든 경로, 캡처 경로, 실제 확인한 것(PNG 알파, AI 두 모드 실제 한 번씩 돌린 결과), 남은 흠.
