---
name: verify
description: Nature Lens에서 PR을 열거나 머지하기 전에 무엇을 어떤 순서로 돌려 확인하는지. 변경을 "됐다"고 말하기 전에 쓴다.
---

# 네이처 렌즈 검증 순서

관측한 것까지만 "완료"라고 쓴다(`done-means-observed@1`). 로컬에서 못 돌린 것은 "CI에서 확인"이라고 적는다.

1. 기준 맞추기: `git fetch origin && git merge origin/main` (뒤처지면 루브릭이 `--strict-base`로 막는다)
2. 빠른 검사: `npm run typecheck && npm run typecheck:worker`
3. 단위 시험: `npx vitest run`
4. 루브릭: `node scripts/check-rubrics.mjs --base origin/main --fast` → 새 실패 0이어야 한다
5. 바꾼 영역의 화면 시험(Playwright, CI에서 돈다): 렌즈 `tests/e2e/`, 모바일 식별 `lens-mobile.playwright.config.ts`, 도감 `npm run test:yearbook:*`
6. Worker를 바꿨으면 `node tests/worker-smoke.mjs`, 도감 Worker면 `node tests/almanac-worker.mjs`
7. PR 본문: 바꾼 것(Before/After), 돌린 검사와 결과, 못 돌린 검사
8. 실패를 고쳤으면 `.harness2/loop/failures.jsonl`에 한 줄(분류·원인·가드). 같은 분류가 가드 없이 두 번이면 targeted eval 티켓을 만든다
9. 회차 끝: `node scripts/check-rubrics.mjs --record --cycle Cn --ticket ID`, `node scripts/loop-cycle.mjs verdict Cn`

배포는 이 순서에 없다. main 머지는 GitHub Pages만 바꾸고, 홈페이지·Worker 배포는 사람이 `docs/deploy/RUNBOOK.md`로 한다.
