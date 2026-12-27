# 어느 기기에서든 운영 배포 (2026-12-27)

Banglee: "서버에서도 할 수 있고 맥북에서도 할 수 있게." 맥미니(상시 서버)와 맥북이 **같은 명령 하나**로 배포한다. 기기끼리 SSH로 넘겨주지 않아서, 한쪽이 꺼지거나 접속이 막혀도 다른 쪽에서 바로 된다.

```bash
cd nature-lens && git checkout main && git pull --ff-only && npm run deploy:prod
```

스크립트(`scripts/deploy.sh`)가 하는 일: main이 GitHub와 같은지 → 그 커밋 CI가 초록인지 → `.env.deploy` 값이 다 있는지(값은 출력 안 함) → 이 기기 Cloudflare 로그인 → 운영 `/version.txt`가 이미 같은 커밋이면 건너뜀(두 기기 중복 배포 방지) → 지금 배포를 `.deploy-log/history.log`에 적고 → Pages와 렌즈 Worker 배포 → 운영이 새 커밋을 내보내는지 확인. `--check`는 점검만, `--pages`/`--worker`는 하나만.

## 기기마다 처음 한 번 (Banglee가 직접)

| 기기 | 할 일 |
|---|---|
| 맥미니 | `cd nature-lens && npx wrangler whoami`로 로그인 확인만. 안 되어 있으면 `npx wrangler login`. `.env.deploy`는 이미 있음 |
| 맥북 | ① 맥미니의 `nature-lens/.env.deploy`를 맥북 `nature-lens/`에 같은 이름으로 복사(AirDrop이나 1Password, 채팅·저장소에는 올리지 않기) ② `npx wrangler login` ③ `gh auth status`가 안 되면 `gh auth login` |

맥북→맥미니 SSH 키는 이제 배포에 필요 없다. 맥북에서 맥미니 작업을 시키고 싶을 때만 맥북에서 `ssh-copy-id <맥미니 사용자>@<맥미니 Tailscale 이름>`(암호는 본인이 터미널에 입력).

## 누가 돌리나
- 기본: 맥미니(닷츠 또는 '듀엣 연결' 세션). 하네스 보드의 배포 주문을 받으면 위 명령 한 줄.
- 맥미니가 꺼져 있거나 막히면: 맥북에서 같은 명령. 운영 `/version.txt`를 보고 이미 올라간 커밋은 건너뛰니 겹쳐도 안전하다.
- 예비: CI `cloudflare` 작업(저장소 시크릿이 없으면 잠듦, RUNBOOK 참고).

## 되돌리기
Pages는 Cloudflare 대시보드 → Pages → nature-lens-mvp → Deployments에서 직전 배포 Rollback. 렌즈 Worker는 `npx wrangler rollback`. 무엇이 올라가 있었는지는 그 기기의 `.deploy-log/history.log`.
