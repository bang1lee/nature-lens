# 지금 배포된 것

배포할 때마다 이 파일과 `latest/` 스크린샷을 새로 바꾼다. 이전 배포는 Git 기록과 `PROGRESS.md`에 남는다.

- 배포: 2026-12-26, 맥미니, 커밋 `1a2f0a2`(PR #38까지)

| 어디 | 열어 볼 주소 | 올린 ID | 되돌릴 ID |
|---|---|---|---|
| 홈페이지 임베드(Pages) | https://nature-lens-mvp.pages.dev/lens/ · https://nature-lens-mvp.pages.dev/embed/ | `5d4c124f-ba58-4cf0-9219-f497cdfdc346` | `02cdbec0-4da8-4fe9-b91f-942ea800a0ed` |
| 렌즈 Worker(공유 도감) | https://nature-lens.light-one.workers.dev/lens/?tab=yearbook | `8b565fe1-cd8a-4962-b758-3b0f823e888f` | `0b7972c1-1c4e-4021-9c07-d3e1c3211d21` |
| 도감 Worker | https://nature-lens-yearbook.light-one.workers.dev/ | `193ca933-ec89-41f1-a70e-f9f2e5ffb4c5` | `277f7960-33b7-485c-ad8b-4e1093053759` |

## 확인한 것 (실서비스)
- 세 주소와 두 `/api/book/health` 응답 200. 운영자 내보내기는 비밀값 없이 부르면 404.
- 렌즈 첫 화면 맨 아래에 "뉴리프 공식 홈페이지"와 "공개 링크 복사"가 다시 보인다(11번 화면). 복사가 막힌 브라우저에서는 주소창에서 복사하라는 안내가 뜬다. 복사가 실제로 되는 것은 아직 사람이 눌러 보지 않았다.
- 모임 만들기 → 참여 → 사진 공유 → 철회는 앞 배포(`8f7a926`)에서 확인했고, 그 뒤 서버 코드는 바뀌지 않았다.
- `/lens/`에서 앱의 단풍나무 샘플로 시작 카드 한 번 → 실제 식별 후보 → 도감. 두 번째 사진은 버튼 하나. 자연캠프 큰 화면.

## 알려진 문제
- `/embed/stories/`는 "이야기를 불러오지 못했어요"가 나온다. 운영 Supabase에 `20261226000000_homepage_stories.sql`을 아직 적용하지 않았다. 먼저 필요한 `20261118000000_expert_species.sql`도 운영에 없다.
- GBIF·Kew 근거 표시는 아직 없다. 원본 `fad6c45`를 맥북에서 찾아 `recover/pages-fad6c45-20261226` 브랜치에 올려 두었다(파일 3개, 72줄). main에 옮기는 일은 백로그에 있다.
- 식별 서버는 쉬고 있으면 첫 응답에 약 30초가 걸린다. 이번 배포 직후 첫 식별 두 번이 앱의 제한 시간을 넘겨 "Fetch is aborted"라는 영어 오류로 끝났고, 서버가 깨어난 뒤에는 성공했다.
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

이야기 피드 (운영 DB 적용 전)

<img src="latest/8-stories.jpg" alt="이야기 피드" width="240">

## 다음에 배포하는 사람에게
- `CLOUDFLARE_ACCOUNT_ID`를 `light-one` 계정으로 지정한다. 로그인에 계정이 둘이라 없으면 wrangler가 멈춘다.
- 빌드 전에 `NEXT_PUBLIC_IDENTIFY_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`를 넣는다. 맥미니에는 Git이 무시하는 `.env.deploy`에 있다. 렌즈 Worker만 `NEXT_PUBLIC_YEARBOOK_GROUPS=1`을 더한다.
- 배포 뒤 `swift scripts/deploy-shots.swift`로 화면을 다시 찍고 이 파일을 고친다. 맥에서만 되고, 실제 식별을 두 번 쓴다.
