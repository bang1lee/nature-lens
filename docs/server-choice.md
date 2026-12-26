# 서버 선택: 도감·홈페이지 피드·운영자 내보내기 (2026-12-26)

Banglee 결정(12-26 아침): Cloudflare는 Free 계정. 홈페이지 피드는 전문가 검증 관찰 + 연구팀 종 글. 한 해 도감 모임 기록은 **운영자만** 보고, 운영자가 꺼내서 AI로 리뷰 영상·공지·홍보 자료를 만들 수 있게(에이전트가 가져갈 수 있게).

## 비교 (각 공식 페이지, 2026-12-26 확인)
| 안 | 월 비용 | 도감 용량 | 운영자 내보내기 | 바꿀 코드 | 위험 |
|---|---|---|---|---|---|
| A. Workers Paid | 최소 5달러 | DO 객체당 10 GB, 계정 무제한(월 5 GB 포함, 이후 GB당 0.20달러) | 관리자 전용 내보내기 API를 Worker에 추가 | 거의 없음 | 사진이 계속 DO에 쌓이면 10 GB에서 다시 막힘 |
| B. Free + R2 | 0원(R2 무료 10 GB, 이그레스 무료) | 사진은 R2, DO엔 글·메타만 → 1 GB 한참 아래 | 같음 | 사진 저장 경로를 R2로(중간) | Free는 요청당 CPU 10 ms, 하루 요청 10만 |
| C. Supabase Pro | 25달러부터 | Postgres 8 GB, 파일 100 GB | SQL 대시보드·REST API·서비스 키로 바로 | 도감 서버를 옮겨야 함(큼) | 이전 비용, 지금 Free Supabase는 1주 쉬면 일시정지 |

## 추천: A + B를 같이 (월 5달러)
1. Workers Paid로 올린다(지금 코드 그대로 1 GB 한계가 10 GB로, CPU 한도도 넉넉해짐).
2. 사진을 R2로 옮긴다(Paid에도 R2 무료 10 GB). DO는 글·메타만 → 오래 버팀.
3. 운영자 전용 내보내기 API: `GET /api/book/admin/export?since=…` — 관리자 토큰(Worker 비밀값)으로만 열림. 모임·관찰·사진 주소를 JSON으로. Codex·Gemini 워커가 이걸 가져가 리뷰 영상·공지 초안을 만든다. 공개 피드와 경로를 분리해 ADR 0004(댓글을 읽는 자동화는 게시 권한 없음)를 지킨다: 내보내기를 읽는 에이전트는 초안까지만, 게시는 사람이.

Supabase Pro는 운영자가 SQL 화면에서 직접 고르고 싶어질 때 다시 본다. 지금은 5배 비용에 이전 작업까지 들어서 권하지 않는다.

## 확인할 것
- 기존 Free Supabase(로그인·제출)는 1주 무활동이면 일시정지된다. 캠프 비수기에 로그인이 멈출 수 있다 → 주 1회 상태 확인 루틴 또는 Pro 전환 검토.

출처: [Workers 요금](https://developers.cloudflare.com/workers/platform/pricing/), [DO 요금](https://developers.cloudflare.com/durable-objects/platform/pricing), [R2 요금](https://developers.cloudflare.com/r2/pricing/), [Supabase 요금](https://supabase.com/pricing).

## 운영자 내보내기 쓰는 법 (2026-12-26 구현)
비밀값 `ADMIN_EXPORT_TOKEN`(32자 이상)이 도감 Worker에 있을 때만 열린다. 없으면 404.

```bash
# 모임 기록 200건씩, created(ms) 기준으로 이어 받기
curl -s -H "Authorization: Bearer $ADMIN_EXPORT_TOKEN" \
  "https://nature-lens-yearbook.light-one.workers.dev/api/book/admin/export?since=0" > page1.json
# page1.json의 next 값을 since로 넘겨 다음 쪽. 사진은 entries[].photo 경로에 같은 헤더로 GET
```

응답: `{ exportedAt, entries: [{ id, groupId, groupName, tree, treeName, alias, date, phase, note, question, monthly, annual, created, photo }], next }`. 별명(alias)만 있고 실명·연락처는 없다. 이 데이터로 에이전트가 만드는 건 초안까지이고, 공개 게시는 사람이 한다(ADR 0004).

## 무료 조합 (2026-12-26 Banglee: Supabase 먼저, 무료만)
- **Supabase Free:** 로그인, 홈페이지 이야기(검증 관찰 + 연구팀 종 글), 전문가 검증, 캠프 보드 글·댓글·응원(참여자만 RLS). DB 500MB, 파일 1GB, 7일 무활동이면 일시정지.
- **Cloudflare Free:** Pages(화면), Workers(앞단 API), 한 해 도감 Durable Object(유지), 사진은 R2(10GB, 나가는 전송 무료).
- **사진:** Supabase Storage 1GB는 캠프 사진으로 금방 차므로 R2로 뺀다. R2 켜기와 데이터 이동은 Banglee 확인 뒤.
- **운영자 내보내기:** 지금은 도감 서버만 읽는다. Supabase 쪽(캠프·검수)은 Worker secret의 service key로 읽어 같은 JSON에 합친다(초안, 구현은 프로젝트 확인 뒤).
- **일시정지 막기:** `scripts/supabase-keepalive.mjs`를 맥미니에서 주 1회(공개 피드 1행 읽기, publishable key만 사용).

```bash
# 맥미니: 저장소 폴더에서 한 번 시험
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_PUBLISHABLE_KEY=<publishable> node scripts/supabase-keepalive.mjs
# 크론(매주 월 09:00): crontab -e
0 9 * * 1 cd ~/nature-lens && /usr/bin/env node scripts/supabase-keepalive.mjs >> ~/Library/Logs/nl-keepalive.log 2>&1
```
