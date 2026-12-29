# 화면 단순화 점검 목록 (`simple-by-default@1`)

- 관측 시점: 2026-12-27 (작업 저장소 코드 기준)
- 적용 기준: `docs/agents/rubrics.json`의 `simple-by-default@1`, `observe-again@1`, `ui-usability@1`
- 유지 경계(줄이지 않음):
  - 첫 사용 1회 동의(만 14세 이상 본인 / 보호자 함께, `CameraFlow.tsx`)
  - 약한 식별 후보 유보 안내(`claim-within-evidence@1`, `PlantResultView.tsx`)
  - 되돌릴 수 없는 삭제·공유 확인 모달
  - 선생님·관리자 도구(삭제가 아니라 일반 이용자 첫 화면에서 분리)
- 범위 참고: 실제 `src/` 수정은 활성 검사 `R-TEST-WITH-SRC`(src 변경 시 `tests/` 동반 변경) 때문에 `tests/` 소유권을 포함한 후속 티켓으로 나눠 진행한다. 현재 캠프 화면은 `src/components/camp/`가 아니라 `src/components/lens/Camp*.tsx`에 있다.

---

## 1. 한눈에 보는 우선순위

| 순위 | 영역 | 대상 파일 | 지금 과한 것(선택지·글) | 줄이고 바꿀 방향(아이콘·이미지·도식) |
|---|---|---|---|---|
| P0 | 캠프 | `src/components/lens/CampBoardView.tsx`, `CampMissionDashboard.tsx` | 첫 카드 위에 도구 5개·보기 전환 3개·필터 2행·타이머·3단계 글이 쌓임 | 학생 화면엔 `카드 올리기` + `스티커 판` + `사진 벽면`만. 발표·QR·방 만들기·도감·타이머는 선생님 메뉴 1개로 이동 |
| P0 | 렌즈 결과 | `src/components/lens/PlantResultView.tsx`, `SpeciesDeepDive.tsx` | 저장 버튼 2중 노출, 경고 2문단 연속, 도감 5개 섹션 전부 펼침, `한 장 더` 버튼 부재 | 하단 주 행동 1개(`한 장 더`), 생육 환경은 햇빛·물·장소 아이콘 3칸 계기판, 긴 글·Q&A는 기본 접힘 |
| P1 | 렌즈 촬영 | `src/components/lens/CameraFlow.tsx` | 상단 EXIF 배너(동의 카드와 중복), 대기 문단, 무료 서버 안내 상시 노출, 버튼 6개 | 중복 배너 제거, 뷰파인더 잎·꽃 가이드 도식(SVG), 셔터 독 2버튼(`앨범`·`셔터`), 서버 깨움 안내는 실제 대기 중에만 |
| P1 | 도감 목록 | `src/components/lens/GuideListView.tsx` | 겹치는 서식지 필터 칩 6개, 카드당 텍스트 5줄, 사진 없는 종 텍스트 박스 | 겹치지 않는 아이콘 칩 4개, 카드엔 사진·이름·아이콘 배지 1개만, 사진 없는 종은 서식지 SVG 일러스트 |
| P1 | 렌즈 홈·계정·보관함 | `src/components/lens/LensApp.tsx`, `AccountSheet.tsx`, `VaultView.tsx`, `LegacyLibrary.tsx` | 홈 미로그인 배너·안내 문단, 계정 창 2탭+복구 토글+3입력, 보관함 하단 구버전 카드 상시 노출 | 홈은 사진+주 버튼 1개, 계정 창은 별명 1칸 우선(이메일·복구는 접힌 링크), 구버전 기록은 있을 때만 표시 |
| P2 | 한 해 도감 | `src/components/almanac/Capture.tsx`, `Journal.tsx`, `Teams.tsx` | 촬영 폼 6칸(9항목 드롭다운 포함), 공유 토글 3개+4문단, 사용법 6문단 | 날짜 오늘 기본(접힘), 관찰 모습 5개 아이콘 칩, 사용법은 3컷 흐름 도식(`찍기→쌓기→도감`) |
| P2 | 캠프 모달(선생님) | `src/components/lens/CampCreateRoomModal.tsx`, `CampAlbumModal.tsx`, `CampScreenMode.tsx` | 방 만들기 2단계 7입력, 도감 모달 내보내기 버튼 5개 나열, 큰 화면 0표 환호 표시 | 방 만들기는 기본값 채운 2칸(`방 이름`·`PIN`) 1단계, 도감 모달 주 행동 `PDF 저장` 1개, 큰 화면 0표 숨김 |

---

## 2. 영역별 상세 점검

### 2-1. 렌즈 (`src/components/lens/`)

#### `CameraFlow.tsx`
- **줄일 선택지·글**
  - `L245-252` `nl2-intro-banner` (`"사람·개인정보가 없는 식물 사진만 사용해요. 위치 정보(EXIF)는 자동 제거됩니다."` + `확인` 버튼): `L295-305` 첫 사용 동의 카드의 `"사람 얼굴은 찍지 않아요"`와 중복. 제거하면 첫 촬영 1탭 절감.
  - `L264-270` 뷰파인더 대기 설명 문단(11~14어절): 제거하고 제목을 `"잎이나 꽃을 맞춰 주세요"`(4어절)로 축약.
  - `L307-312` `nl2-wake-note`: 사진 고를 때마다 무료 서버 1분 문구가 노출됨. 실제 `waking === true`일 때만 카운트다운 배지로 표시.
  - `L358-368` `고화질 촬영` 버튼: 라이브 카메라가 켜진 상태에서도 네이티브 파일 입력 버튼이 추가 노출됨. 기본 셔터 독은 `앨범` + `셔터` 2개로 통일.
- **아이콘·이미지·도식 대체**
  - `nl2-reticle` 안에 잎/꽃 실루엣 SVG 프레임을 넣어 글 대신 촬영 거리와 구도를 안내.
  - 하단 샘플 칩(`L375-391`)은 글자 칩 3개 대신 원형 썸네일 3개로 전환.
- **남김**: `L295-305` 첫 사용 1회 동의(만 14세 이상 / 보호자 함께).

#### `PlantResultView.tsx` & `SpeciesDeepDive.tsx`
- **줄일 선택지·글**
  - `PlantResultView.tsx` `L193-208` 상단 `미보관 · 저장하기` 버튼과 `L294-312` `nl2-vault-bar` 저장 카드가 같은 화면에 중복 배치 → 상단 배지는 상태 아이콘으로만 두고 하단 행동 막대로 일원화.
  - `PlantResultView.tsx` `L217-218`: `holdName`일 때 경고 문구 2개가 연속 렌더(26어절). 하나의 1줄 안내로 통합하되 약한 후보 유보 표시(`claim-within-evidence@1`)는 유지.
  - `PlantResultView.tsx` `L250-314`: 일반 식별 결과에 `한 장 더`(다시 촬영) 주 행동이 없음(`observe-again@1` 목표: 결과 화면 주 행동 1개 `'한 장 더'`).
  - `SpeciesDeepDive.tsx` `L90-273`: 핵심 단서·닮은 식물·계절 이야기·생육 환경·Q&A 5개 섹션이 모두 펼쳐져 첫 화면이 길고 본문이 12어절 기준(`ui-usability@1`)을 크게 초과. `AI 안내 참고` 배지도 3곳(`L99`, `L177`, `L268`) 중복.
- **아이콘·이미지·도식 대체**
  - `SpeciesDeepDive.tsx` `L149-171` 기본 생육 환경(햇빛·물·흙과 온도 문장 3칸) → **3칸 아이콘 계기판**(햇빛 1~3칸, 물방울 1~3칸, 야외/화분 아이콘)으로 요약.
  - 닮은 식물(`L119-138`)·계절 이야기(`L140-147`)·더 물어보기(`L173-260`)는 `<details>` 기본 접힘으로 숨기고, 첫 화면엔 사진·이름·핵심 단서 2~3줄·생육 아이콘 바·주 행동(`한 장 더`)만 노출.
  - 중복 `AI 안내 참고` 배지는 하단 고지(`L263-273`) 1곳으로 축소.

#### `LensApp.tsx` · `AccountSheet.tsx` · `VaultView.tsx` · `LegacyLibrary.tsx`
- **줄일 선택지·글**
  - `LensApp.tsx` `L555` 히어로 설명 문단 + `L561-579` 미로그인 `나만의 식물 기록함 시작` 카드: 첫 화면에 버튼과 안내 문구가 겹침. 배너를 빼고 저장 시점에만 이름 1칸을 묻도록 정리.
  - `AccountSheet.tsx` `L166-277`: `임시 이름 시작`/`이메일 로그인` 2탭 + `기존 보관함 이어받기` 토글 + 입력 3칸 + 안내 4문단 → 기본 화면은 **별명 1칸 + 시작 버튼**만 두고, 이메일 로그인과 이어가기 코드는 하단 접힌 `<details>`(`다른 방법으로 연결`)로 이동.
  - `VaultView.tsx` `L65-66`, `L160-161` & `LegacyLibrary.tsx`: `내 기록` 하단에 구버전 모바일 기록 카드(제목·설명·버튼·링크)가 기록 유무와 무관하게 상시 노출 → 구버전 데이터가 실제로 있거나 계정/설정에서만 표시.

---

### 2-2. 도감 (`src/components/lens/GuideListView.tsx`, `src/components/almanac/`)

#### `GuideListView.tsx`
- **줄일 선택지·글**
  - `L56-75` 서식 구분 필터 칩 6개(`전체`, `야외 자연`, `실내 화분`, `해안·갯벌`, `산림·숲길`, `들풀·길가`): `야외 자연`이 뒤의 3개 태그와 중복됨 → 중복을 빼고 아이콘 칩 4개(`전체`, `숲길`, `들풀`, `바다·화분` 또는 `실내`)로 축소.
  - `L103-112` 카드 본문 5줄(과명·태그·한글명·학명·긴 `tagline`): 카드 목록은 **사진 + 한글명 + 서식지 아이콘 1개**로 줄이고 학명·설명은 상세에서 표시.
- **아이콘·이미지·도식 대체**
  - `L97-102` 사진이 없는 종의 텍스트 박스(`is-placeholder`) → 서식지별 단순 SVG 잎·나무 실루엣 일러스트로 교체.

#### 한 해 도감 (`src/components/almanac/` — 후속 별도 티켓 범위)
- `Capture.tsx` `L159-299`: 사진 아래 대상 `<select>`, 날짜 `<input>`, `관찰한 모습` 9종 `<select>`, 한 줄 관찰, 다음 관찰자 질문, 안내 문구 5개가 한 화면에 노출.
  - 날짜는 오늘 기본값(접힌 `날짜 바꾸기`), `관찰한 모습` 9종은 계절 아이콘 5개(겨울눈·잎·꽃·열매·단풍/동물), 다음 질문은 접힌 선택 입력으로 축소.
- `Capture.tsx` `Share` (`L345-434`): 대상 선택 + 안전 토글 + 월간/연간 수록 토글 2개(총 4개 선택지) + 안내 4문단.
  - 월간/연간 분리 토글 2개를 기본값 하나로 정해 공유 시 선택지를 1개로 축소(세부 변경은 공유 후 상세에서만).
- `Journal.tsx` `L106-156`: 상단 `<select>` 최대 3개(도감 범위·연도·대상) + 12개월 버튼 + `한 해 전체 보기` 버튼.
  - 기본 1개 대상일 때는 `대상별 보기` 드롭다운 숨김, 1년만 있을 때는 연도 드롭다운 숨김.
- `Teams.tsx` `info` (`L203-239`): 6문단 텍스트 사용법 → 3단계 아이콘 흐름도(`① 사진 찍기 → ② 매주 같은 나무 → ③ 도감 PDF`).

---

### 2-3. 캠프 (`src/components/lens/Camp*.tsx`)

#### `CampBoardView.tsx`
- **줄일 선택지·글**
  - `L903-908` 히어로 설명 문단(19어절) 제거 → 방 제목과 참여 상태 아이콘만 표시.
  - `L911-965` 상단 도구 버튼 5개(`큰 글씨`, `1분 발표`, `도감 · 백업`, `QR 초대`, `방 만들기`) + `L1044-1071` 보기 방식 3개(`벽면`/`시간순`/`모둠별`) + `L1281-1321` 모둠 필터 칩 + 오감 미션 필터 칩 + `L1326-1328` `큰 화면으로 띄우기`가 모두 첫 사진 카드 위에 몰려 있음.
  - **역할 분리**: `방 만들기`, `QR 초대`, `도감 · 백업`, `1분 발표`, `큰 화면`은 선생님 도구 메뉴 1개로 묶어 학생 첫 화면에서 제거(`simple-by-default@1` 경계 준수).
  - **선택지 제거**: `큰 글씨` 토글 제거(기본 글씨·터치 영역을 44pt 이상으로 통일), `벽면/시간순/모둠별` 3단 전환 제거(화면 폭에 맞춰 자동 1~2열 배치).
  - **중복 필터 제거**: `CampMissionDashboard` 스티커 격자가 이미 모둠×미션 필터를 제공하므로 하단 모둠·미션 필터 칩 2행 제거(선택된 필터가 있을 때만 해제 칩 1개 노출).
  - `L1074-1215` 카드 작성 폼 7칸 → `오늘의 한 단어`는 접힌 선택 항목으로, 스티커 격자에서 열었을 땐 모둠·미션 드롭다운을 뱃지 표시로 접어 **사진 + 이름 + 한 줄** 3칸으로 단순화.
- **아이콘·이미지·도식 대체**
  - 오감 미션 선택·표시를 긴 제목 대신 이모지·아이콘 5종(`👀`, `✋`, `👃`, `👂`, `🌱`) 중심으로 통일.
  - 카드 공감 버튼(`L845-862`)은 0건일 때 숫자 숨김 + 아이콘 우선 표시.

#### `CampMissionDashboard.tsx`
- **줄일 선택지·글**
  - `L38`, `L84-99` `children-play` 템플릿에서 3단계 활동 안내 글이 기본 펼침 → 기본 접힘으로 전환하고 아이콘 3단계 도식(`찍기 → 스티커 → 나누기`)으로 축약.
  - `L101-134` 15분 타이머 + 버튼 2개(`15분 시작`, `다시 15분`) → 선생님 모드에서만 표시해 학생 첫 화면에서 제거.

#### `CampCreateRoomModal.tsx` · `CampAlbumModal.tsx` · `CampPresentationModal.tsx` · `CampScreenMode.tsx`
- `CampCreateRoomModal.tsx`(선생님): 2단계 7입력 → 어린이형·자동 코드·4모둠을 기본값으로 두고 **1단계 2칸(`방 이름`, `PIN`)**으로 축소, 세부 설정은 `<details>`로 접음.
- `CampAlbumModal.tsx`(선생님): 내보내기/백업/작업실 버튼 5개 + 링크 1개가 한 블록에 혼재 → 주 행동 1개(`PDF 인쇄 · 저장`)만 상단에 두고 JSON 백업과 출판 작업실 연계는 `<details>`(`백업 · 작업실 보내기`)로 접음.
- `CampScreenMode.tsx`: 이미 단순한 편(아이콘 4개 + 사진 + 큰 제목). `L81-87` 환호 목록에서 0건 항목만 숨겨 화면 잡음 축소.

---

## 3. 후속 구현 티켓 제안 (작게 나눠 `tests/`와 함께 진행)

> 각 구현 티켓은 활성 검사 `R-TEST-WITH-SRC`를 통과하도록 대응 시험 파일을 `owns`에 함께 포함한다.

1. **렌즈 촬영·결과 첫 화면 단순화**
   - `owns`: `src/components/lens/CameraFlow.tsx`, `src/components/lens/PlantResultView.tsx`, `src/components/lens/SpeciesDeepDive.tsx`, `src/components/lens/lens-v2.css`, `tests/e2e/lens-simple-flow.spec.ts`
   - 핵심: 중복 배너/저장 배지 제거, 생육 3칸 아이콘 계기판, 긴 도감 섹션 기본 접힘, 결과 주 행동 `한 장 더` 추가.
2. **캠프 학생·선생님 화면 분리 및 필터 정리**
   - `owns`: `src/components/lens/CampBoardView.tsx`, `src/components/lens/CampMissionDashboard.tsx`, `src/components/lens/CampAlbumModal.tsx`, `src/components/lens/CampCreateRoomModal.tsx`, `tests/e2e/camp-screen.spec.ts`
   - 핵심: 학생 첫 화면에서 운영 도구·보기 전환·중복 필터 2행·타이머 제거(선생님 메뉴 1개로 이동). `camp-screen.spec.ts`의 큰 화면 진입 경로 동기화.
3. **도감 목록·홈·계정 입력 단순화**
   - `owns`: `src/components/lens/GuideListView.tsx`, `src/components/lens/LensApp.tsx`, `src/components/lens/AccountSheet.tsx`, `src/components/lens/VaultView.tsx`, `src/components/lens/LegacyLibrary.tsx`, `tests/e2e/lens-yearbook.spec.ts`
   - 핵심: 도감 필터 6→4개, 카드 2줄+아이콘, 계정 창 별명 1칸 우선, 빈 구버전 기록 섹션 숨김.
4. **한 해 도감 촬영·공유 단순화**
   - `owns`: `src/components/almanac/Capture.tsx`, `src/components/almanac/Journal.tsx`, `src/components/almanac/Teams.tsx`, `tests/almanac-browser.mjs`
   - 핵심: 관찰 모습 아이콘 칩화, 날짜·질문 접힘, 사용법 3컷 도식화.
