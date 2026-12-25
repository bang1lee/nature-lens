<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 관찰 흐름 운영

촬영→식별→저장→재관찰 변경은 [운영 계약](docs/integration-20261025/system-20261026/PLAN.md)을 따른다. 최신 Git·코드·설정과 이전 증거를 대조하고 모의/실서비스/배포를 구분한다. 기존 디자인·모델은 사용자 승인 없이 변경하지 않는다. 초기 검사 후 수정 재시도 최대2회, 환경 차단은 독립 작업과 분리한다.

실행 에이전트 선호(사용자 지정, 2026-11-02): 코딩·수정·검증 위임에는 `gpt-6.1-terra`와 `reasoning_effort: max`를 우선 사용한다. 주 담당자가 파일 소유권·완료 조건을 정하고 결과를 통합 검토한다. 독립 작업만 병렬화하며 모델 사용 불가 시 알린다. 전역 모델 설정·무제한 토큰 소비·앱 내부 식별 모델 변경을 뜻하지 않는다.

로컬에서는 `/Users/light_one/.codex/skills/agent-system-engineering/SKILL.md`를 읽고 필요한 전문 스킬만 연결한다. 해당 경로가 없는 원격 환경은 위 프로젝트 운영 계약을 사용하며 로컬 스킬을 읽었다고 가정하지 않는다.

## 실사용 MVP UI 담당

모바일 관찰·후보 비교·현장 도감의 UI 구현을 위임할 때 프로젝트 역할 `naturelens-mvp-ui`를 사용한다. [실사용 마일스톤과 판정 기준](docs/integration-20261025/system-20261026/field-mvp-20261124/README.md)에서 작업 ID와 근거를 선택한다. [역할 정의](.codex/agents/naturelens-mvp-ui.toml)는 이 Git에 포함된다.

## Agent skills

### Issue tracker

GitHub Issues (`bang1lee/nature-lens`, via `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

Canonical 5-role triage labels + AFK/HITL gate mapping (`ready-for-agent` vs `ready-for-human`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` + `docs/adr/`). See `docs/agents/domain.md`.

### Coding standards

Review & boundary standards (`src/`/`server/` isolation, consent/privacy, exact species lookup, schema compatibility). See `CODING_STANDARDS.md`.

### Orchestration

Matt Pocock flow (`/grill-with-docs` → `/to-spec` → `/to-tickets` → `/implement-spec` → `/code-review` → `/pr` → `/retro`) + safety gates. See `docs/agents/orchestration.md`.


## 에이전트 재편과 행동 루브릭 (2026-12-26)

역할: **Codex(GPT-6.3 Astra, Persistent)**는 총괄이다. 티켓을 쪼개고 파일 소유권(`owns`)을 정하고 결과를 통합한다. **Gemini 워커**는 `.harness2/`(Antigravity 구독, API 키 거부)로 한 티켓씩 구현한다. **Claude**는 검수·상황 보고·루브릭 관리를 맡는다. 같은 에이전트가 자기 결과를 승인하지 않는다.

루프: 아이디어 접수(`scripts/loop-intake.mjs`) → 분류 → 워커 구현 → `node scripts/check-rubrics.mjs --base origin/main`(PR CI에서도 돈다) → 검수 → 교정 하강(고친 실수는 검사로). 동시 실행은 1개부터, 신뢰 원장이 쌓이면 늘린다. 절차는 [살아 있는 루프](docs/agents/loop.md), 규칙은 [ADR 0002](docs/adr/0002-behavioral-rubrics.md).

규칙:
- 2026-12-26부터 `main` 한 줄기로 운영한다. PR은 기능 하나씩 작게, `main` 대상으로 낸다. 공개 Pages 배포는 main에서만 한다.
- 커밋 끝에 작성 에이전트를 밝힌다: `Agent: Codex`, `Agent: Gemini`, `Co-Authored-By: Claude …`.
- 사진·위치가 기기를 떠나는 호출은 사람이 켠 동의 값을 인자로 받는다(`src/lib/consent/transmission.ts`, INV-11).
- AI 결과는 근거가 허락하는 만큼만 말한다. 종 이름 문턱은 `src/lib/lens/candidate-strength.ts`의 상수 하나다.
- 워커는 `.harness2/guardrails/`, `.harness2/rubrics/`, `scripts/check-rubrics.mjs`, `docs/agents/rubrics.json`을 고치지 않는다.
- 머지·공개 배포·홈페이지(Cloudflare) 출시는 사람이 고른다. 테스트 통과를 실행권으로 해석하지 않는다.
- 세션 시작은 `PROGRESS.md` → `FEATURES.json` → `node scripts/loop-intake.mjs next`. 한 번에 한 기능. 끝낼 때 `PROGRESS.md`에 한 줄.
- "됐다"고 말하기 전 검증 순서는 `.claude/skills/verify/SKILL.md`. 원칙 표는 `docs/agents/PRINCIPLES.md`.
- 캠프 댓글·게시물 본문을 읽는 자동화는 게시·전송·배포·머지 권한을 갖지 않는다. 공개로 나가는 항목은 항목별 홈페이지 동의(기본 꺼짐)와 검토를 둘 다 통과해야 한다(ADR 0004).
- 워커는 `.harness2/loop/failures.jsonl`과 `scripts/loop-cycle.mjs`도 고치지 않는다(검수자 소관).
