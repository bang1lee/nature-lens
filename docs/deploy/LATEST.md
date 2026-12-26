# 지금 배포된 것

배포할 때마다 이 파일과 `latest/` 스크린샷을 새로 바꾼다. 이전 배포는 Git 기록과 `PROGRESS.md`에 남는다.

- 배포: 2026-12-26, 맥미니, 커밋 `8f7a926`(PR #35까지)

| 어디 | 열어 볼 주소 | 올린 ID | 되돌릴 ID |
|---|---|---|---|
| 홈페이지 임베드(Pages) | https://nature-lens-mvp.pages.dev/lens/ · https://nature-lens-mvp.pages.dev/embed/ | `02cdbec0-4da8-4fe9-b91f-942ea800a0ed` | `653e6119-b971-4349-890e-f6cc285e4aea` |
| 렌즈 Worker(공유 도감) | https://nature-lens.light-one.workers.dev/lens/?tab=yearbook | `0b7972c1-1c4e-4021-9c07-d3e1c3211d21` | `8d847d7a-fef2-4856-b774-758eaa8fcd74` |
| 도감 Worker | https://nature-lens-yearbook.light-one.workers.dev/ | `277f7960-33b7-485c-ad8b-4e1093053759` | `1ee7a2e3-b5e2-43b9-8b7e-53e081096ce0` |

## 확인한 것 (실서비스)
- 세 주소와 두 `/api/book/health` 응답 200. 운영자 내보내기는 비밀값 없이 부르면 404.
- 렌즈 Worker에서 모임 만들기 → 다른 세션으로 초대 참여 → 사진 공유 → 철회. API로 확인했고 시험 모임은 닫았다.
- `/lens/`에서 앱의 단풍나무 샘플로 시작 카드 한 번 → 실제 식별 후보 → 도감. 두 번째 사진은 버튼 하나. 자연캠프 큰 화면.

## 알려진 문제
- `/embed/stories/`는 "이야기를 불러오지 못했어요"가 나온다. 운영 Supabase에 `20261226000000_homepage_stories.sql`을 아직 적용하지 않았다.
- 이전 Pages 배포(`fad6c45`)는 저장소에 없는 커밋이었다. 거기 있던 뉴리프 링크·공개 링크 복사, GBIF·Kew 근거 표시가 이번 배포에서 빠졌다.
- 식별 서버는 쉬고 있으면 첫 응답에 약 30초가 걸린다(27.8초 관측).
- 휴대폰 폭에서 한 해 도감 윗줄 글자가 두 줄로 꺾인다(6번 화면).
- Cloudflare 요금제(Free/Paid)는 확인하지 못했다.

## 화면

| 렌즈 첫 화면 | 동의 카드 | 식별 결과 | 두 번째 사진 |
|---|---|---|---|
| ![렌즈 첫 화면](latest/1-lens-home.jpg) | ![동의 카드](latest/2-consent-card.jpg) | ![식별 결과](latest/3-candidates.jpg) | ![두 번째 사진](latest/9-second-photo.jpg) |

| 자연캠프 탭 | 식물 도감 | 한 해 도감 | 홈페이지 임베드 |
|---|---|---|---|
| ![자연캠프 탭](latest/4-camp.jpg) | ![식물 도감](latest/5-guides.jpg) | ![한 해 도감](latest/6-yearbook.jpg) | ![홈페이지 임베드](latest/7-embed.jpg) |

자연캠프 큰 화면

![자연캠프 큰 화면](latest/10-camp-big-screen.jpg)

이야기 피드 (운영 DB 적용 전)

<img src="latest/8-stories.jpg" alt="이야기 피드" width="240">

## 다음에 배포하는 사람에게
- `CLOUDFLARE_ACCOUNT_ID`를 `light-one` 계정으로 지정한다. 로그인에 계정이 둘이라 없으면 wrangler가 멈춘다.
- 빌드 전에 `NEXT_PUBLIC_IDENTIFY_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`를 넣는다. 맥미니에는 Git이 무시하는 `.env.deploy`에 있다. 렌즈 Worker만 `NEXT_PUBLIC_YEARBOOK_GROUPS=1`을 더한다.
- 배포 뒤 `swift scripts/deploy-shots.swift`로 화면을 다시 찍고 이 파일을 고친다. 맥에서만 되고, 실제 식별을 두 번 쓴다.
