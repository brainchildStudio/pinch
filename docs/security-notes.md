# 브리지 보안 메모

2026-12-15 점검(H1, H2, M1, L1, L7)에서 고친 것과 아직 남은 것.

## 고친 것

- H2: `readRun` 이 run.json 을 읽을 때마다 id(요청한 id 와 같아야 함), sheet(`SHEET_URL` + 시트 폴더 안), 회차 주소(그 run 폴더 주소만), agent, method 를 검사한다. 작업 기록은 샌드박스가 쓸 수 없는 `.bridge/runs/<id>/` 에 있고, 샌드박스 쓰기는 그 아래 `work/` 하나뿐이다.
- H1(부분): 샌드박스 프로필이 홈 폴더 읽기 전체를 막고 레포 `scripts/`, 하네스, 그 작업 폴더만 연다. 작업 폴더가 `public/` 밖이라 앱 Origin 으로 서빙되지 않는다. 결과 파일은 이름, 일반 파일, 크기, 매직 바이트를 확인한 것만 밖으로 나온다. bpy 스크립트 검사는 import 허용 목록(bpy, bmesh, math, mathutils)과 `bpy.ops` 이름공간 허용 목록으로 바꿨다(문자열 검사라 진짜 방어선은 샌드박스).
- M1, L7, L1: 허용 Origin 은 앱 주소(기본 5173, `PINCH_APP_PORT`)만. 브리지가 켤 때 만든 토큰을 `x-pinch-token` 으로 요구한다. 토큰은 `.bridge/token-<포트>`(600)에 있고 dev 서버가 같은 Origin 의 fetch 에만 건넨다(`Sec-Fetch-Site: same-origin`). Origin 없는 다른 페이지 요청(`Sec-Fetch-Site` cross-site, same-site)도 거부한다.

## 남은 설계안: (deny default) 샌드박스

지금 프로필은 `(allow default)` 바탕이라 프로세스 실행과 mach 서비스가 열려 있다(`open`, `osascript`, `launchctl` 실행만 막음). 완전한 해법:

1. `(version 1)(deny default)`, `(allow process-exec (literal <blender 실행 파일>))`, `(allow process-fork)`, `(allow sysctl-read)`, `(allow file-read* (subpath "/System") (subpath "/usr/lib") (subpath "/Library/Frameworks") (subpath <Blender 앱>) (subpath <레포 scripts>) (subpath <하네스>) (subpath <작업 폴더>))`, `(allow file-write* (subpath <work>) (subpath <임시 폴더>))`, 필요한 `mach-lookup` 만.
2. Blender 가 헤드리스에서 필요로 하는 mach 서비스와 읽기 경로는 `sandbox-exec -p ... -- blender -b ...` 를 한 번 돌려 `log stream --predicate 'sender == "Sandbox"'` 의 deny 기록으로 모은다(`(deny default (with report))` 로 먼저 시험). 이 작업은 실제 Blender 실행이 필요해 아직 하지 않았다.
3. 끝나면 `tests/sheetflow.test.ts` 의 프로필 문자열 시험에 「deny default 로 시작」을 더한다.

## 남은 것(이번 범위 밖)

- 앱 `index.html` 에 CSP 없음(L5). 5173 이 브리지가 믿는 Origin 이라 앱에 XSS 가 나면 토큰도 읽힌다.
- 예전 위치(`public/models/generated/runs/`)의 옛 작업은 더 이어 할 수 없다(그림 파일은 그대로 보임). 필요하면 폴더를 `.bridge/runs/` 로 옮기고 회차 주소가 `/models/generated/runs/<id>/...` 인지 확인한다.
- M2(HQ 렌더 glb 외부 URI), M3(codex 사용자 설정), M4(인박스 .blend 자동 실행), L2~L6, L8.
