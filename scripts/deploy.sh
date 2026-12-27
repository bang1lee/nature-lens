#!/usr/bin/env bash
# Nature Lens production deploy — same script on the Mac mini (server) and the MacBook.
# Banglee 12-27: "서버에서도 할 수 있고 맥북에서도 할 수 있게".
#
#   bash scripts/deploy.sh            # Pages(homepage embed) + lens Worker
#   bash scripts/deploy.sh --pages    # only Pages
#   bash scripts/deploy.sh --worker   # only lens Worker
#   bash scripts/deploy.sh --check    # preflight only, deploy nothing
#   bash scripts/deploy.sh --force    # deploy even if the live site already serves HEAD
#
# Safe on either device at any time: it deploys only main == origin/main whose CI passed,
# and skips a target whose live /version.txt already equals HEAD, so two devices can't
# double-deploy the same commit. Values from .env.deploy are never printed.
set -euo pipefail

REPO=bang1lee/nature-lens
PAGES_PROJECT=nature-lens-mvp
PAGES_URL=https://nature-lens-mvp.pages.dev
WORKER_URL=https://nature-lens.light-one.workers.dev
REQUIRED_VARS=(NEXT_PUBLIC_IDENTIFY_URL NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)

do_pages=1; do_worker=1; check_only=0; force=0
for a in "$@"; do
  case "$a" in
    --pages) do_worker=0 ;;
    --worker) do_pages=0 ;;
    --check) check_only=1 ;;
    --force) force=1 ;;
    *) echo "unknown option: $a" >&2; exit 2 ;;
  esac
done

cd "$(git rev-parse --show-toplevel)"
host=$(hostname -s 2>/dev/null || hostname)
log_dir=.deploy-log; mkdir -p "$log_dir"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
fail() { echo "✗ $*" >&2; exit 1; }
ok() { echo "✓ $*"; }

# 1. Code: clean main, identical to GitHub
[ "$(git rev-parse --abbrev-ref HEAD)" = main ] || fail "main 브랜치가 아니에요 (git checkout main)"
[ -z "$(git status --porcelain --untracked-files=no)" ] || fail "커밋 안 된 변경이 있어요"
git fetch -q origin main
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || fail "origin/main과 달라요 (git pull --ff-only)"
sha=$(git rev-parse HEAD); short=${sha:0:7}
ok "코드 main $short ($host)"

# 2. CI passed for exactly this commit
command -v gh >/dev/null || fail "gh가 없어요 (brew install gh && gh auth login)"
ci=$(gh api "repos/$REPO/commits/$sha/check-runs" --jq '[.check_runs[]|select(.name=="verify")|.conclusion][0]' 2>/dev/null || true)
[ "$ci" = success ] || fail "이 커밋의 CI verify가 성공이 아니에요 (지금: ${ci:-없음})"
ok "CI verify 성공"

# 3. Build settings present (names only)
[ -f .env.deploy ] || fail ".env.deploy가 없어요 (docs/deploy/ANYWHERE.md 1단계)"
set -a; . ./.env.deploy; set +a
for v in "${REQUIRED_VARS[@]}"; do [ -n "${!v:-}" ] || fail ".env.deploy에 $v 가 비어 있어요"; done
ok "빌드 설정 ${#REQUIRED_VARS[@]}개 있음"

# 4. Cloudflare sign-in on this device
npx --yes wrangler whoami >/dev/null 2>&1 || fail "이 기기에서 Cloudflare 로그인이 필요해요 (npx wrangler login)"
ok "Cloudflare 로그인됨"

live() { curl -fsS "$1/version.txt?t=$(date +%s)" 2>/dev/null | head -c 40 || true; }
pages_live=$(live "$PAGES_URL"); worker_live=$(live "$WORKER_URL")
echo "  지금 운영: Pages ${pages_live:0:7}${pages_live:+ }${pages_live:-(기록 없음)} · Worker ${worker_live:0:7}${worker_live:-(기록 없음)}"
if [ $force -eq 0 ]; then
  [ "$pages_live" = "$sha" ] && { do_pages=0; ok "Pages는 이미 $short — 건너뜀"; }
  [ "$worker_live" = "$sha" ] && { do_worker=0; ok "Worker는 이미 $short — 건너뜀"; }
fi
[ $check_only -eq 1 ] && { ok "점검만 끝 (--check)"; exit 0; }
[ $do_pages -eq 0 ] && [ $do_worker -eq 0 ] && { ok "올릴 것 없음"; exit 0; }

# 5. Remember what is live now, for rollback
{
  echo "$stamp host=$host sha=$sha pages_before=${pages_live:-none} worker_before=${worker_live:-none}"
  [ $do_pages -eq 1 ] && npx --yes wrangler pages deployment list --project-name "$PAGES_PROJECT" 2>/dev/null | head -8
  [ $do_worker -eq 1 ] && npx --yes wrangler deployments list 2>/dev/null | head -12
} >> "$log_dir/history.log" || true
ok "되돌릴 배포 기록: $log_dir/history.log"

npm ci --silent

wait_live() { # url expected
  for _ in $(seq 1 18); do [ "$(live "$1")" = "$2" ] && return 0; sleep 10; done; return 1
}

if [ $do_pages -eq 1 ]; then
  npm run -s build:cloudflare
  printf '%s\n' "$sha" > out/version.txt
  (cd deploy/pages && npx --yes wrangler pages deploy ../../out --project-name "$PAGES_PROJECT" --branch main --commit-hash "$sha" --commit-dirty=false)
  wait_live "$PAGES_URL" "$sha" || fail "Pages가 3분 안에 $short 를 내보내지 않아요 — $log_dir/history.log의 이전 배포로 되돌리기 검토"
  curl -fsS -o /dev/null "$PAGES_URL/embed/" && curl -fsS -o /dev/null "$PAGES_URL/lens/" || fail "Pages /embed/ 또는 /lens/ 응답 실패"
  ok "Pages $short 운영 확인 (/version.txt, /embed/, /lens/)"
fi

if [ $do_worker -eq 1 ]; then
  NEXT_PUBLIC_YEARBOOK_GROUPS=1 npm run -s build:cloudflare
  printf '%s\n' "$sha" > out/version.txt
  npx --yes wrangler deploy
  wait_live "$WORKER_URL" "$sha" || fail "Worker가 3분 안에 $short 를 내보내지 않아요 — npx wrangler rollback 검토"
  curl -fsS -o /dev/null "$WORKER_URL/lens/" || fail "Worker /lens/ 응답 실패"
  ok "렌즈 Worker $short 운영 확인"
fi

echo "$stamp host=$host sha=$sha done pages=$do_pages worker=$do_worker" >> "$log_dir/history.log"
echo
echo "다음: docs/deploy/LATEST.md에 커밋 $short, 기기 $host, 확인 결과를 적어 PR. 화면 확인(대기 안내·카운트다운)은 사람/듀엣이 스크린샷으로."
