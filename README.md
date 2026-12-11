# Pinch 핀치

AI가 새 아이콘을 만들고, Blender와 이어서 고품질 렌더하고, 투명 PNG로 내보내는 3D 작업대. 3D 캐릭터와 클레이 아이콘을 골라 각도를 맞추고, 로컬 AI(Claude, Codex)에게 말로 장면을 조작하거나 새 아이콘을 만들게 한다.
지시서는 `PLAN.md`, 진행은 `PROGRESS.md`.

## 실행

```bash
pnpm install
pnpm dev      # 화면 http://localhost:5173
pnpm bridge   # AI 브리지 http://127.0.0.1:8787 (AI 패널을 쓸 때만)
```

브리지는 로컬 `claude -p` 와 `codex exec` 를 띄운다. API 키는 쓰지 않는다. 새 아이콘은 Blender 헤드리스(`/opt/homebrew/bin/blender`)와 하네스 빌더가 필요하다.
환경변수: `HARNESS`(하네스 레포 위치, 새 아이콘 생성에 필수), `BLENDER`, `BRIDGE_PORT`.
브리지는 Host 가 `127.0.0.1:포트` 나 `localhost:포트` 인 요청만, Origin 은 localhost 나 127.0.0.1 만 받고, POST 는 `application/json` 이나 `application/octet-stream` 만 받는다.

## 확인

```bash
pnpm test    # 동작 파서, 아이콘 정의 검사, 프롬프트
pnpm build   # 타입 검사와 빌드
node scripts/shots.ts main   # 헤드리스 캡처와 PNG 알파 확인 (dev 서버 필요)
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
| `server/` | 브리지(`index.ts`), 에이전트 실행(`agents.ts`), 프롬프트(`prompts.ts`), 생성 아이콘 삭제(`generated.ts`) |
| `scripts/export-icons.ts` | 하네스 아이콘 12개를 결별 .glb 로 내보냄 (`pnpm icons`) |
| `scripts/blender_export.py` | 하네스 `clay_build.py` 를 exec 로 불러 .glb 생성. 하네스는 읽기만 함 |
| `scripts/make-thumbs.ts` | 캐릭터 썸네일 (`pnpm thumbs`) |
| `public/models/` | 캐릭터 5 + 아이콘 12 x 3결. AI 로 만든 것은 `generated/`(gitignore) |

색과 글꼴은 `src/tokens.css`(하네스 개인 프리셋 토큰)에만 둔다.
