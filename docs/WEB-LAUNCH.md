# 웹 베타 출시 준비 — 2026-09-30

## 최신 출시 범위

2026-09-30: 데스크톱·노트북 브라우저 웹앱을 우선한다. 아래 Android·홈 화면 설치 표는 후속 참고용이며 첫 데스크톱 웹 베타 출시 조건이 아니다. Mac Chrome/Safari의 업로드·웹캠·저장·백업 및 실제 API 검증에 집중한다. Windows 브라우저 지원은 실기기 확인 전 보장하지 않는다.

## 확인된 현재 상태

기존 GitHub Pages: https://bang1lee.github.io/nature-lens/ (workflow 배포, HTTPS 강제 활성화). 확인 당시 `/board/`는 HTTP 404: 이번 로컬 작업은 아직 게시되지 않았다. Cloudflare CLI 로그인은 만료 상태다. 별도 호스팅을 만들 필요 없이 기존 Pages를 사용할 수 있다.

이번 로컬 검증: 단위 34개, 브라우저 21개, 타입 검사, `/nature-lens` 경로 정적 빌드 통과. 운영 의존성 `npm audit --omit=dev`의 알려진 취약점 0개. 실제 배포 파일로 첫 방문 오프라인 보드, 가상 카메라 촬영·저장·재접속, manifest, 기존 PDF 출판 검사 통과. 실기기 검증 또는 보안 전체 감사라는 의미는 아니다.

## 배포 순서

1. 이 변경을 검토 후 GitHub 저장소 main에 반영한다. 기존 workflow가 단위·기존 화면·새 카메라/인식 화면·운영 빌드 검사를 실행한 후 Pages에 배포한다.
2. 배포 작업 성공 후 `https://bang1lee.github.io/nature-lens/board/`를 Mac Chrome/Safari, Android Chrome에서 연다. 기존 주소는 사용자의 로컬 저장소를 유지하기 위해 유지한다.
3. 아래 실기기 표를 직접 확인하고 소수 사용자에게 베타로 제공한다. 데이터 삭제·손실이 발견되면 확대를 중지한다.
4. 문제가 생기면 Pages의 직전 정상 배포를 다시 게시한다. 브라우저 IndexedDB를 지우거나 스키마를 되돌리지 않는다. API 문제는 `IDENTIFY_ENABLED=false`로 먼저 차단한다.

## 실기기 확인표 (아직 미확인)

| 항목 | Mac Chrome | Mac Safari | Android Chrome |
|---|---|---|---|
| HTTPS·카메라 권한 허용/거부/재허용 | 미확인 | 미확인 | 미확인 |
| 사진 촬영·카메라 꺼짐·다른 앱 전환 | 미확인 | 미확인 | 미확인 |
| 전후면 전환·회전·사진 선택 | 미확인 | 미확인 | 미확인 |
| 저장→종료→재접속→검색 | 미확인 | 미확인 | 미확인 |
| 최초 온라인 이후 오프라인 촬영·저장 | 미확인 | 미확인 | 미확인 |
| 백업 내보내기·다른 브라우저 복원 | 미확인 | 미확인 | 미확인 |
| 홈 화면 설치 후 같은 흐름 | 미확인 | 미확인 | 미확인 |

Android 연결 장치와 adb가 현재 확인되지 않았다. USB 원격 디버깅을 쓰면 공개 배포 이전에도 PC의 로컬 서버를 휴대폰 localhost로 포트 전달할 수 있다. 브라우저 데이터는 주소와 브라우저마다 별개이며 자동 동기화되지 않는다. localhost 기록은 Pages로 자동 이동하지 않으므로 기존 백업/복원을 이용한다.

## 실제 인식 API 연결

Pages는 정적 파일 호스팅이므로 Node 인식 서버는 별도 HTTPS 서버가 필요하다. `server/start.mjs`를 Node 22.18 이상에서 실행하고 SQLite 경로를 영속 디스크에 둔다. 인스턴스는 하나로 시작한다. 여러 인스턴스가 별도 SQLite를 쓰면 전체 일일 한도가 공유되지 않는다.

비밀 값은 저장소나 채팅에 넣지 않고 서버 환경에 설정한다:

- `IDENTIFY_ENABLED=true`
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`
- `PLANTNET_API_KEY` 및/또는 `KINDWISE_INSECT_API_KEY`
- `IDENTIFY_ALLOWED_ORIGINS=https://bang1lee.github.io` (경로 포함 금지)
- `IDENTIFY_POLICY_URL`: 실제 운영자·사진 전송·보관/삭제·제공자 설명이 있는 HTTPS 페이지
- `IDENTIFY_LEDGER_PATH`: 영속 디스크의 절대 경로

웹 빌드에 `NEXT_PUBLIC_IDENTIFY_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`를 설정한다. provider 비밀 키에 NEXT_PUBLIC 접두사를 붙이지 않는다. API 설정 후 웹을 다시 빌드해야 한다. GitHub Actions 빌드 환경에도 공개 설정을 연결해야 하며 현재는 AI 비활성 로컬 보드 베타다.

`npm run identify:preflight`는 누락/형식만 출력하고 비밀 값·사진을 보내지 않는다. 성공해도 인증정보의 유효성이나 API 정확도를 검증한 것은 아니다. 현재 환경에서는 설정이 없어 예상대로 실패한다.

실제 호출은 운영자가 전송 권한을 가진 식물·곤충 사진으로 한다. 식물/곤충/무관한 사진 각각의 결과, 시간 초과, 잘못된 키, 로그인 만료, 할당량 소진을 확인한다. 점수는 확률/정확도 보증이 아니며 이름 후보는 수동 검수한다. 최소 30장씩의 라벨 있는 사진으로 top-1/top-3 적중률·오답/보류율·응답시간·건당 비용을 기록한 뒤 공개 범위를 결정한다. 30장은 초기 점검 제안 수치이며 정확도 인증 기준이 아니다.

## 베타 이후

공동 편집·공개 링크·자동 동기화는 아직 구현되지 않았다. 후속 작업에는 보드 소유자/초대 권한, 비공개 기본값, 사진 저장·삭제, 충돌 처리, 계정 탈퇴, 공개 링크 회수 및 신고 처리가 포함된다. 첫 베타에서는 개인 보드와 백업을 검증한다.

## Nature Lens V2 (/lens/) & 패들렛 캠프 보드 (/lens/camp/*) 실서비스 운영 체크리스트

### 1. 서버(비밀) & 웹 빌드(공개) 환경변수 체크표

비밀 값(API 키·서비스 롤 키·HMAC 시크릿·교사 PIN 해시 솔트)은 절대 `NEXT_PUBLIC_` 접두사로 노출하지 않고 Node 게이트웨이 또는 비밀 저장소 환경에만 설정한다.

| 구분 | 변수명 | 권장값 / 형식 | 주의사항 |
|---|---|---|---|
| **서버 필수** | `IDENTIFY_ENABLED` | `true` | 장애 시 `false`로 즉시 차단 |
| **서버 필수** | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | `https://...supabase.co` | HTTPS 필수 |
| **서버 필수** | `PLANTNET_API_KEY` | 공급자 API 키 | 유료 키 실호출 전 승인 필요 |
| **서버 필수** | `IDENTIFY_ALLOWED_ORIGINS` | `https://bang1lee.github.io` | 쉼표 구분 `https://` 오리진만 허용 (끝 `/`·와일드카드 `*`·`http://` 금지) |
| **서버 필수** | `IDENTIFY_POLICY_URL` | `https://.../identification-policy.html` | HTTPS 정책 안내 페이지 |
| **서버 필수** | `IDENTIFY_LEDGER_BACKEND` / `IDENTIFY_LEDGER_PATH` / `SUPABASE_SERVICE_ROLE_KEY` | `supabase` + 서비스 키 또는 `/` 절대경로 | 영속 스토리지 필수 |
| **V2·캠프 필수** | `LENS_VAULT_DIR` | `/var/lib/nature-lens/vault` | `/`로 시작하는 영속 디스크 경로 |
| **V2·캠프 필수** | `LENS_DEMO_IDENTIFY` | `false` | 실서비스에서 `true` 설정 금지 (로컬 체험 휴리스틱 비활성) |
| **V2 게스트 인증** | `LENS_GUEST_AUTH_ENABLED`, `LENS_GUEST_AUTH_SECRET` / `LENS_GUEST_SECRET_PATH` | `true`, 32자 이상 랜덤 시크릿 또는 `LENS_VAULT_DIR` **외부** 절대경로 | 시크릿을 설정할 경우 enabled 여부와 무관하게 32자 미만이면 기동 실패 |
| **V2 운영 가드** | `LENS_MAX_VAULT_BYTES`, `LENS_MAX_CAMP_BYTES`, `LENS_MAX_CAMP_BOARDS`, `TRUST_PROXY` | 기본 512MB / 500방, `TRUST_PROXY=true\|false` | 상한 초과 시 사진 HTTP `507`, 방 생성 HTTP `429` 반환 |
| **V2 AI 도감(선택)** | `GEMINI_API_KEY` (또는 `GOOGLE_API_KEY`) | 서버 비밀 키 | AI 기본법 제31조 `AI 안내 참고` 고지와 함께 동작 |
| **웹 빌드(공개)** | `NEXT_PUBLIC_IDENTIFY_URL`, `NEXT_PUBLIC_LENS_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `https://...` | 비밀 키 접두사(`NEXT_PUBLIC_*_API_KEY`, `SERVICE_ROLE` 등) 절대 금지 |
| **웹 빌드(Pages)** | `NEXT_PUBLIC_BASE_PATH`, `NEWLEAF_EMBED_ORIGIN` | `/nature-lens`, `https://newleaf.or.kr` | `BASE_PATH` 끝 `/` 금지, `EMBED_ORIGIN` 와일드카드 `*` 금지 |
| **Worker(전달)** | `IP_HASH_SECRET`, `TRANSFER_*_LIMIT` | 32자 이상 랜덤 시크릿, 양의 정수 | `IP_HASH_SECRET` 누락·공백 시 `/api/transfers` 503 fail-closed |

### 2. 스코프별 프리플라이트 드라이런 (`identify:preflight`)

```bash
# 전체 기본(core + lens + pages) 진단 (비밀 값 비출력, 외부 API 무호출)
npm run identify:preflight

# 스코프별 개별 점검 (all | core | lens | pages | worker)
node scripts/identify-preflight.mjs --scope=lens
node scripts/identify-preflight.mjs --scope=pages
node scripts/identify-preflight.mjs --scope=worker
```

### 3. Supabase RLS 마이그레이션 & PGlite 검증

실서비스 Supabase 반영 전 아래 두 마이그레이션 적용 순서와 로컬 PGlite 권한 격리 테스트를 확인한다:
1. `supabase/migrations/20261204000000_private_vault_and_camp_schema.sql` (개인 보관함 + 1차 캠프 테이블/RLS)
2. `supabase/migrations/20261206000000_camp_padlet_rls.sql` (패들렛 방 템플릿/모둠/미션, 카드 교사 모더레이션 `pinned`/`hidden`, `camp_reactions`, `camp_comments`, 학생 사칭 방지 트리거)
3. 로컬 실증 확인: `node tests/lens-vault-rls.mjs` (교사/학생/비멤버 격리 PASS 확인)

### 4. Cloudflare Worker & Static Pages 설정 정합성

- `wrangler.jsonc`: `assets.directory = "./out"`, `run_worker_first = ["/api/*"]`, `html_handling = "force-trailing-slash"`, `DB` D1 바인딩 확인.
- `wrangler.qa.jsonc`: 정적 QA 전용(`run_worker_first`·`d1_databases` 미포함 비용 가드레일 유지).
- `deploy/pages/wrangler.jsonc`: `pages_build_output_dir = "../../out"`.
- `npm run build` 시 `scripts/build-embed-headers.mjs`가 `public/_headers` 기반으로 `/embed/`용 `Content-Security-Policy: frame-ancestors ...` 헤더를 자동 생성한다.
- 점검 명령: `npm run typecheck:worker && npm run test:worker`

### 5. 캠프 현장 장애 대응 및 G5 롤백 안전장치

- **즉시 차단**: 식별 공급자 장애나 비정상 과금 징후 시 서버 환경에서 `IDENTIFY_ENABLED=false`로 즉시 전환한다.
- **야외 음영지역/백엔드 단절**: 캠프 보드는 오프라인 대기열(`pendingSync` IndexedDB)로 관찰 카드를 보존하고, 복구 시 자동·수동 동기화한다.
- **G5 롤백 안전장치**: 현장 캠프 운영 중 이전/동작 차질 발생 시 캠프 도감 모달의 JSON 백업(`nature-lens-camp-*.json`) 및 출판 작업실 JSON(`nature-lens-studio-camp-*.json`)으로 모든 사진(EXIF 제거 완료)·기록을 즉시 보전하고, 안정화 전까지 기존 운영 채널(패들릿)과 병행할 수 있다.

근거: [GitHub Pages HTTPS](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https), [Android 로컬 서버 포트 전달](https://developer.chrome.com/docs/devtools/remote-debugging/local-server).
