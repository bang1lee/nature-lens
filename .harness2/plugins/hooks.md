# Harness² Plugins & Verification Hooks

이 프로젝트의 로컬 환경(macOS, Node 22, Python 3.14, Vite/Playwright/Supabase/PGlite)에서 Harness² 외부 벤치마크 의존성 없이 동일한 폐쇄 루프를 재현하기 위한 훅 구성:

1. **Git Pre-Commit Hook (`.githooks/pre-commit`)**:
   - worktree 격리 `core.hooksPath=.githooks`로 자동 실행.
   - `npm run test:boundary && npm run typecheck && npm run typecheck:worker` 강제.
2. **Adversarial Browser Probe Plugin (`expect-cli` + Playwright)**:
   - 모든 UI/API 변경 후 실제 브라우저에서 기능·WCAG 접근성(axe-core)·Web Vitals·뷰포트 레이아웃을 적대적으로 검증.
3. **Database RLS Probe Plugin (`@electric-sql/pglite` / `tests/lens-vault-rls.mjs`)**:
   - 로컬 PostgreSQL WASM 인스턴스에 마이그레이션 SQL을 실제 적용하고 다중 테넌트 JWT 컨텍스트(`auth.uid()`)로 RLS 정책 검증.
4. **Telemetry & Reflection Memory (`.harness2/memory/lessons.jsonl`)**:
   - 매 라운드 종료 시 JSONL 1줄씩 교훈(실패 원인, 해결 패턴, 다음 라운드 체크 포인트)을 영구 기록.
