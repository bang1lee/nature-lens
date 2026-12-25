# 닷(Codex)에게 줄 배포 주문서 (2026-12-26)

아래를 그대로 닷에게 전달한다. 닷은 맥에서 Cloudflare 권한으로 일한다. 각 단계 결과를 한 줄로 남기고, 실패하면 멈춘다.

1. 준비: `git checkout main && git pull`, `git log -1`의 커밋을 적는다. `npm ci && npm run verify:local -- --skip-nx-cache --output-style=static`가 0 failed인지 본다.
2. 지금 Cloudflare에 올라가 있는 배포 ID 세 개(`nature-lens-mvp` Pages, `nature-lens-yearbook` Worker, `nature-lens` Worker)를 대시보드에서 적는다. 되돌릴 때 쓴다.
3. 도감 Worker: `npm run build:yearbook && npx wrangler deploy --config wrangler.yearbook.jsonc`. `https://nature-lens-yearbook.light-one.workers.dev/api/book/health`가 `{"ok":true}`인지 본다.
4. 렌즈 Worker(공유 서버): 실제 식별 변수와 `NEXT_PUBLIC_YEARBOOK_GROUPS=1`을 둔 채 `npm run deploy:cloudflare`. 그 주소의 `/api/book/health`와 `/lens/?tab=yearbook`에서 모임 만들기 → 다른 브라우저로 초대 참여 → 사진 공유 → 철회까지 확인한다.
5. 홈페이지 임베드(Pages): `npm run deploy:pages`. 깨끗한 브라우저로 `/embed/`, `/lens/`에서 사진 1장으로 시작 카드 한 번 → 후보 → 도감, 두 번째 사진은 버튼 하나, 자연캠프 탭의 큰 화면을 확인한다.
6. 하지 않는 것: 뉴리프 홈페이지의 iframe 주소 변경(Banglee가 정한다), 비밀값을 로그·보고에 적기, 확인 실패 상태로 다음 단계 진행.
7. 보고 한 줄씩: 커밋 / 단계별 확인한 것 / 못 한 것 / 되돌릴 배포 ID. Cloudflare 계정이 Free인지 Paid인지도 적는다(도감 용량 한계가 달라진다, `docs/identification-capacity.md`).
