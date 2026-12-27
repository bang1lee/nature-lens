# 지금 배포된 것

배포할 때마다 이 파일과 `latest/` 스크린샷을 새로 바꾼다. 이전 배포는 Git 기록과 `PROGRESS.md`에 남는다.

- 지금 서비스 중: 커밋 `d3fa603`(PR #55·#57까지). 2026-12-27 20:43 맥미니에서 `npm run deploy:prod`로 배포.

| 어디 | 열어 볼 주소 | 올린 ID | 되돌릴 ID |
|---|---|---|---|
| 홈페이지 임베드(Pages) | https://nature-lens-mvp.pages.dev/lens/ · https://nature-lens-mvp.pages.dev/embed/ | `e8d386bd-758f-4be7-ba31-ee673cdec30e` | `81ee0ab2-fe4c-442c-8e9d-2b9f929b3bb8`(`1a2f0a2`) |
| 렌즈 Worker(공유 도감) | https://nature-lens.light-one.workers.dev/lens/?tab=yearbook | `da4a1098-bbf9-42f9-8311-b357b4e88cf7` | `8b565fe1-cd8a-4962-b758-3b0f823e888f`(`1a2f0a2`) |
| 도감 Worker | https://nature-lens-yearbook.light-one.workers.dev/ | `193ca933-ec89-41f1-a70e-f9f2e5ffb4c5` | `277f7960-33b7-485c-ad8b-4e1093053759` |

## 확인한 것 (실서비스, 12-27 `d3fa603`)
- CI verify 성공. 두 주소의 `/version.txt`가 `d3fa603`. 두 `/lens/`, `/embed/`, 도감 Worker health가 200. 도감 Worker는 올리지 않았다.
- **잠든 서버 식별 성공(Pages, 단풍나무 샘플):** 6.2초에 "식별 서버를 깨우는 중이에요 · 약 50초"가 뜨고 21.4초에 후보가 나왔다(12번 화면).
- 스크린샷 11장을 새로 찍는 스크립트가 모두 통과했다. 실제 식별 두 번 포함.

**첫 시험은 실패했다.** 배포 직후 첫 식별은 네 번 모두 약 0.15~0.5초 만에 끊겨 44초 뒤 "식별 서버가 아직 응답하지 않아요"로 끝났다. 바로 이어 확인하니 식별 서버 앞단(Render의 Cloudflare)이 이 맥의 요청에 429와 봇 확인 페이지를 돌려주고 있었다. 요청이 앱 서버에 닿지 않은 것이라 되돌리지 않고, 약 10분 뒤 같은 시험을 다시 해 성공했다. 429의 원인과 다른 사용자에게도 생기는지는 확인하지 못했다.

**못 한 것:** 잠든 서버 성공은 한 번만 봤다. 요청이 25초를 넘겨 끊긴 뒤 다시 시도하는 길은 실서비스에서 나오지 않아 못 봤다. 휴대폰 실기기로는 보지 않았다.

## 2026-12-27 앞선 배포와 되돌리기

`59cb503`을 Pages `e964fbb1-edca-4d64-8b3f-266663149422`, 렌즈 Worker `b90460d2-ab80-4fc3-ad9f-1d7389ed1a89`로 올렸다가 `1a2f0a2`로 되돌렸다. 잠든 서버가 요청을 붙잡아 앱의 25초 제한이 먼저 터졌고, 카운트다운이 나오지 않았다. PR #57에서 고쳤다.

## 확인한 것 (실서비스, 12-26 `1a2f0a2`)
- 세 주소와 두 `/api/book/health` 응답 200. 운영자 내보내기는 비밀값 없이 부르면 404.
- 렌즈 첫 화면 맨 아래에 "뉴리프 공식 홈페이지"와 "공개 링크 복사"가 다시 보인다(11번 화면). 복사가 막힌 브라우저에서는 주소창에서 복사하라는 안내가 뜬다. 복사가 실제로 되는 것은 아직 사람이 눌러 보지 않았다.
- 모임 만들기 → 참여 → 사진 공유 → 철회는 앞 배포(`8f7a926`)에서 확인했고, 그 뒤 서버 코드는 바뀌지 않았다.
- `/lens/`에서 앱의 단풍나무 샘플로 시작 카드 한 번 → 실제 식별 후보 → 도감. 두 번째 사진은 버튼 하나. 자연캠프 큰 화면.

## 알려진 문제
- `/embed/stories/`는 "이야기를 불러오지 못했어요"가 나온다. 운영 Supabase에 `20261226000000_homepage_stories.sql`을 아직 적용하지 않았다. 먼저 필요한 `20261118000000_expert_species.sql`도 운영에 없다.
- 렌즈 Worker 주소에서는 사진 식별이 안 된다. 식별 서버가 이 주소를 허용 목록(`IDENTIFY_ALLOWED_ORIGINS`)에 두지 않아 403으로 거절한다. 이번 배포와는 무관하다. 지금 재시도 코드는 이런 거절도 "서버를 깨우는 중"으로 안내하게 된다(코드로 확인, 이 주소의 화면으로는 보지 않음).
- 식별 서버가 쉬고 있으면 첫 식별에 20초에서 1분쯤 걸린다. 앞단이 429로 막는 동안에는 카운트다운이 끝나도 실패한다. 첫 시도가 바로 끊기면 "3초 뒤"에서 "약 50초"로 숫자가 한 번 튄다.
- `scripts/deploy.sh`의 `history.log`에는 렌즈 Worker의 가장 오래된 배포가 적힌다(목록이 오래된 것부터 나오는데 앞 12줄만 남김). Worker를 되돌릴 때는 이 표의 ID를 쓴다.
- 휴대폰 폭에서 한 해 도감 윗줄 글자가 두 줄로 꺾인다(6번 화면).
- Cloudflare 요금제(Free/Paid)는 확인하지 못했다.

## 화면

| 렌즈 첫 화면 | 동의 카드 | 식별 결과 | 두 번째 사진 |
|---|---|---|---|
| ![렌즈 첫 화면](latest/1-lens-home.jpg) | ![동의 카드](latest/2-consent-card.jpg) | ![식별 결과](latest/3-candidates.jpg) | ![두 번째 사진](latest/9-second-photo.jpg) |

| 자연캠프 탭 | 식물 도감 | 한 해 도감 | 홈페이지 임베드 |
|---|---|---|---|
| ![자연캠프 탭](latest/4-camp.jpg) | ![식물 도감](latest/5-guides.jpg) | ![한 해 도감](latest/6-yearbook.jpg) | ![홈페이지 임베드](latest/7-embed.jpg) |

뉴리프 링크와 공개 링크 복사 (PR #37)

<img src="latest/11-newleaf-links.jpg" alt="뉴리프 공식 홈페이지와 공개 링크 복사" width="240">

자연캠프 큰 화면

![자연캠프 큰 화면](latest/10-camp-big-screen.jpg)

잠든 서버를 기다리는 안내 (PR #57)

<img src="latest/12-waking.jpg" alt="식별 서버를 깨우는 중이에요 약 48초" width="240">

이야기 피드 (운영 DB 적용 전)

<img src="latest/8-stories.jpg" alt="이야기 피드" width="240">

## 다음에 배포하는 사람에게
- Pages는 wrangler에 되돌리기 명령이 없다. 이전 커밋을 따로 받아 같은 설정으로 `npm run deploy:pages`를 하거나 대시보드에서 되돌린다. Worker는 `npx wrangler rollback <ID> --name nature-lens`.
- `CLOUDFLARE_ACCOUNT_ID`를 `light-one` 계정으로 지정한다. 로그인에 계정이 둘이라 없으면 wrangler가 멈춘다.
- 빌드 전에 `NEXT_PUBLIC_IDENTIFY_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`를 넣는다. 맥미니에는 Git이 무시하는 `.env.deploy`에 있다. 렌즈 Worker만 `NEXT_PUBLIC_YEARBOOK_GROUPS=1`을 더한다.
- 배포 뒤 `swift scripts/deploy-shots.swift`로 화면을 다시 찍고 이 파일을 고친다. 맥에서만 되고, 실제 식별을 두 번 쓴다.
