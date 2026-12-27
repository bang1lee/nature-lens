# 닷(Codex)에게 줄 배포 주문서 (2026-12-26)

아래를 그대로 닷에게(또는 맥미니 세션에게) 전달한다. 맥에서 Cloudflare 권한으로 일한다. 각 단계 결과를 한 줄로 남기고, 실패하면 멈춘다.

**12-27부터 렌즈 Pages·Worker는 `npm run deploy:prod` 한 줄(맥미니·맥북 어디서든, docs/deploy/ANYWHERE.md).** 아래 3·4·5단계는 스크립트가 대신한다.

**머지 후 즉시 배포 (2026-12-26 Banglee 결정, MVP·시험 모델 단계):** 처음 한 번 1~7단계를 다 돈 뒤로는 main에 머지가 생길 때마다 기다리지 않고 바뀐 곳의 단계만 바로 실행한다(도감 Worker → 3, 렌즈 Worker·서버 → 4, 화면 → 5). 매번 2단계처럼 배포 ID를 먼저 적고, 확인 실패면 그 ID로 되돌린다. 6단계 금지 항목과 결제·요금제 변경 금지는 그대로다.

1. 준비: `git checkout main && git pull`, `git log -1`의 커밋을 적는다. `npm ci && npm run verify:local -- --skip-nx-cache --output-style=static`가 0 failed인지 본다.
2. 지금 Cloudflare에 올라가 있는 배포 ID 세 개(`nature-lens-mvp` Pages, `nature-lens-yearbook` Worker, `nature-lens` Worker)를 대시보드에서 적는다. 되돌릴 때 쓴다.
3. 도감 Worker: 운영자 내보내기 비밀값을 한 번 넣는다 `openssl rand -hex 32 | npx wrangler secret put ADMIN_EXPORT_TOKEN --config wrangler.yearbook.jsonc`(값은 1Password 같은 금고에만 보관, 보고·로그에 적지 않기). 그다음 `npm run build:yearbook && npx wrangler deploy --config wrangler.yearbook.jsonc`. `https://nature-lens-yearbook.light-one.workers.dev/api/book/health`가 `{"ok":true}`인지 본다.
4. 렌즈 Worker(공유 서버): 실제 식별 변수와 `NEXT_PUBLIC_YEARBOOK_GROUPS=1`을 둔 채 `npm run deploy:cloudflare`. 그 주소의 `/api/book/health`와 `/lens/?tab=yearbook`에서 모임 만들기 → 다른 브라우저로 초대 참여 → 사진 공유 → 철회까지 확인한다.
5. 홈페이지 임베드(Pages): `npm run deploy:pages`. 깨끗한 브라우저로 `/embed/`, `/lens/`에서 사진 1장으로 시작 카드 한 번 → 후보 → 도감, 두 번째 사진은 버튼 하나, 자연캠프 탭의 큰 화면을 확인한다.
6. 하지 않는 것: 뉴리프 홈페이지의 iframe 주소 변경(Banglee가 정한다), 비밀값을 로그·보고에 적기, 확인 실패 상태로 다음 단계 진행.
7. 보고 한 줄씩: 커밋 / 단계별 확인한 것 / 못 한 것 / 되돌릴 배포 ID. Cloudflare 계정이 Free인지 Paid인지도 적는다(도감 용량 한계가 달라진다, `docs/identification-capacity.md`).

8. 머지가 끝난 옛 브랜치 정리(Banglee 요청 12-26, 클라우드 세션에선 GitHub가 삭제를 막음). 아래 한 줄을 맥에서 실행한다. 지우기 전 끝 커밋은 `docs/deploy/deleted-branches-20261226.txt`에 남겨 두었다.

```bash
git push origin --delete claude/agents-rubric-checks-20261226 claude/camp-participants-only-20261226 claude/camp-screen-20261226 claude/capacity-and-deploy-20261226 claude/consent-required-arg-20261226 claude/harness-reorg-20261226 claude/land-review-gates-20261226 claude/land-yearbook-app-20261226 claude/lens-yearbook-tab-20261226 claude/loop-intake-main-deploy-20261226 claude/progress-c8-20261226 claude/same-tree-candidates-20261226 claude/same-tree-capture-20261226 claude/shared-yearbook-server-20261226 claude/start-consent-20261226 claude/weak-candidate-label-20261226 claude/yearbook-ghost-camera-20261226 codex/cloudflare-mvp-20261017 codex/lens-review-gates-20261221 codex/yearbook-app-20261225 feat/newleaf-homepage-embed feat/orchestration-mvp-20261201 codex/lens-mobile-identification-20261221 codex/yearbook-pilot-20261224
```

   남겨 둔 것: `release/lens-20261221-static`(PR 없음, 출시 방식 미정), PR #1 `docs/research-20261013-seek`, PR #2 `claude/inspiring-hopper-nhblqn`(열린 PR). 이 셋은 Banglee가 닫으라고 하면 정리한다.
   다시는 쌓이지 않게: 저장소 Settings → General → "Automatically delete head branches"를 켠다.
