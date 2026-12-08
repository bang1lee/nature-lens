# Lens V2 Playbook & Tool Guidance (Harness² Skills)

## 도구 및 경계 규칙
1. **단방향 Import 규율 (`scripts/check-boundaries.mjs`)**:
   - `src/**` 파일은 절대 `server/**`를 import하지 않는다.
   - 공유 Zod 스키마와 15종 식물 도감 카탈로그는 `src/lib/lens/`에 두고 `server/`가 relative import한다.
   - `src/lib/lens/contract.ts`와 `src/lib/lens/species-catalog.ts`는 Node 22 native TS type-stripping과 Next.js `tsc` 모두가 통과하도록 상호 로컬 파일 import 없이 `zod`만 import하는 자기완결 모듈로 유지한다 (`import type` 포함 로컬 `.ts` 경로 문제 원천 차단).
2. **정적 Export 호환성 (`next.config.ts`)**:
   - Next.js App Router는 `output: 'export'`, `trailingSlash: true`이다.
   - `/api/*` Route Handler를 만들지 말고, 모든 서버 엔드포인트는 `server/gateway.mjs` + `server/start.mjs`에 둔다.
3. **디자인 자가 비평 규칙 (`frontend-design` + `newleaf.or.kr`)**:
   - `01 / 02 / 03` 번호 장식, ALL-CAPS 영문 eyebrow 남발, `→` 화살표 남발, 모든 카드 동일 그림자를 피한다.
   - 여백, 타이포 위계(`Noto Serif KR` 식물명 + `Montserrat italic` 학명 + `Pretendard` 본문), 사진 비중을 높여 PictureThis 에디토리얼 완성도를 낸다.
   - `#00D255` 버튼·배지 위 텍스트는 반드시 `#061A0E` 사용.
4. **Propose–Probe–Compose 루프**:
   - **Propose**: 빌더가 코드·스타일 구현 또는 수정안 적용.
   - **Probe**: `node .harness2/scripts/probe_harness.mjs --round N`으로 정적·단위·RLS·E2E·WCAG·레이아웃·스크린샷 실측 (`expect-cli` 적대적 브라우저 QA 병행).
   - **Audit**: `design-ux-auditor` (스크린샷 직접 시각 검수 포함), `security-auditor`, `code-reviewer` 3명이 병렬로 P0/P1/P2 판정.
   - **Judge & Reflection**: 판정 결과를 `runs/round-N/judge.json`에 기록하고 교훈을 `memory/lessons.jsonl`에 추가.
   - **Compose**: P0/P1과 주요 P2 개선안을 일괄 합성해 다음 Round로 수렴 (`P0=0, P1=0` 달성까지 반복).
