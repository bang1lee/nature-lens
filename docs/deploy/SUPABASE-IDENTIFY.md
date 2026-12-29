# 식별 게이트웨이를 Supabase Edge Function으로 옮기기

이 문서는 코드만 준비한다. 함수 배포와 운영 프로젝트 변경은 소유자가 검토한 뒤에 한다.

## 지금 라이브가 쓰는 경로

2026-12-28에 확인한 값이다.

| 앱 | 식별 주소 | 호출 |
|---|---|---|
| https://nature-lens-mvp.pages.dev/lens/ · `/mobile/` | `https://nature-lens-identify.onrender.com` | `GET /health`, `GET /capabilities`, `POST /identify`, `GET /discovery-capabilities`, `POST /discovery/*` |
| 홈페이지 `https://newleaf-homepage-review.pages.dev/nature-lens/` | 같은 Render 주소 (`runtime-config.json`) | 같은 계약 |

Render `/capabilities`는 `groups: ["plant"]`, discovery는 `true`다. 허용 Origin은 `https://nature-lens-mvp.pages.dev`만 관측됐다. 홈페이지 Origin은 Render에서 403이었다.

렌즈 보관함·캠프(`/lens/*`)는 `NEXT_PUBLIC_LENS_API_URL`이 비어 있고 클라우드가 켜져 있으면 식별 주소를 쓰지 않는다. 로컬 iNaturalist 경로(`server/local-identification.mjs`)와 Render Node 서버는 그대로 둔다.

기존 Supabase 함수 `identify-plant`는 다른 계약이다. `bang1lee/naturelens`의 2026-06 HTML 아카이브가 `imageBase64`/`imageUrl`로 호출하며, 로그인·사용량 원장·사진 정규화가 없다. 이 함수는 덮어쓰지 않는다.

## 무엇을 Edge로 옮겼나

새 함수 이름: `identify-gateway`

- `GET /health`
- `GET /capabilities`
- `POST /identify`
- `GET /discovery-capabilities`
- `POST /discovery/submit|read|reveal`

요청·응답 JSON은 기존 게이트웨이와 같다. 인증은 Supabase `/auth/v1/user`, 하루 한도는 `reserve_identification`, discovery는 `discovery_action`이다.

## 사진 정규화

브라우저는 이미 `preparePhoto`로 긴 변 1600 JPEG를 만든다. Edge Function은 `sharp`를 쓸 수 없다(네이티브 libvips, 문서상 미지원). 서버는 계속 바이트를 검사한다.

- JPEG이고 방향이 1이며 긴 변이 1600 이하이면 APP/COM 메타데이터만 제거한다. CPU 2초 한도에 맞춘 빠른 길이다.
- 그 밖(회전 EXIF, 큰 JPEG, PNG)은 디코드·방향 적용·축소·흰 배경·JPEG 재인코딩한다.

클라이언트만 믿지 않는 이유는 조작된 요청이 원본 EXIF/GPS를 실어 보낼 수 있기 때문이다.

## Render에 남기는 것

- Render 서비스 `nature-lens-identify`와 `server/` 전체: 되돌릴 예비 경로
- `sharp` 기반 `server/photo.mjs`
- `/lens/*` 보관함·캠프·게스트 이름·종 안내 (`server/lens-routes.mjs`)
- 로컬 iNaturalist 모델 (`server/local-inference.py`, `identify:local`)

렌즈 API와 로컬 모델은 파일 저장·Python 런타임이 필요해서 Edge 256MB/CPU 제한에 맞지 않는다.

## 소유자가 넣을 비밀값

Supabase가 자동으로 넣는 값(`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)은 대시보드 기본값을 쓴다. 이름이 `SUPABASE_`로 시작하는 비밀은 새로 만들 수 없다.

직접 넣을 값:

```
PLANTNET_API_KEY
KINDWISE_INSECT_API_KEY          # 곤충을 켤 때만
IDENTIFY_ENABLED=true
DISCOVERY_ENABLED=true           # 라이브 discovery가 켜져 있음
IDENTIFY_POLICY_URL=https://nature-lens-mvp.pages.dev/identification-policy.html
IDENTIFY_ALLOWED_ORIGINS=https://nature-lens-mvp.pages.dev,https://newleaf-homepage-review.pages.dev
```

홈페이지에서 식별을 쓰려면 홈페이지 Origin을 허용 목록에 넣어야 한다. 지금 Render는 그 Origin을 거절한다.

## 배포 명령 (소유자, 검토 후)

저장소 루트에서, 로그인한 Supabase CLI로:

```sh
npx supabase login
npx supabase secrets set --project-ref ivmbwbmxebbseowgqcjc \
  PLANTNET_API_KEY=... \
  IDENTIFY_ENABLED=true \
  DISCOVERY_ENABLED=true \
  IDENTIFY_POLICY_URL=https://nature-lens-mvp.pages.dev/identification-policy.html \
  IDENTIFY_ALLOWED_ORIGINS=https://nature-lens-mvp.pages.dev,https://newleaf-homepage-review.pages.dev
npx supabase functions deploy identify-gateway --project-ref ivmbwbmxebbseowgqcjc --no-verify-jwt
```

확인:

```sh
curl -sS https://ivmbwbmxebbseowgqcjc.supabase.co/functions/v1/identify-gateway/health
curl -sS -H 'Origin: https://nature-lens-mvp.pages.dev' \
  -H 'apikey: <PUBLISHABLE_KEY>' \
  https://ivmbwbmxebbseowgqcjc.supabase.co/functions/v1/identify-gateway/capabilities
```

기존 `identify-plant`는 배포 대상이 아니다.

## 프런트 전환

주소만 바꾸면 된다. 앱은 Supabase 호스트일 때 공개 키를 `apikey` 헤더에 붙인다.

Nature Lens Pages / Worker 빌드:

```
NEXT_PUBLIC_IDENTIFY_URL=https://ivmbwbmxebbseowgqcjc.supabase.co/functions/v1/identify-gateway
```

홈페이지 저장소 `bang1lee/newleaf-homepage-review`의 `apps/nature-lens/public-config.json`과 빌드 환경도 같은 값으로 바꾼 뒤 다시 배포한다.

되돌리려면 `NEXT_PUBLIC_IDENTIFY_URL`을 `https://nature-lens-identify.onrender.com`으로 되돌리면 된다. Render 서비스는 끄지 않는다.
