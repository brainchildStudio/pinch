# Pinch 핀치

말로 요청하면 GPT 가 기준 그림 시트를 그리고, 그 시트를 기준으로 Blender 가 3D 아이콘·캐릭터를 빚는 웹 작업대.

```
요청 → GPT 그림 시트 → 시트 기준 Blender 모델링 → 비교 회차 → 사람 확인 → 자산 추가
```

1. **요청**: AI 탭 첫 화면에서 종류(아이콘 | 캐릭터)를 고르고 만들 것을 말로 적는다.
2. **시트**: 브리지가 `codex exec` 로 그림을 그린다(API 키 없음, ChatGPT 요금제). 아이콘은 정면·3/4·옆 한 장(흰 바탕), 캐릭터는 다섯 방향 한 줄(웜 오프화이트). 후보(기본 2장)에서 고르거나 다시 그리거나 내 그림을 올린다.
3. **모델링**: 에이전트(Claude, Codex. 모델 이름은 화면에서 바꿀 수 있고 빈칸이면 CLI 기본)가 시트와 시트 실측 숫자를 보고 모델을 만든다. 방식은 「도형 정의」(기본) 또는 「bpy 직접」(Blender 파이썬, 샌드박스 안에서 실행). 캐릭터는 bpy 직접만.
4. **비교 회차**: Blender 가 시트와 같은 시점을 정면 직교 카메라로 찍고, 「시트 | 모델 | 겹침」 비교판과 실루엣 겹침 점수(IoU)를 낸다. 에이전트가 비교판을 보고 고친다. 최대 3회 또는 0.9 를 넘으면 멈춘다.
5. **확인**: 비교판을 보고 「완성(자산 추가)」, 「한 번 더」, 메모 붙여 고치기. 넣은 자산은 각도·재질·고품질 렌더·투명 PNG 내보내기에 그대로 쓴다.

규칙은 `docs/sheet-rules.md`, 계획은 `.omc/plans/sheet-first-icon-1211.md`.
보조 도구: 말로 장면 바꾸기, 도형 정의로 바로 만들기(후보 1~3, 자기 검토), 각도·재질·세트 잠금·보관함·버전.
지시서는 `PLAN.md`, 진행은 `PROGRESS.md`.

## 실행

`pnpm dev` 는 계속 떠 있으므로 터미널을 둘로 나눠 실행한다.

터미널 1 (화면):

```bash
pnpm install
pnpm dev      # 화면 http://localhost:5173
```

터미널 2 (AI 브리지, AI 패널을 쓸 때만):

```bash
pnpm bridge   # AI 브리지 http://127.0.0.1:8787
```

새 아이콘까지 만들려면 터미널 2 에서 Fettle 레포 위치를 함께 준다.

```bash
HARNESS=/path/to/fettle pnpm bridge
```

브리지는 로컬 `claude -p` 와 `codex exec` 를 띄운다. API 키는 쓰지 않는다. 시트 흐름과 새 아이콘은 Blender 헤드리스(`/opt/homebrew/bin/blender`)와 Fettle 빌더가 필요하다. bpy 직접 방식은 macOS `sandbox-exec` 안에서만 돈다(네트워크 막음, 쓰기는 작업 폴더 `.bridge/runs/<id>/work` 하나, 홈 폴더 읽기는 막고 레포 `scripts/`·하네스·그 작업 폴더만 열어 둠). 작업 기록과 스크립트는 `public/` 밖 `.bridge/runs/` 에 두고, 화면이 보는 그림과 glb 만 회차가 끝날 때 검사해 `public/models/generated/runs/` 로 복사한다.
환경변수: `HARNESS`(Fettle 레포 위치, 새 아이콘 생성에 필수), `BLENDER`, `BRIDGE_PORT`, `PINCH_APP_PORT`(화면 포트, 기본 5173. 화면을 다른 포트로 띄우면 브리지에도 같은 값을 준다. 예: `PINCH_APP_PORT=5199 pnpm bridge`), `VITE_BRIDGE_PORT`(화면과 dev 서버가 부르는 브리지 포트).
브리지는 Host 가 `127.0.0.1:포트` 나 `localhost:포트` 인 요청만, Origin 은 앱 주소(`http://localhost:5173`, `http://127.0.0.1:5173`)만 받고, POST 는 `application/json` 이나 `application/octet-stream` 만 받는다. 같은 PC 의 다른 포트 페이지는 거부한다.
브리지는 켤 때마다 무작위 토큰을 만들어 `.bridge/token-<포트>`(권한 600)에 쓰고, 모든 요청이 `x-pinch-token` 헤더로 보내야 한다. 토큰은 `pnpm dev` 서버가 앱 페이지에만 건넨다(`/__pinch/token`, 같은 Origin 의 fetch 만). 그래서 화면은 `pnpm dev`(또는 `vite preview`)로 열어야 브리지를 쓸 수 있고, 브리지를 다시 켜면 화면이 새 토큰을 알아서 받는다. 브리지를 직접 `curl` 로 부를 때는 `-H "x-pinch-token: $(cat .bridge/token-8787)"` 를 붙인다.

## 확인

```bash
pnpm test    # 동작 파서, 아이콘 정의 검사, 프롬프트, 시트 겹침 점수와 요청 검사
pnpm build   # 타입 검사와 빌드
node scripts/shots.ts main   # 헤드리스 캡처와 PNG 알파 확인 (dev 서버 필요)
node e2e/sheet.ts            # 시트 먼저 흐름 캡처 (dev + 브리지 필요, 쓰는 법은 파일 머리)
node e2e/edit.ts             # 되돌리기, 팬, 일괄 zip, 재질 결, 애니메이션 확인 (dev 서버 필요)
```

## 구조

| 경로 | 역할 |
|---|---|
| `src/lib/scene.ts` | 장면 상태, 프리셋, 한계값, 파일명 |
| `src/lib/actions.ts` | AI 동작 스키마, 파서, 적용 (순수 함수) |
| `src/lib/history.ts` | 되돌리기 기록 (순수 함수) |
| `src/lib/dsl.ts` | 새 아이콘 정의 검사 (hex 금지, 색 역할만)와 모양 점검 |
| `src/components/` | 뷰포트(three), 자산 목록, 속성 패널, AI 패널 |
| `src/lib/sheet.ts` | 시트 먼저 흐름의 순수 함수: 마스크, IoU, 실측, 비교판, 요청 검사, bpy 스크립트 검사 |
| `src/app/SheetFlow.tsx` | AI 탭 첫 화면(요청, 시트, 모델링, 확인) |
| `server/sheetflow.ts` | 시트 그리기, 모델링 회차, 완성. 글은 `sheetPrompts.ts`, PNG 는 `png.ts` |
| `scripts/bpy_round.py` | 에이전트가 쓴 Blender 파이썬을 돌려 시점 그림과 glb 를 냄 |
| `scripts/shape_tools.py` | bpy 회차가 쓰는 도형 도구(ball, rbox, puff 등). icons-3d 의 common.py 사본 |
| `scripts/import-icons3d.ts` | icons-3d 세트 아이콘을 `public/models/icons3d/` 로 들여옴 |
| `server/` | 브리지(`index.ts`), 에이전트 실행(`agents.ts`), 프롬프트(`prompts.ts`), 생성 아이콘 삭제(`generated.ts`) |
| `scripts/export-icons.ts` | Fettle 아이콘 12개를 결별 .glb 로 내보냄 (`pnpm icons`) |
| `scripts/blender_export.py` | Fettle `clay_build.py` 를 exec 로 불러 .glb 생성. Fettle 은 읽기만 함 |
| `scripts/make-thumbs.ts` | 캐릭터 썸네일 (`pnpm thumbs`) |
| `public/models/` | 캐릭터 5 + 아이콘 12 x 3결. AI 로 만든 것은 `generated/`(gitignore) |

색과 글꼴은 `src/tokens.css`(Fettle 개인 프리셋 토큰)에만 둔다.
