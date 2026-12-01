# NatureLens Orchestration Runbook (Matt Pocock Flow + Safety Gates)

네이처렌즈에서 맷 포콕(Matt Pocock) 엔지니어링 스킬 묶음과 기존 안전/검증 계약을 결합해 실행하는 표준 오케스트레이션 절차를 정의한다.

## 1. 엔드투엔드 파이프라인

1. **Precondition**: `docs/agents/issue-tracker.md`, `triage-labels.md`, `domain.md`, `GLOSSARY.md`, `CODING_STANDARDS.md` 존재 확인 (`setup-matt-pocock-skills` 완료 상태).
2. **Phase 1 — 결정 & 명세 (단일 컨텍스트, Smart Zone ~150k 이내 유지)**:
   - 요구사항이 불명확하면 `/grill-with-docs` (필요 시 `/prototype` detour)로 도메인 용어(`GLOSSARY.md`)와 ADR(`docs/adr/`)을 먼저 확정한다.
   - `/to-spec`: 테스트할 **Seam**을 합의하고 GitHub Spec 이슈(`ready-for-agent`)를 발행한다.
   - `/to-tickets`: 수직 슬라이스(Tracer Bullet) DAG 티켓을 의존성 순서로 발행하고 GitHub `sub_issues` + `blocked_by` 엣지를 연결한다. AFK 자동 티켓(`ready-for-agent`)과 인간 승인 게이트(`ready-for-human`)를 명확히 분리한다.
3. **Phase 2 — 탐색 분리 (Explorer 1회)**:
   - 읽기 전용 `research` 서브에이전트가 관련 파일·함수·기존 테스트·제약을 한 번에 조사해 레포 밖 아티팩트 디렉토리에 저장한다.
4. **Phase 3 & 4 — Frontier 병렬 구현 + 직렬 통합 (`/implement-spec`)**:
   - **Integration Branch**: 기준선에서 통합 브랜치(예: `feat/orchestration-mvp-20261201`)를 생성한다.
   - **Implementer 서브에이전트 (병렬 Frontier)**: 블로커가 없는 티켓마다 **독립 Git worktree** + **파일 소유권 분리** + **새 컨텍스트 윈도우**로 투입한다. 오케스트레이터는 장황한 복사 대신 **희소 컨텍스트 포인터**(Spec/Ticket 번호, 탐색 노트 경로, 통합 브랜치 SHA, 완료 조건)만 전달한다.
   - 각 Implementer는 사전 합의된 Seam에서 **`/tdd`**(Red → Green, 수직 슬라이스 1개씩)로 구현하고, 완료 전 통합 브랜치 tip을 자신의 브랜치에 머지해 충돌을 해소한다.
   - **동일 티켓 수정 재시도 상한은 2회**다. 2회 초과 실패 시 재계획 또는 원인/재개 조건을 기록하고 중단한다.
   - **Merger 서브에이전트 (직렬 1개)**: 완료된 Implementer 브랜치를 통합 브랜치에 순서대로 머지하고 `npm run verify:local`을 통과시킨 뒤 GitHub 티켓에 커밋 SHA와 검증 근거를 남기고 닫는다. 닫힘과 동시에 다음 Frontier 티켓이 해금된다.
5. **Phase 5 — 2축 병렬 리뷰 (`/code-review`) + 단일 Fixer + 전체 검증**:
   - `git diff <fixed-point>...HEAD`를 기준으로 두 읽기 전용 서브에이전트를 병렬 실행한다.
     - **Standards 축**: `CODING_STANDARDS.md` + Fowler 12대 코드 스멜 점검 (400단어 이내, 툴링이 이미 검증하는 항목 제외).
     - **Spec 축**: GitHub Spec 원문 대비 누락 / 스코프 크립 / 오구현 점검 (Spec 원문 인용, 400단어 이내).
   - 두 축의 보고를 임의로 합치거나 순위를 매기지 않고 `## Standards` / `## Spec`으로 나란히 출력한다.
   - 유효 지적사항은 **신선한 단일 Fixer 서브에이전트**가 통합 브랜치에서 일괄 수정한다.
   - 전체 회귀 검증(`verify:local`, 관련 Playwright, `build`, 오프라인 검사, `measure:reference`, `score:mvp`, `measure:speed`) 실행 후 모든 임시 Implementer worktree를 정리한다.
6. **Phase 6 — 증거화 (`/pr`) + 환경 개선 (`/retro`)**:
   - `/pr` 템플릿(`Summary` 다이어그램/트리 + `Evidence` Before/After + `Merge Danger` One-way/Two-way Door & Blast Radius)으로 리뷰 문서를 정리한다.
   - `/retro`로 이번 세션의 Navigation / Automated checks / Coding standards / Tool economy 개선 후보를 추출한다.

## 2. 컨텍스트 위생 규칙 (`PHASE-BOUNDARIES.md`)

- `grilling → to-spec → to-tickets`: **Continue** (원본 추론 맥락 유지, Smart Zone 초과 임박 시에만 Phase 경계에서 목적 지시와 함께 `/compact`).
- `to-tickets → implement-spec`: **Subagent + Fresh Context** (티켓이 자기완결적이므로 매 티켓·리뷰어마다 새 컨텍스트).
- 이종 하네스(Codex `gpt-6.1-terra` max / Claude) 전환이나 디렉토리 이동 시: **`/handoff`** 사용 (단, `$TMPDIR`에 저장하고 기존 아티팩트를 중복 복사하지 않고 포인터만 적는다).

## 3. 절대 안전 경계 (HITL 승격 규칙)

아래 작업은 `ready-for-human` 티켓으로 분리하며, 명시적 사용자 승인 없이 에이전트가 자동 실행하지 않는다:
- `git push`, PR 생성/머지, Cloudflare Pages / Render 운영 배포
- 실제 Pl@ntNet / Kindwise / Supabase 외부 API 실사진 전송 및 유료/무료 쿼터 소비
- 기존 디자인·식별 모델 변경, 환경 변수/비밀 키 변경 또는 출력
- 로컬 모의 검증 / 실서비스 왕복 / 운영 배포의 증거 혼합 보고
