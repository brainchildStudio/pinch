# 감정 프리셋 형식

캐릭터 팩의 감정 목록(id, 한글 이름, 자세, 표정, 소품)은 저장소에 두지 않고 JSON 파일로 따로 보관합니다.
핀치는 읽고 검사하는 코드만 갖고 있습니다. 짧은 보기는 `docs/presets/example.json`.

## 불러오는 곳

- 팩 만들기 3단계 왼쪽 「다른 프리셋 불러오기」에서 파일 고르기
- 브리지가 켜져 있으면 `~/Pinch/presets/` 폴더의 `.json` 목록에서 고르기 (`PINCH_PRESETS` 환경변수로 폴더 변경)

한 번 읽은 프리셋은 이 브라우저에 기억합니다.

## 형식

| 칸 | 뜻 |
|---|---|
| `name` | 프리셋 이름 |
| `emotions[]` | 감정 목록. 1~40개 |
| `emotions[].id` | 영문 소문자로 시작, 소문자, 숫자, 하이픈 24자까지. 파일 이름에 쓰임 |
| `emotions[].label` | 화면에 보이는 이름. 20자까지 |
| `emotions[].first` | `true` 면 「3종 먼저 뽑기」 후보. 모자라면 앞에서부터 채움 |
| `emotions[].pose` | `armL`, `armR`, `head` 각도(도). 빠진 값은 0. 가동 범위(팔 130도, 고개 35도) 밖이면 3단계에서 경고 |
| `emotions[].face` | 표정 이름. 기본 `smile` |
| `emotions[].prop` | 소품 이름 또는 없음. `block gift notebook pencil envelope glass ball` 이 기본 제공이고 나머지는 「소품 만들어야 함」 |
| `emotions[].exclaim` | `true` 면 머리 위에 느낌표 |
| `emotions[].frames` | 4개. 프레임별 덮어쓰기(`pose`, `scale`, `loc`, `rot`, `face`). 없으면 기본 움직임 |
| `faces` | 표정 이름 → 켜 둘 메시 이름 목록. 모델의 표정이 메시로 나뉜 경우에만 |
| `roles` | 뼈 이름 지정 `armL armR head spine`. 없으면 이름으로 짐작 |
| `rig` | `armAxis`, `headAxis`(`x y z`, 기본 `z`), `mirrorRight`(기본 `true`, 오른팔은 부호 반대) |

각도의 기준은 모델 뼈의 로컬 축입니다. 모델마다 달라서 `rig` 와 `pose` 값은 한 번 눈으로 맞춰야 합니다.

## 스티커 규격

- 320x320, 4프레임, 프레임 시간 320 / 260 / 320 / 260 ms, 무한 반복, 투명 배경, 한 장 150KB 이하
- 파일 이름 `{머리말}-{id}.webp`, `{머리말}-{id}-still.webp`, 묶음 `{머리말}-pack-{종 수}.zip`

## 렌더에 필요한 것

Blender 헤드리스(`BLENDER` 환경변수 또는 `/opt/homebrew/bin/blender`), `ffmpeg`, `img2webp`, `cwebp`(`brew install webp ffmpeg`).
