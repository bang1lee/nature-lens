# 네이처 렌즈 UX 기준선 (첫 관찰까지 탭 수 · 시간)

티켓 `IDEA-86601364` (`bang1lee/ai-system#23`) 기준선 문서.
목표 정의는 `docs/agents/rubrics.json`의 `observe-again@1` 및 `docs/ux-benchmarks.md`를 따른다.

## 측정 메타데이터

- **측정 대상 경로**: `/lens/` (모바일 뷰포트 `390×844`)
- **측정 기반 커밋**: `d3fa603` (`main` 기준선, `tests/e2e/first-observation.spec.ts` 추가 직전 앱 코드 동일)
- **측정 시각**: `2026-12-28 02:02 KST` (`2026-12-27T17:02Z`)
- **검증 계층**: **Local Mock Verification** (Playwright Chromium 헤드리스 · 로컬 `next dev` · 모의 게이트웨이/모의 라이브 카메라 스트림 · `public/lens-plants/monstera.jpg` 65 KB 합성/테스트 자료). 실제 운영 서버·Pl@ntNet·휴대폰 4G 환경의 실측(`Live Roundtrip`)이 아니다.
- **표본 수**: 시나리오별 `n = 3`회 반복 (`--repeat-each=3 --workers=1`), 중앙값(p50)과 범위(min–max)를 기록
- **재현 명령**:
  ```bash
  npx playwright test tests/e2e/first-observation.spec.ts --repeat-each=3 --workers=1
  ```

## 목표 vs 기준선 요약

| 지표 | 목표 (`observe-again@1`) | 현재 기준선 (`d3fa603`, `/lens/`) | 목표 대비 차이 (Gap) | 비고 |
|---|---|---|---|---|
| **첫 관찰 탭 수 — 처음 쓰는 사람** | **3탭 이하** (열기 → 한 번 동의 → 셔터) | **3탭** (촬영 열기 → 셔터/사진 → 첫 동의·찾기) | **0탭** (앱 내 탭 기준 충족) | 앨범 선택 시 OS 파일 피커 조작(+1~2탭) 및 상단 첫 안내 배너 `확인` 탭(선택, +1탭)은 별도 |
| **첫 관찰 탭 수 — 다시 온 사람** | **1탭** (열고 바로 셔터) | **3탭** (촬영 열기 → 셔터/사진 → `식물 이름 후보 찾기`) | **+2탭 초과 (미달)** | 홈 화면 경유(+1탭) + 미리보기 후 수동 식별 버튼(+1탭) |
| **결과까지 시간 — 깨어 있는 서버** | **3.0초 이내** (휴대폰 실측 중앙값) | 모의 0 ms: **0.09~0.10초** (열기→결과 0.36~0.37초)<br>모의 120 ms(warm): **0.24초** (열기→결과 0.45초)<br>모의 900 ms(slow): **1.36초** (열기→결과 1.57초) | 모의 기준 **-1.64초 ~ -2.76초 여유**<br>*(실서버·실기기 4G: **미측정**)* | 순수 클라이언트 준비·인증·렌더 오버헤드는 약 0.09~0.12초. 실제 3.0초 예산 중 약 2.8~2.9초가 실네트워크·게이트웨이·Pl@ntNet 몫 |
| **잠든 서버 진행 표시** | **0.3초 이내** 진행 표시, 빈 화면 대기 없음 | 즉시 스캔 오버레이(`.nl2-scan-overlay`): **0.05초** (47.7 ms)<br>서버 깨우기 카운트다운 전환: **6.0초** (`slowAfterMs = 6_000`) | 즉시 표시 **-0.25초 여유** (충족)<br>단, 콜드스타트 안내 전환까지 6초 대기 | `src/components/lens/CameraFlow.tsx`가 클릭 즉시 `scanning=true`로 오버레이 표시; `src/lib/lens/identify-retry.ts`가 6초 후 카운트다운 전환 |
| *(관련 관찰)* **오프라인/샘플 체험** | — | **2탭** (`사진 찍고 바로 알아보기` → `단풍나무 샘플`), **0.09초** (열기→결과 0.21초) | 참고 기준선 | `mobilePlantIdentificationReady === false`일 때 로컬 데모 경로 |

## 시나리오별 실측 상세 (`n = 3`, `d3fa603`, `2026-12-28 02:02 KST`)

| 시나리오 (`tests/e2e/first-observation.spec.ts`) | 앱 내 탭 수 | 단계 (`steps`) | 식별 탭 → 결과 p50 (min–max) | 렌즈 열기 → 결과 p50 (min–max) | 진행 표시 반응 p50 (min–max) |
|---|---:|---|---:|---:|---:|
| `offline-sample` | 2 | `open-camera` → `pick-sample` | 90.5 ms (83.4–102.4) | 210.1 ms (191.5–210.3) | — |
| `first-visit-live-camera-0ms` | 3 | `open-camera` → `capture-live-frame` → `consent-and-identify` | 91.1 ms (86.7–106.1) | 369.1 ms (302.1–408.8) | — |
| `returning-visit-live-camera-0ms` | 3 | `open-camera` → `capture-live-frame` → `submit-identify` | 96.4 ms (62.4–101.1) | 360.1 ms (268.3–377.8) | — |
| `first-visit-album-warm-120ms` | 3 | `open-camera` → `album-select-photo` → `consent-and-identify` | 243.2 ms (240.5–257.5) | 448.1 ms (443.4–453.2) | — |
| `returning-visit-delayed-900ms` | 3 | `open-camera` → `capture-live-frame` → `submit-identify` | 1,360.3 ms (1,358.5–1,362.5) | 1,570.3 ms (1,565.7–1,587.9) | 47.7 ms (47.0–60.1) |

### 측정 정의

- **앱 내 탭 수 (`taps`)**: `/lens/` 첫 화면이 표시된 시점부터 결과 화면(`PlantResultView`)의 식물 이름 제목(`<h1>`)이 화면에 보일 때까지 사용자가 앱 UI 버튼을 누른 횟수.
  - 라이브 카메라(`cameraReady === true`)에서는 `지금 촬영해 미리 보기` 1탭으로 프레임이 캡처된다.
  - 카메라 권한이 없거나 앨범에서 고르는 경로(`first-visit-album-warm-120ms`)에서는 앱 내 버튼 3탭 외에 OS 사진 선택기 조작(+1~2탭)이 추가로 발생한다.
- **식별 탭 → 결과 (`tapToResultMs`)**: 마지막 식별 실행 버튼(`시작하고 식물 찾기 · 만 14세 이상`, `식물 이름 후보 찾기`, 또는 샘플 버튼) 클릭 직전부터 결과 `<h1>` 가시화까지의 시간.
- **렌즈 열기 → 결과 (`openToResultMs`)**: `/lens/` 첫 화면 준비 완료(`사진 찍고 바로 알아보기` 가시화)부터 결과 `<h1>` 가시화까지의 자동화 경과 시간(사람의 조작 망설임 시간은 포함하지 않음).
- **진행 표시 반응 (`feedbackMs`)**: 식별 실행 버튼 클릭 직전부터 스캔 진행 오버레이(`.nl2-scan-overlay`, `잎과 꽃 특징을 읽고 있어요…`)가 가시화될 때까지의 시간.

## 기준선에서 확인된 구조적 마찰 (다음 개선 대상)

1. **다시 온 사람 +2탭 초과 (현재 3탭 vs 목표 1탭)**
   - **원인 1 (+1탭)**: `/lens/`를 열면 `src/components/lens/LensApp.tsx`가 홈 화면(`tab === 'home'`, `capturing === false`)을 먼저 보여 주어, 재방문자도 `사진 찍고 바로 알아보기`(또는 하단 중앙 셔터)를 한 번 눌러야 촬영 화면에 들어간다.
   - **원인 2 (+1탭)**: `src/components/lens/CameraFlow.tsx`에서 `startConsent`가 이미 저장된 재방문자도 사진 촬영·선택 뒤 `queuePhoto()`가 미리보기만 띄우고 멈추며, `식물 이름 후보 찾기` 버튼을 한 번 더 눌러야 `submitPhoto()`가 호출된다.
2. **결과 화면에서 두 번째 관찰('한 장 더') 직결 버튼 부재**
   - `src/components/lens/PlantResultView.tsx`에서 `사진 찍기` 버튼은 도감 미리보기(`isReadOnlyGuide`)에만 표시되고, 실제 AI 식별 결과(`draft.identificationReview === 'candidate'`)에는 없다. 두 번째 사진을 찍으려면 `돌아가기` → 홈 → 촬영 열기 → 사진 → `식물 이름 후보 찾기`로 **4탭**이 필요하다.
3. **실서버·실기기 실측 부재 (`Live Roundtrip` 미측정)**
   - 이 기준선은 모의 게이트웨이(0 ms / 120 ms / 900 ms) 기준이며, 실제 운영 서버(Render 무료 티어 워밍/콜드스타트) + Pl@ntNet API + 휴대폰 4G 네트워크의 중앙값(p50)은 별도 실측이 필요하다.

## 갱신 규칙

- `/lens/` 촬영·동의·결과 동선을 바꾸는 PR은 `npx playwright test tests/e2e/first-observation.spec.ts --repeat-each=3 --workers=1` 결과를 이 문서의 이력에 커밋 SHA·측정 시각·검증 계층과 함께 덧붙인다.
- `tests/e2e/first-observation.spec.ts`는 현재 기준선 상한(처음 ≤ 3탭, 다시 ≤ 3탭)과 동의 전 무전송(`consent-before-transmit@1`)을 CI `verify`에서 자동 회귀 검사한다.
