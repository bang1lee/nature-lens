# 하트비트 런북: 맥미니 상시 구동

2026-12-26부터 하트비트는 맥미니의 launchd 잡 하나(`kr.newleaf.nl-heartbeat`)뿐이다. 하네스 보드(Jetpost)의 "맥미니 상시 구동 설계"를 따른다.

**폐기:** `feat/orchestration-mvp-20261201`에 직접 푸시하던 옛 Paseo 하트비트(M1~M8, 2026-12-06 완료)는 다시 켜지 않는다. 그 브랜치는 지워졌다. `STATE.json`, `ROADMAP.md`, `PROGRESS_LOG.md`, `RESEARCH_LOG.md`는 그때의 기록이다.

## 시간표 (KST)

| 시각 | 누가 | 하는 일 | 모델을 부르지 않는 때 |
|---|---|---|---|
| 07:30 | Gemini | 받아 둔 리서치 노트를 다이제스트 PR로 | 새 노트가 없음 |
| 13:00 | Gemini(렌즈), Codex(보리의 텃밭) | 프로젝트마다 `ready` 티켓 1개 → 초안 PR | `ready` 티켓이 없거나 열린 PR이 이미 잡음 |
| 22:00 | 스크립트 | 게임 화면 6뷰와 30초 프레임 시간 | 항상 |
| 22:30 | Claude | 하트비트 PR 검수·판정, 다이제스트 분류, 하네스 보드 현황표, 다음 날 쓸 리서치 노트 받아 두기 | 부를 수 없으면 건너뜀 |

어느 회차든 마지막 성공에서 6일이 지났으면 Supabase에 읽기 요청 한 번을 보낸다(무료 플랜은 7일 동안 활동이 없으면 멈춘다).

## Git 규칙
- 하트비트는 자기 클론에서만 일한다. 사람이 쓰는 작업 폴더는 건드리지 않는다.
- 모든 변경은 새 브랜치 → **`main` 대상 PR**. `main` 직접 푸시, 강제 푸시, 브랜치 삭제는 클론의 `pre-push` 훅이 거절한다.
- 워커는 커밋과 푸시를 하지 않는다. 스크립트가 소유 파일(`owns`)과 검사를 확인한 뒤 올린다.
- 머지는 Claude가 판정하고, 스크립트가 하트비트 PR인지, `main` 대상인지, CI가 초록인지 다시 확인한 뒤 실행한다.
- 결제·요금제 변경, 배포, 외부 게시는 하지 않는다. 키와 토큰은 로그와 저장소에 적지 않는다.

## 멈춤 규칙
- 잠금 파일 하나로 동시에 두 번 돌지 않는다.
- Gemini 5시간 또는 주간 잔량이 15% 아래면 그 회차를 건너뛴다.
- 구현은 한 번 고쳐 보고(모두 2회) 실패하면 초안 PR에 실패를 적고 멈춘다. 같은 티켓을 다시 잡지 않는다.
- 회차마다 제한 시간이 있다. 한도 오류가 나면 그 회차만 멈춘다.

## 보기와 끄기
스크립트와 로그는 저장소 밖 맥미니의 `~/nl-ops/`에 있다. 로그는 `~/nl-ops/logs/날짜-회차.log`, 게임 화면은 `~/nl-ops/shots/bori/날짜/`.

```bash
launchctl list | grep nl-heartbeat                              # 상태
~/nl-ops/heartbeat.sh noon --project all --dry-run              # 모델 없이 시험
launchctl bootout gui/$(id -u)/kr.newleaf.nl-heartbeat          # 끄기
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/kr.newleaf.nl-heartbeat.plist  # 켜기
```
