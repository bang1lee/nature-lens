# 운영 이어받기 (2026-12-26 낮)

네이처 렌즈 운영 루프를 어느 기계에서든 이어서 돌리기 위한 한 장짜리 규칙. 클라우드 세션, 맥북, 맥미니 중 하나가 멈추면 다른 하나가 이 파일부터 읽고 이어 간다. 네이처 렌즈는 뉴리프 홈페이지에 들어가 많은 사람이 쓰는 앱이라 main은 곧 운영본이다.

## 기계별 역할 (2026-12-26 Banglee)
- **맥미니 = 상시 서버.** 늘 켜 두고 루프·배포·Gemini 워커를 돌린다. Cloudflare 로그인도 여기.
- **맥북 = 언제든 인계.** 맥북에서 이어받을 땐 `git pull` 후 `PROGRESS.md` 마지막 줄부터 읽고, 열린 초안 PR(누가 무엇을 잡았나)을 본 뒤 잡히지 않은 일만 잡는다. 맥북에서 끝낸 일도 같은 방식으로 `PROGRESS.md`에 남겨 맥미니가 이어 가게 한다.
- **클라우드 세션 = 보고·검수.** 코드 PR과 상태 보고, 배포된 화면 시각 확인(스크린샷)을 맡는다. Cloudflare에는 못 올린다.
- 셋 다 상태는 git(main, 열린 PR, `PROGRESS.md`, `.harness2/loop/backlog.json`)으로만 주고받는다. 기계 안에만 있는 메모는 인계되지 않는다.

## 시작할 때 (매번)
1. `git checkout main && git pull`
2. `PROGRESS.md` 마지막 줄 → `FEATURES.json` → `node scripts/loop-intake.mjs list`
3. 열린 PR 확인: `gh pr list` 또는 GitHub 화면. **이미 누가 잡은 일은 잡지 않는다.**
4. 한 번에 티켓 하나. 잡자마자 `기계-주제-날짜` 브랜치로 **초안 PR을 먼저 연다**(이게 "내가 잡음" 표시).

## 한 바퀴
1. 구현 → `.claude/skills/verify/SKILL.md` 순서로 확인(유닛, 타입, 해당 e2e).
2. `node scripts/check-rubrics.mjs --base origin/main --fast` 통과.
3. 커밋 끝에 `Agent: <누가> (<기계>)` 와 공동 작성자 줄.
4. 푸시 → PR CI 초록 → 머지(merge commit). main 푸시 CI와 GitHub Pages 배포 성공 확인.
5. **머지 후 즉시 배포**(아래). 클라우드 세션은 Cloudflare에 못 올리니, 맥 세션이 main을 받아 바로 올린다.
6. `PROGRESS.md`에 한 줄, 티켓은 `node scripts/loop-intake.mjs triage ID --status done --why "#PR"`.

## 머지 후 즉시 배포 (2026-12-26 Banglee 결정)
MVP·시험 모델 단계라 CI 통과·검수 끝난 변경은 기다리지 않고 Cloudflare까지 바로 올린다.
- 맥 세션이 main의 새 머지를 보면: `git pull` → 바뀐 곳에 맞춰 `docs/deploy/DOTS-ORDER.md`의 해당 단계만 실행(`worker/yearbook*` → 3단계, `worker/` 또는 `server/` → 4단계, 화면 `src/` → 5단계).
- 올리기 전 지금 배포 ID를 적고, 올린 뒤 그 단계의 확인(health, 화면 흐름)을 본다. 확인 실패면 적어 둔 ID로 즉시 되돌리고 멈춘다.
- 결과는 `PROGRESS.md`에 한 줄: 커밋 / 올린 것 / 확인한 것 / 되돌릴 ID / **배포 주소**.
- 시험 단계라 배포마다 Banglee가 화면으로 확인한다: 배포 주소를 남기면 클라우드 세션이 렌즈 첫 화면, 시작 동의 카드, 자연캠프 탭, 도감을 열어 스크린샷으로 보고한다.
- 이 규칙이 바꾸지 않는 것: 결제·요금제 변경 금지, 뉴리프 홈페이지 iframe 주소 변경 금지, 비밀값 기록 금지.

## 다음 일 (우선순위)
1. 닷츠 배포 주문서 1~7단계를 지금 main으로 한 번 전부 실행(`docs/deploy/DOTS-ORDER.md`) — 맥에서만 가능. 3단계에 운영자 내보내기 비밀값 넣기 포함. 그 뒤로는 위 "머지 후 즉시 배포".
2. 머지 끝난 옛 브랜치 삭제 — 주문서 8단계 한 줄, 그 뒤 생긴 머지 브랜치는 아래 명령으로.
3. ~~`IDEA-4848b61f` 홈페이지 이야기 피드~~ — 맥미니가 #35로 머지(12-26). 배포만 남음.
4. `IDEA-7b74f6b9` 오프라인 e2e가 고정 응답 없는 로컬 서버를 부르면 실패하게 하는 가드.
5. `IDEA-017e98d0` 화면 단순화 점검(선택지·글 줄이고 아이콘·그림으로).
6. 그다음 `IDEA-961a13ce` 종 글 캐시, `IDEA-666bc39b` 역할과 검증.

```bash
# 2번 뒤에 새로 쌓인 머지 브랜치 정리 (남길 셋은 제외)
git fetch --prune origin
git branch -r --merged origin/main | sed 's#^ *origin/##' \
  | grep -vE '^(HEAD|main|release/lens-20261221-static|docs/research-20261013-seek|claude/inspiring-hopper-nhblqn)' \
  | xargs -n 20 git push origin --delete
```

## 지금 돌고 있는 것
- 상시 서버는 맥미니다. 하루 네 번 도는 하트비트의 시간표, 규칙, 끄는 법은 [런북](../../.harness2/heartbeat/RUNBOOK.md)에 있다. 다른 기계에서는 하트비트를 켜지 않는다.
- 지금 배포된 주소, 되돌릴 ID, 화면은 [LATEST.md](../deploy/LATEST.md). 배포할 때마다 스크린샷과 함께 새로 바꾼다.

## 하지 않는 것
- main 직접 푸시, 남의 커밋 위 force-push·rebase, CI 빨간 채 머지.
- 결제, 유료 API 호출, 요금제 변경(Cloudflare Workers Paid 전환은 Banglee 결정 대기).
- Pl@ntNet 비영리 신청(시험용 모델과 새 뉴리프 홈페이지가 생긴 뒤 Banglee가 정함).
- 뉴리프 홈페이지 iframe 주소 변경, Slack·외부 게시(초안까지만).
- 이 저장소는 공개 — 개인 경로, 토큰, 비밀값을 파일·커밋·로그에 적지 않는다.
- 캠프 댓글을 읽는 자동화에는 게시·전송 권한을 주지 않는다(ADR 0004).

## Gemini 워커
리서치 레인(`docs/agents/research-lane.md`)과 긴 조사는 Gemini에 맡긴다(Banglee: 구글 토큰 우선). 결과는 `node scripts/loop-intake.mjs digest FILE`로 후보 티켓이 되고, 사람이 정한 것만 `ready`가 된다. Gemini가 쓴 코드는 같은 PR·CI 규칙을 탄다.
