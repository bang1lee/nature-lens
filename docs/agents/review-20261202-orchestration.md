# NatureLens 오케스트레이션 최적화 및 11/27 PDR 1차 수직 슬라이스 리뷰 보고서

> 작성일: 2026-12-02 (KST)  
> 대상 통합 작업트리: `/Users/light_one/.local/share/openrig-poc/nature-lens/.research/mvp-integration`  
> 통합 브랜치: `feat/orchestration-mvp-20261201` (`1a23063` 기반 + 11/27 최신 PDR 편입)  
> 검증 등급: **Local Mock Verification** (합성 사진 · 모의 게이트웨이 · 로컬 정적 빌드 기반. `Live Roundtrip` · `Production Deployment` · `git push` · PR 머지는 미실행)

---

## 1. 한눈에 보는 완료 요약

이번 작업은 **맷 포콕(Matt Pocock) 엔지니어링 스킬 파이프라인**을 네이처렌즈 저장소에 영구 정착시킨 뒤, 그 오케스트레이션 그대로 **2026-11-27 PDR의 첫 개발 단위(계측된 '바로 확인' + 3종 '식물 더보기'·단서·관찰 질문 저장 + 로컬 A/B 속도 비교 러너)** 를 수직 슬라이스 DAG로 끝까지 구현·병합·리뷰·검증한 결과입니다.

### 단계별 완료 현황

| 단계 | 적용 스킬 · 도구 | 완료 내용 | 상태 |
|---|---|---|---|
| **Phase 0** | `/setup-matt-pocock-skills`, `/domain-modeling` | 27개 스킬 크로스-하네스 링크(54개), GitHub 트리아지 라벨 5종 확정, `1a23063` 기반 통합 브랜치·11/27 PDR 편입(`b87f27e`), `GLOSSARY.md`·`CODING_STANDARDS.md`·`docs/adr/0001-...`·`docs/agents/*`·worktree 격리 `.githooks/pre-commit` 구축(`766cd6e`), 루트 `AGENTS.md`(26줄)·`CLAUDE.md`(20줄) 정리 | 완료 |
| **Phase 1** | `/to-spec`, `/to-tickets` | GitHub Parent Spec `#4` 및 Sub-issue 4건(`#5`, `#6`, `#7`, `#8`) 발행 및 네이티브 `sub_issues` + `blocked_by` DAG 연결 | 완료 |
| **Phase 2** | `research` (Explorer) | 관련 코드·테스트·제약 정밀 탐색 → 레포 밖 `exploration-notes.md` 저장 | 완료 |
| **Phase 3–4 (Wave 1)** | `/implement-spec`, `/tdd`, `spec-merger` | `#5`(T1) · `#6`(T2) 독립 worktree 병렬 TDD 구현 → 직렬 병합(`548b90c`, `95c6d06`) → `#5`·`#6` Closed (`#7` 자동 해금) → `IdentificationPanel` ↔ `DecisionResult` 배선(`767df78`) | 완료 |
| **Phase 3–4 (Wave 2)** | `/implement-spec`, `/tdd`, `spec-merger` | `#7`(T3) 독립 worktree TDD 구현 → 직렬 병합(`ffa4fbe`) → `#7` Closed | 완료 |
| **Phase 5** | `/code-review`, Fresh Fixer, `verify` | 2축 병렬 리뷰(`Standards` · `Spec`) → 단일 Fresh Fixer 일괄 수정(`0b915b9`) → 전체 단위(200)·E2E(99)·오프라인·`measure:reference`·`score:mvp`(60/100)·`measure:speed`(A/B) 완주 → 임시 worktree 3개 및 임시 브랜치 정리 | 완료 |
| **Phase 6** | `/pr`, `/retro` | 본 마스터 리뷰 문서·PR 초안·회고·다음 페이즈 가이드 작성 및 `#4` 현황 코멘트 | 완료 |

### 통합 브랜치 커밋 이력 (`feat/orchestration-mvp-20261201`)

| 순서 | 커밋 SHA | 내용 | 구분 |
|---|---|---|---|
| Base | `1a23063` | 11/24 현장 MVP 후보 선택·오프라인 도감·채점기 기준선 (`feat/newleaf-homepage-embed`) | 보존 |
| 1 | `b87f27e` | `.research/app-baseline`의 2026-11-27 최신 PDR 7개 파일 편입 | Phase 0 |
| 2 | `766cd6e` | 맷 포콕 스킬 설정(`docs/agents/*`, `GLOSSARY.md`, `CODING_STANDARDS.md`, `ADR-0001`, `.githooks/pre-commit`) | Phase 0 (`fixed-point`) |
| 3 | `90a4f53` | T1 (`#5`): 클릭→가시 페인트 `Attempt Telemetry`, 30초 자동 종결, 세대 가드 | Wave 1 |
| 4 | `548b90c` | T1 직렬 병합 (`Merge T1 (#5)`) | Merger |
| 5 | `ca95698` | T2 (`#6`): 3종 출처별 `Field Clue`·`식물 더보기`·Kew 7단계 분류·`savedPrompts` 오프라인 저장 | Wave 1 |
| 6 | `95c6d06` | T2 직렬 병합 (`Merge T2 (#6)`) | Merger |
| 7 | `767df78` | `IdentificationPanel`에 `savedPrompts` 토글 배선 및 `test:guest`에 `speed-telemetry.spec.ts` 통합 | 통합 배선 |
| 8 | `9d48610` | T3 (`#7`): `5128e78` vs 통합 빌드 로컬 격리 A/B 속도 측정 러너 (`npm run measure:speed`) | Wave 2 |
| 9 | `ffa4fbe` | T3 직렬 병합 (`Merge T3 (#7)`) | Merger |
| 10 | `0b915b9` | Phase 5 2축 `/code-review` 지적사항 6개 그룹 일괄 수정 (`fix(review)`) | Fresh Fixer |

### GitHub Issue DAG 현황 (`bang1lee/nature-lens`)

| 이슈 | 제목 | 라벨 | 블로커 | 현재 상태 |
|---|---|---|---|---|
| [#4](https://github.com/bang1lee/nature-lens/issues/4) | Spec: 2026-11-27 PDR 첫 수직 슬라이스 | `enhancement`, `ready-for-agent` | - | **OPEN** (T4 승인 게이트 대기) |
| [#5](https://github.com/bang1lee/nature-lens/issues/5) | T1: 명시 클릭→첫 후보 가시 페인트 계측 및 30초 자동 종결·장애 복구 | `enhancement`, `ready-for-agent` | 없음 | **CLOSED** (`548b90c`) |
| [#6](https://github.com/bang1lee/nature-lens/issues/6) | T2: 출처별 3종 '식물 더보기' 단서 카드·분류·'다음에 관찰하기' 오프라인 저장 | `enhancement`, `ready-for-agent` | 없음 | **CLOSED** (`95c6d06`) |
| [#7](https://github.com/bang1lee/nature-lens/issues/7) | T3: 5128e78 vs 통합 빌드 로컬 격리 A/B 식별 속도 계측 비교 러너 | `enhancement`, `ready-for-agent` | `#5` (해제) | **CLOSED** (`ffa4fbe`) |
| [#8](https://github.com/bang1lee/nature-lens/issues/8) | T4 [승인 게이트]: Android/iOS 실기기 · 동의 실사진 1~5회 · Push/배포 | `enhancement`, `ready-for-human` | `#5,#6,#7` (해제) | **OPEN (HITL 승인 대기)** |

---

## 2. PR 초안 (`/pr` 스킬 포맷)

### Summary

```mermaid
flowchart LR
  QC["QuickCapture\n가입 없이 바로 확인하기\nclickedAt=performance.now()"] -->|IdentificationIntent\nstartedAt + entryPath| IP["IdentificationPanel\ncreateAttemptTracker()\nhardTimeoutMs=30,000ms"]
  IP -->|auth → preparePhoto → identify| GW["Mock / Gateway\n25s fetch / 30s hard timeout"]
  IP -->|이중 rAF + getBoundingClientRect| TEL["Attempt Telemetry\nwindow.__natureLensSpeedTelemetry\n(사진·좌표·토큰 0B)"]
  IP -->|정확 종명 rank=species| DR["DecisionResult\n1차 후보 Field Clue\n접히는 식물 더보기 + 저장 토글"]
  DR -->|persistToggledPrompt| IDB["IndexedDB Device Draft\nobservationSchema.savedPrompts\n(오프라인·재관찰·백업 유지)"]
  RUNNER["scripts/measure-identification-speed.mjs\nnpm run measure:speed"] -->|외부 네트워크 0건| AB["5128e78 vs 통합 빌드\n5개 시나리오 A/B p50/p95"]
```

#### 변경 파일 트리 (구현 + 테스트 + 설정, `766cd6e...0b915b9`)

```text
.
├── package.json                                    # measure:speed 스크립트 추가
├── scripts/
│   └── measure-identification-speed.mjs            # 로컬 격리 A/B 속도 측정 러너 & 통계 집계
├── src/
│   ├── components/mobile/
│   │   ├── DecisionResult.tsx                      # 1차 후보 Field Clue, 식물 더보기(생김새/살아가는 법/분류), 관찰 질문 토글
│   │   ├── IdentificationPanel.tsx                 # createAttemptTracker 연결, 30s 자동 종결, 세대 가드, demo={record.demo}, savedPrompts 배선
│   │   ├── MobileApp.tsx                           # 상세/재관찰/저장 완료 화면의 관찰 질문 목록 및 persistToggledPrompt 연동
│   │   ├── QuickCapture.tsx                        # 클릭 순간 performance.now() 캡처 → startIntent 전달
│   │   └── decision-result.css                     # 단서·더보기·관찰 질문 모바일 스타일 (320px/390px 844px 불변식 유지)
│   └── lib/
│       ├── ai/telemetry.ts                         # AttemptTelemetry 엄격 스키마(PII 금지), 이중 rAF 가시 페인트, AttemptTracker
│       ├── domain.ts                               # savedPromptSchema & observationSchema.savedPrompts (optional, 하위 호환)
│       ├── species-insights.ts                     # 11/27 JSON 3종 18개 사실·Kew 분류 정적 번들, exact species 조회, persistToggledPrompt
│       └── storage.ts                              # 사진 교체 시 종속 savedPrompts 정리
└── tests/
    ├── guest-identification.playwright.config.ts   # speed-telemetry.spec.ts 편입 (18건 실행)
    ├── identification-telemetry.test.ts            # Seam 1 단위/통합 테스트 (20건)
    ├── measure-identification-speed.test.ts        # Seam 3 통계/외부요청 모니터 단위 테스트 (13건)
    ├── species-insights.spec.ts                    # Seam 2 320px·키보드·오프라인·재관찰 E2E (4건)
    ├── species-insights.test.ts                    # Seam 2 3종 데이터·하위호환·SSR 테스트 (13건)
    └── speed-telemetry.spec.ts                     # Seam 1 장애 5종·401/malformed·사진교체·30s clock E2E (7건)
```

### Evidence

- **Before (`1a23063` 기준, 2026-11-24 기록 및 통합 직전)**:
  - 단위 테스트(`vitest`): 33개 파일 / 154개 테스트
  - 게스트 식별 E2E(`test:guest`): 11개 테스트
  - 클릭→가시 페인트 주 지표 계측 없음(전처리/인증 이후 구간만 측정), 30초 자동 종결 Seam 없음, 3종 Kew 분류·`savedPrompts` 영속 저장 없음, 로컬 A/B 속도 비교 러너 없음.
- **After (`0b915b9` 통합 브랜치, 모두 `Local Mock Verification` 기준)**:
  - `npm run verify:local -- --skip-nx-cache`: **4/4 통과**
    - `web:test` (`vitest run`): **36개 파일 / 200개 테스트 통과** (+46건: `identification-telemetry` 20, `species-insights` 13, `measure-identification-speed` 13)
    - `web:typecheck` & `worker:typecheck`: **0 errors**
    - `web:boundary`: **2/2 통과**, 81개 프론트엔드 파일 `server/` import 0건
  - Playwright 브라우저 회귀 (총 **99/99 통과**):
    - `npm run test:guest`: **18/18 통과** (기존 11 + `speed-telemetry` 7, 1.0m)
    - `npx playwright test -c tests tests/species-insights.spec.ts`: **4/4 통과** (27.4s)
    - `npm run test:e2e -- --workers=3`: **46/46 통과** (49.3s)
    - `npm run test:app -- --workers=3`: **31/31 통과** (1.0m)
  - 오프라인 정적 빌드(`NEXT_PUBLIC_SUPABASE_URL='' NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='' npm run build`): **성공 (72 assets, `fa0a9bff51ab`)**
    - `npm run test:mvp:offline`: **PASS** (`offlineServerRequests: 0`, `restoredMeanPixelDifference: 0.0189`)
    - `node tests/field-guide-offline.mjs`: **PASS**
  - 품질 게이트(`npm run measure:reference`) & MVP 채점(`npm run score:mvp`):
    - **18개 화면 가로 넘침 0 / axe WCAG 위반 0 / 인터랙션 16/16 통과 / 실패 0**
    - **320px · 390px 두 번째 후보(`곰솔`) 선택 버튼**: 추가 탭 **0회**, 버튼 하단 **`550px`** (`<= 844px` 통과)
    - 모바일 `/mobile/` 중앙값: DOMContentLoaded `39.7ms`, load `69.7ms`, LCP `44ms`, CLS `0`, 전송 크기 `1,104,427 B`
    - `score:mvp`: **`60/100 (9/17)` 유지 (회귀 0건)** — 미충족 8항목(`release`, `provider`, `expert`, `device`, `model`, `pilot`, `light`, `coverage`)은 모두 `#8` HITL/후속 실측 영역.
  - 로컬 격리 A/B 속도 측정 (`npm run measure:speed`, `repeats=3`, `externalRequestsSent: 0`, 차단된 외부 요청 45건):
    - **모의 env 빌드(`/tmp/nature-lens-speed-out`) vs 기준선 `5128e78` (`.research/app-baseline/out`)**:
      - `warm-120ms`: 통합 `p50 211.35ms` (내부 `180.7ms` = 저장/준비 `24.6` + 인증 `2.4` + 전처리 `1.7` + 요청 `125.5` + 페인트 `21.2`) vs 기준 `210.25ms` (`delta +1.1ms`)
      - `slow-mobile-900ms`: 통합 `p50 1319.76ms` (내부 `964.5ms`) vs 기준 `1320.58ms` (`delta -0.82ms`)
      - `server-cold-2500ms`: 통합 `p50 2839.61ms` (내부 `2563.9ms`) vs 기준 `2829.49ms` (`delta +10.12ms`)
      - `error-429`: 양쪽 모두 `unavailable` 3/3 분리(후보 지연·abstain 합산 0건)
      - `timeout-auto`: `page.clock` 가상 시간 점프에서 양쪽 모두 `timeout` 3/3 자동 종결(`candidates` 성공 분모 제외)

### Merge Danger

- **Door**: **Two-way Door** (새 통합 브랜치 `feat/orchestration-mvp-20261201`에만 존재하며, 기존 `codex/cloudflare-mvp-20261017` `5128e78` 및 `feat/newleaf-homepage-embed` `1a23063`은 무손상 보존. DB 마이그레이션 없음.)
- **Blast Radius**: **Low** (`observationSchema` 확장은 optional 필드로 기존 IndexedDB 및 백업 JSON 복원과 100% 호환되며, `speciesProfiles` 3종·`speciesStoryCatalog` 30종 구조는 불변.)

---

## 3. 2축 독립 코드 리뷰 원문 (`/code-review`)

> `766cd6e...ffa4fbe`를 대상으로 두 읽기 전용 서브에이전트가 독립 병렬 수행한 결과이며, 각 축을 합치거나 순위를 재조정하지 않고 보존합니다.

### Standards

- **총 발견 건수**: 7건 (Hard Violation 4건, Judgement Call 3건)
- **가장 중요한 1건**: `IdentificationPanel.tsx`의 `settled = true` 이후 `saveObservation` 대기 중 `cancelAttempt` 무력화로 인한 경합·상태 덮어쓰기 위험(`CODING_STANDARDS.md` §4 경합·취소 안전성 위반).
- **(a) 문서화된 표준 위반**:
  1. `[Hard Violation]` `IdentificationPanel.tsx` (`identify`/`cancelAttempt`) — 응답 수신 직후 `settled = true`를 설정하나 `saveObservation`/`readLibrary` 대기 중 취소·기록 변경 시 `if (settled) return;`으로 무시되어 늦은 `onApplied` 덮어쓰기 가능 (`CODING_STANDARDS.md` §4).
  2. `[Hard Violation]` `IdentificationPanel.tsx` — 타이머·세대 가드·단계 측정 상태 머신이 UI 컴포넌트에 190줄로 분산 (`CODING_STANDARDS.md` §1 딥 모듈 & 명확한 Seam).
  3. `[Hard Violation]` `SpeciesStory.tsx` (`nl-species-insights-summary`) — `title`·`lead`만 렌더링하고 `scope` 및 출처 URL 미표시 (`CODING_STANDARDS.md` §3 출처·적용 범위 명시).
  4. `[Hard Violation]` `IdentificationPanel.tsx` (`DecisionResult` 호출) — `demo={record.demo}` 미전달 (`CODING_STANDARDS.md` §4 데모 모드 비활성 불변식).
- **(b) Fowler 베이스라인 스멜 (Judgement Call)**:
  1. **Duplicated Code**: `IdentificationPanel.tsx`와 `MobileApp.tsx`의 `togglePrompt` 저장 흐름 중복; `measure-identification-speed.mjs` A/B 루프 및 테스트 간 모의 세션 헬퍼 중복.
  2. **Primitive Obsession**: `classifyIdentificationError` 부분 문자열 분기 및 `\0` 결합 레코드 식별자.
  3. **Speculative Generality**: `species-insights.ts`의 미사용 `GroupedTaxonomy.rawPath`, `speciesInsightsMetadata`.

### Spec

- **총 발견 건수**: 6건 ((a) 1건, (b) 2건, (c) 3건)
- **가장 심각한 1건**: `scripts/measure-identification-speed.mjs`의 `summarizeBucket`이 `tabVisible: false` 백그라운드 탭 표본을 정상 `candidates` 지연·`within12sRate` 집계에 합산하는 점(Seam 1·3 위반).
- **(a) 누락/부분 구현**:
  1. `Testing Decisions (Seam 1)`: `401(unauthorized)`·`invalid_response(ZodError)` 및 E2E 사진 교체 후 늦은 응답 차단 테스트 누락.
- **(b) Scope Creep**:
  2. `User Story 4 / Seam 2`: `SpeciesStory.tsx`에 출처·scope 없는 사문화된 `nl-species-insights-summary` 및 `showInsights` 추가.
  3. `Seam 2`: `savedPromptSchema`의 `koreanName` 및 `containsForbiddenClaim` 검사 추가(경미, 안전성 보강).
- **(c) Spec 불일치**:
  4. `Seam 1 / Seam 3`: `summarizeBucket`이 `tabVisible: false` 및 `visibleInViewport: false` 표본을 `candidates` p50/p95/`within12sRate` 분모에 합산.
  5. `Seam 3`: 프로파일 키 명칭 차이(`warm-120ms` 등) 및 `externalRequestsSent` 상수 `0` 미계측.
  6. `User Story 4`: `DecisionResult.tsx`에서 비-1차 후보에도 `nl-field-clue` 노출.

### Fixer (`0b915b9`) 일괄 해결 내역

| 리뷰 지적 항목 | Fixer (`0b915b9`) 조치 |
|---|---|
| Standards #1, #2 (취소/저장 경합 + UI 상태머신 분산) | `telemetry.ts`에 `createAttemptTracker` 응집; `networkSettled` vs `completed` 분리로 `saveObservation` 중 취소/사진교체 시에도 `seq` 증가 + 즉시 lock 해제 + 늦은 `onApplied` 차단; 회귀 테스트 추가 |
| Standards #3, Spec #2 (사문화된 `SpeciesStory` 요약) | `SpeciesStory.tsx`에서 `nl-species-insights-summary` 및 `showInsights` 완전 제거 |
| Standards #4 (`demo={record.demo}` 누락) | `<DecisionResult demo={record.demo} ... />` 전달 및 `record.demo`일 때 변경 콜백 전면 차단 |
| Standards 스멜 #1, #3 (중복 & 미사용 export) | `persistToggledPrompt` 헬퍼로 `IdentificationPanel`/`MobileApp` 중복 제거, `speciesInsightsMetadata`/`rawPath` 정리 |
| Spec #4, #5 (`tabVisible: false` 합산 & `externalRequestsSent`·별칭) | `summarizeBucket`에서 `tabVisible === false` / `visibleInViewport === false`를 `backgroundTabCount` / `offscreenCount`로 분리해 성공 분모 제외; `createExternalRequestMonitor` 실계측 연결; Spec 별칭 키(`warm` 등) 지원 |
| Spec #1, #6 (`401`/`invalid_response`/사진교체 테스트 & 1차 `firstClue`) | 단위·E2E 테스트 보완(`test:guest` 18건, `vitest` 200건), `nl-field-clue`를 `primary` 후보에만 노출 |

---

## 4. 환경 회고 (`/retro` 스킬 기준, 심각도 순)

1. **[높음 — Tool/Worktree]** **병렬 Worktree에서 `node_modules` symlink vs Next.js 16 Turbopack 충돌**:
   - **현상**: `ln -s .../mvp-integration/node_modules`로 연결한 worktree에서 `next dev`가 `Symlink [project]/node_modules is invalid` 패닉을 발생시켜 `IS_WEBPACK_TEST=1`이 필요했음. 반면 Wave 2 `wt-ticket-03`에서 독립 `npm ci`(8초)를 실행하니 완벽히 해결됨.
   - **권장**: 향후 병렬 worktree 생성 시 `node_modules` symlink 대신 `npm ci --no-audit --no-fund`를 기본으로 사용(`docs/agents/orchestration.md` 반영 권장).
2. **[중간 — Automated Check/Git Hygiene]** **Playwright `next dev` 실행 시 `next-env.d.ts` · `tsconfig.json` 자동 변경**:
   - **현상**: `NATURE_LENS_DIST_DIR=.next-guest-test` 등으로 Playwright를 돌릴 때마다 Next.js가 `next-env.d.ts`와 `tsconfig.json`을 자동 수정해 dirty diff가 발생.
   - **권장**: Playwright 테스트 스크립트 래퍼나 `pre-commit` 훅에서 의도치 않은 자동 수정을 경고/원복하도록 개선.
3. **[중간 — Subagent Context]** **읽기 전용 리뷰어 서브에이전트에 `git diff` 사전 전달 필요**:
   - **현상**: `EnableWriteTools: false` 서브에이전트는 `run_command`가 없어 `git diff`를 직접 실행하지 못하고 1왕복 요청이 발생함.
   - **권장**: 오케스트레이터가 `/code-review` 호출 전에 `git diff <fixed-point>...HEAD > <scratch>/review.patch`를 미리 생성해 파일 색인과 함께 포인터로 전달.
4. **[낮음 — Test Config]** **`species-insights.spec.ts`의 CI/스크립트 연결**:
   - **현상**: `speed-telemetry.spec.ts`는 `guest-identification.playwright.config.ts`에 편입(`npm run test:guest` 18건)했으나, `species-insights.spec.ts`는 별도 `tests` config로 실행 중.
   - **권장**: 차기 스프린트에서 `package.json` 또는 `app.playwright.config.ts`에 포함해 CI 자동 실행에 연결 검토.
5. **[낮음 — CSS Cleanup]** **`decision-result.css`의 잔여 클래스 `.nl-species-insights-summary`**:
   - **현상**: Fixer가 파일 소유권 경계 준수를 위해 `SpeciesStory.tsx` 마크업만 제거하고 `decision-result.css`의 해당 CSS 규칙은 남김. 동작·번들 영향은 미미하나 차기 UI 정리 시 삭제 권장.

---

## 5. 다음 페이즈 실행 가이드 (사용자 승인 후 진행할 일)

지금까지 **로컬 모의 검증(`Local Mock Verification`) 티어의 모든 개발과 검증이 완료**되었습니다. 아래 두 단계는 **사람의 승인·실기기·외부 계정**이 필요하므로 에이전트가 자동 실행하지 않고 멈춰 있습니다.

### 1단계: GitHub `#8` (`T4 [승인 게이트]`) 진행 — 배포 & 실기기 & 실사진 1~5회 추적

1. **원격 푸시 및 PR 생성 (사용자 확인 후 실행)**:
   - 현재 모든 변경은 로컬 통합 브랜치 `feat/orchestration-mvp-20261201`(`.research/mvp-integration`)에만 있습니다.
   - 원격 반영을 원하시면 `.research/mvp-integration`에서 `git push -u origin feat/orchestration-mvp-20261201` 후 위 **2장 PR 초안**으로 PR을 여시면 됩니다.
2. **운영 배포 및 3경로 일치 확인 (M3 `release`)**:
   - Cloudflare Pages / Render(`nature-lens-identify.onrender.com`) / GitHub Pages가 같은 커밋을 바라보는지 확인하고 `/mobile/`, `/embed/`, `/species/` HTTP 200 확인.
3. **동의 실사진 1~5회 Live Roundtrip 추적 (`SPEED-05`)**:
   - Pl@ntNet 및 Supabase 일일 잔여 쿼터·비용을 먼저 확인한 뒤, 동의된 시험 식물 사진으로 `1~5회` 범위에서만 실제 `가입 없이 바로 확인하기` → 후보 비교 → 기기 저장 → 재관찰을 계측합니다(승인·쿼터 불명확 시 0회 유지).
4. **실기기 2플랫폼 검증 (M3 `device`, `light`)**:
   - Android Chrome · iPhone Safari 실기기에서 게스트 식별, 오프라인 재열기, 주변 조도 센서 읽기/거부 복구 확인.

### 2단계: 후속 11/27 PDR 확장 과제

- **`ACCURACY.md`**: 독립 한국 식물 사진 정답셋 50장+(확대 300건+) 동결 후 실물 앱 후보 Top-1 ≥ 75% · Top-3 ≥ 85% 평가
- **`CLARITY.md`**: 12명 형성평가(무도움 과업 성공 11명+, 공개 범위 이해 12명) 및 현장 산책 파일럿(10명 · 100건+)
- **`INSIGHTS-JOURNAL.md` 2단계**: 30종 전문가 검수, 회원 관찰 저널(초안·발행 미리보기·관찰로 답하기·수정 이력·철회/신고) — 작업 시작 전 `/to-spec` → `/to-tickets` 또는 `/wayfinder`로 이어갈 수 있습니다.
