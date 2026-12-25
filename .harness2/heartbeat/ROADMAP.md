# Nature Lens × 패들렛형 캠프 보드 마일스톤 로드맵 (M1~M8)

모든 마일스톤은 한 하트비트 틱마다 **1개씩** [리서치 → TDD 구현 → 전체 검증 게이트 → `feat/orchestration-mvp-20261201` 커밋·배포] 순서로 진행한다.
(중요: `main` 브랜치 병합/푸시 및 유료 외부 API 실호출 금지)

---

## M1 — 패들렛형 자연캠프 보드 1차 엔진 [현재 턴 목표]
- **리서치 주제**: 옵시디언 위키의 패들릿 30% 원칙 + 어린이/현장형 캠프 5조 순환·오감 미션 맥락 정리.
- **구현 범위**:
  - `src/lib/lens/camp-contract.ts` (자기완결 Zod 계약, 오감 미션 5종, 3종 프리셋 방 `NL-KIDS-01`·`NL-FIELD-01`·`GREEN-07`, 개인정보/안전 필터)
  - `server/camp-store.mjs` & `server/lens-routes.mjs` (`/lens/camp/*` SQLite 저장소, scrypt 교사 PIN, EXIF 제거 사진 업로드, 반응/댓글/모더레이션)
  - `src/lib/lens/camp-demo-store.ts` & `src/lib/lens/camp-client.ts` (정적 GitHub Pages `IndexedDB` + `BroadcastChannel` 실시간 탭 동기화 + 서버 통합 어댑터)
  - `src/components/lens/CampBoardView.tsx` & `CampPreviewView.tsx` & `LensApp.tsx` (그리드/스트림/모둠별 뷰, 직접 사진·내 보관함 1탭 공유, 이모지 4종 반응, 댓글, 선생님 모드, QR 초대, URL 딥링크 `?tab=camp&camp=...`)
  - `tests/camp-board.test.ts` + `tests/lens-v2.spec.ts` 패들렛 E2E 확장
- **완료 기준**: 전체 테스트 + `axe` WCAG 위반 0건 + 360/390/1280px overflow 0px + GitHub Pages 실배포.

## M2 — 어린이 큰 글씨·스티커 모드 + 15분 오감 미션 대시보드 + 방 생성 마법사 고도화
- **리서치 주제**: 옵시디언 위키 `🌿 초등 3·4학년 여름 자연캠프 디자인 가이드`의 큰 글씨/스티커 배지·15분 집중 단위 활동 적용안.
- **구현 범위**:
  - 모둠별(1조~5조) × 5대 오감 미션 달성 현황판(미션 스티커 배지, 남은 미션 원탭 바로 찍기 연결)
  - 어린이 친화 큰 글씨·고대비 토글(`button[aria-pressed]`, 체크박스 0개) 및 "오늘의 미션 안내" 카드
  - 방 생성 마법사(어린이 놀이형 / 현장 탐사형 템플릿 선택, 모둠 수 커스터마이징, 교사 PIN 설정, 생성 즉시 QR 초대)
- **완료 기준**: 단위/E2E/WCAG 테스트 통과 및 배포.

## M3 — "사진 한 장 · 1분 발표" 슬라이드쇼 모드 + 캠프 도감·앨범 PDF 인쇄 & 백업
- **리서치 주제**: 위키 `원본_뉴리프_자연캠프_회의록`("개인별 사진 1장 선택해 1분 발표") 및 `Nature-Lens-v2-Strategic-Brief` 한국형 도감·앨범 PDF 출판.
- **구현 범위**:
  - 풀스크린 "1분 발표 모드"(선택적 60초 원형/막대 타이머, 이전/다음 키보드·버튼 이동, 작성자 이름·모둠·"왜 찍었는지"·"오늘의 한 단어" 큰 글씨 표시)
  - 캠프 보드 도감·사진집 PDF 인쇄 뷰(`@media print` A4 레이아웃) 및 JSON 백업 내보내기/가져오기
- **완료 기준**: 발표 모드 키보드 접근성 + 인쇄/JSON 단위·E2E 검증.

## M4 — 야외 음영지역(안성 뒷산·왜목마을) 오프라인 대기열 + 위키 현장 식물 도감(15→25종) 확장
- **리서치 주제**: 위키 `오흥리`·`왜목마을`·`굴업도` 식물 자료 조사(갯벌 염생식물 칠면초·해홍나물·갯질경, 농촌·산지 뽕나무·굴참나무·칡·강아지풀·씀바귀·망초·제비꽃 등 실존 종 학명·특징 교차검증).
- **구현 범위**:
  - 오프라인 상태(`navigator.onLine === false`)에서 캠프 카드 작성 시 로컬 `pendingSync` 큐 보관 후 온라인 복귀/재시도 시 자동 업로드
  - `src/lib/lens/species-catalog.ts` 15종 → 25종 확장(전부 안전 필터 통과, 해안·산림·들풀 태그 포함) + 로컬 데모 식별 다양화
- **완료 기준**: 오프라인 큐 재전송 테스트 + 25종 도감 안전 스키마 전수 검증 통과.

## M5 — 보안 감사 P2 해소 + AI 기본법 제31조 표기 + Supabase 캠프 패들렛 RLS 동기화
- **리서치 주제**: Round 4 `security-auditor` P2 2건 + 위키 전략 브리프 `AI 기본법 제31조(AI 생성 표시)`.
- **구현 범위**:
  - `src/lib/lens/contract.ts`: `collapseSpacedLetters()` 출력에도 `EN_SAFETY_WORD_RE` 적용해 `"t.o.x.i.c.i.t.y"` 같은 난독화+파생어 동시 우회 차단
  - 서버 하드닝(디스크 총량 상한/안전 한도 가드, 보안 회귀 테스트 강화)
  - UI의 AI 도감/Q&A 카드에 `AI 안내 참고` 배지 명확화
  - `supabase/migrations/`에 캠프 보드 템플릿·반응·댓글·모더레이션 RLS 정책 확장 및 `tests/lens-vault-rls.mjs` PGlite 실검증 확장
- **완료 기준**: `tests/lens-vault-rls.mjs` + 보안 회귀 테스트 전부 통과.

## M6 — 모바일(360/390px) & 데스크톱(1280px) UX 폴리싱 + 출판 작업실(`/`) 연계
- **리서치 주제**: Camp Board → 메인 출판 작업실(`/`) 컬렉션·책자 흐름 및 기존 `/board/`와 역할 분리 점검.
- **구현 범위**:
  - 캠프 보드 관찰 카드를 출판 작업실(`src/components/Studio.tsx`) 또는 관찰 보드(`ObservationBoard`) JSON으로 가져갈 수 있는 안전 내보내기 연동
  - 360px/390px/1280px 전 뷰포트 터치 타겟(44px+), 키보드 포커스 이동, 다크 그린 타이포 위계 다듬기
- **완료 기준**: 전 라우트 회귀 테스트(`test:e2e`, `test:app`, `test:production`) 통과.

## M7 — 실서비스 백엔드 연결 프리플라이트 & 운영 진단 고도화
- **리서치 주제**: Cloudflare Worker(`worker/`)와 Node 게이트웨이(`server/`) 및 GitHub Actions 환경변수 정합성 점검(유료 키/실제 API 호출 없이 드라이런).
- **구현 범위**:
  - `npm run identify:preflight` 및 운영 체크리스트에 `/lens/` + `/lens/camp/*` 진단 항목 추가
  - Worker / Static Pages 배포 시 누락 변수·CORS·오리진 검증 단위 테스트 보강
- **완료 기준**: `typecheck:worker`, `test:worker`, `identify:preflight` 및 전체 스모크 통과.

## M8 — 최종 Harness² 전체 수렴 + 3종 독립 감사 `APPROVE` + 하트비트 자동 종료
- **리서치 주제**: M1~M7 전체 누적 변경점에 대한 최종 품질·보안·UX 재점검.
- **구현 범위**:
  - `.harness2/scripts/probe_harness.mjs` 실행 및 불변식 10/10 점검(체크박스 0개, 안전 차단, IDOR, WCAG, 0px overflow)
  - 3종 독립 감사 에이전트(`design-ux-auditor`, `security-auditor`, `code-reviewer`) 실행 → 모든 P0=0, P1=0 `APPROVE` 수렴
  - 최종 완료 보고서 아티팩트 갱신 + `STATE.json` `completed` 기록 + `mcp_paseo_delete_heartbeat` 호출해 하트비트 종료.
