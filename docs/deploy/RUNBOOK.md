# 배포 절차 (main 한 줄기, 2026-12-26)

배포는 사람(Banglee) 또는 닷(Codex)이 맥에서 한다. 에이전트 클라우드 세션에는 Cloudflare 권한이 없다. 비밀값은 이 문서와 저장소에 적지 않는다.

**한 줄 배포(12-27부터): 맥미니든 맥북이든 `npm run deploy:prod`** — [ANYWHERE.md](ANYWHERE.md). 아래 수동 절차는 스크립트가 하는 일을 풀어 쓴 것이다.

**배포 담당은 닷츠(12-27 Banglee "배포는 닷에게 보내면 해줄거야")**: 검수자가 머지하면 하네스 보드에 배포 주문 카드를 올리고 닷츠가 맥미니에서 아래 절차로 올린 뒤 보드에 보고한다.

**예비 길(지금은 잠듦): CI가 main 머지마다 홈페이지 임베드(Pages)를 배포할 수 있다** (`.github/workflows/deploy.yml`의 `cloudflare` 작업, Banglee "맥미니에서 멈추면 네가 배포 진행해"). 검사(verify)가 통과해야 돌고, 배포 뒤 `https://nature-lens-mvp.pages.dev/version.txt`가 그 커밋인지, `/embed/`·`/lens/`가 열리는지 확인한다. 처음 한 번 Banglee가 GitHub 저장소 설정에 넣는다(값은 어디에도 적지 않는다):
- Secrets: `CLOUDFLARE_API_TOKEN`(권한 Account → Cloudflare Pages: Edit 하나), `CLOUDFLARE_ACCOUNT_ID`
- Variables: 맥의 기존 빌드 설정과 같은 `NEXT_PUBLIC_IDENTIFY_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, 쓰고 있으면 `NEXT_PUBLIC_LENS_API_URL`·`NEXT_PUBLIC_TAXON_INFO`·`NEXT_PUBLIC_AUTH_OTP_ENABLED`·`NEXT_PUBLIC_YEARBOOK_GROUPS`
토큰이 없으면 건너뛰고, 식별 서버 주소 변수가 없으면 샘플 모드 빌드를 막으려고 멈춘다. 두 Worker(도감·렌즈)는 아직 맥에서 배포한다.

## 배포 대상
| 대상 | 주소 | 무엇이 올라가나 | 어떻게 |
|---|---|---|---|
| 검수용 GitHub Pages | `https://bang1lee.github.io/nature-lens/` | main의 정적 빌드. 식별은 샘플 모드, 도감은 개인 기록만 | main에 머지하면 CI가 자동 배포 |
| 홈페이지 임베드(Cloudflare Pages) | `nature-lens-mvp` 프로젝트의 `/embed/`, `/lens/` | 실제 식별·서버가 연결된 빌드 | 맥에서 `npm run deploy:pages` |
| 한 해 도감 Worker | `nature-lens-yearbook` | 도감 앱과 모임 API(Durable Object) | 맥에서 `npm run build:yearbook && npx wrangler deploy --config wrangler.yearbook.jsonc` |
| 렌즈 Worker(공유 서버 후보) | `nature-lens` | 렌즈 정적 자산 + `/api/*` | 맥에서 `npm run deploy:cloudflare` |

## 홈페이지 출시 순서 (닷에게 그대로 전달 가능)
1. `git checkout main && git pull` 후 `git log -1`로 출시할 커밋을 적는다.
2. `npm ci && npm run verify:local -- --skip-nx-cache --output-style=static`가 0 failed인지 본다.
3. 지금 Cloudflare에 올라가 있는 커밋을 기록하고, 되돌릴 배포 ID를 적는다(대시보드 Deployments).
4. 실제 식별 환경 변수(`NEXT_PUBLIC_IDENTIFY_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, 필요하면 `NEXT_PUBLIC_LENS_API_URL`)를 맥의 기존 설정대로 둔 채 `npm run deploy:pages`.
5. 깨끗한 브라우저로 `/embed/`와 `/lens/`를 연다. 공개 시험 사진 1장으로 **처음 한 번 시작 카드(만 14세 이상 / 보호자와 함께)가 나오고 → 한 번 누르면 바로 후보 수신 → 학명 일치 도감**, 두 번째 사진부터는 버튼 하나만 나오는지 확인한다. 점수가 낮은 사진은 "확실하지 않은 식물"로 나오는지 본다. 기존 `/mobile/` 기록이 열리는지도 본다.
6. 보고 한 줄: 커밋 / 확인한 것 / 확인 못 한 것 / 되돌릴 배포 ID. 실패하면 3의 배포로 되돌린다.

## 서버 공유를 켤 때 (공유 서버 PR이 main에 들어간 뒤)
렌즈 Worker(`nature-lens`)가 도감 Worker의 Durable Object를 `script_name`으로 함께 쓰면, 렌즈 안 한 해 도감에서 모임·공동 도감이 같은 주소로 열리고 기존 도감 앱과 같은 데이터를 본다.
1. 도감 Worker를 먼저 배포한다(위 표).
2. `NEXT_PUBLIC_YEARBOOK_GROUPS=1`과 실제 식별 변수를 둔 채 `npm run deploy:cloudflare`.
3. `https://<nature-lens Worker 주소>/lens/?tab=yearbook`에서 모임 만들기 → 다른 브라우저로 초대 참여 → 사진 공유 → 철회를 확인한다.
4. 홈페이지 임베드를 이 Worker 주소의 `/embed/`로 바꿀지는 Banglee가 정한다(뉴리프 홈페이지 편집 화면의 iframe 주소 변경).

## 하지 않는 것
- 기능 브랜치 배포(2026-12-26부터 CI는 main만 Pages로 배포한다).
- 시험·검수 없이 홈페이지 출시, 비밀값을 커밋·로그·보고에 적기.
