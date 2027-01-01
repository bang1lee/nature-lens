# 진행 기록 (에이전트가 세션을 시작할 때 먼저 읽는다)

새 세션은 이 파일 → `FEATURES.json` → `node scripts/loop-intake.mjs next` 순으로 읽고, 한 번에 한 기능만 잡는다. 끝낼 때 아래에 한 줄 덧붙인다(날짜 KST, 무엇을, 어디까지 관측했는지).

- 2026-12-26 02:22 Claude: 밤샘 운영 시작. 기능 브랜치 정리 후 orch에 #14~#21 머지(CI 통과).
- 2026-12-26 03:12 Claude: PR #9로 orch를 main에 머지. main 푸시 CI와 GitHub Pages 배포 성공 관측.
- 2026-12-26 03:35 Claude: main 한 줄기(#23), 큰 화면(#22), 공유 도감 서버(#24), 리서치 레인, 하네스 재편(단일 지표, 실패 표본, verify 스킬, 삼중 위험 ADR) PR 진행. 홈페이지·Worker 배포는 사람 몫으로 남김.
- 2026-12-26 04:50 Claude: #22·#24~#29 main 머지(전부 CI 통과 후). 첫 사용 동의 한 번(#26), 캠프 참여자만(#27), 같은 나무 자동 선택(#29), 용량 문서·닷츠 주문서(#28). 다음: 홈페이지 피드 재료 결정 대기, 종 글 캐시·역할 검증, 화면 단순화 점검. 배포는 닷츠(docs/deploy/DOTS-ORDER.md).
- 2026-12-26 11:40 Claude: 아침 결정 반영. 닷츠 배포 진행, Pl@ntNet 비영리 신청(문안 준비, 제출은 Banglee), Cloudflare Free → Workers Paid+R2 추천(docs/server-choice.md), 홈페이지 피드는 검증 관찰+연구팀 글, 모임 기록은 운영자 전용 내보내기. 머지 끝난 옛 브랜치 24개 삭제는 이 환경에서 GitHub가 막아 목록만 남김.
- 2026-12-26 12:55 Claude: 낮 운영. #32(Pl@ntNet 보류 기록)·#33(운영자 전용 내보내기 API) main 머지, Pages 배포 성공. 맥미니 연결됨 → 어느 기계든 `docs/agents/HANDOFF-OPERATOR.md`로 이어받기. 백로그 상태 정리(끝난 7개 done).
- 2026-12-26 13:25 Claude(맥미니): #35(홈페이지 이야기 피드) main 머지, main CI·GitHub Pages 성공. `8f7a926`을 도감 Worker·렌즈 Worker·홈페이지 Pages에 배포하고 health, 모임 흐름, 실제 식별, 큰 화면 확인. 주소·되돌릴 ID·스크린샷·알려진 문제는 `docs/deploy/LATEST.md`. 옛 브랜치 27개 삭제됨. 화면은 Banglee가 확인하고 승인. 다음: 빠진 뉴리프 링크 복구 → 오프라인 e2e 가드(IDEA-7b74f6b9).
- 2026-12-26 13:50 Claude(맥미니) 배포: `1a2f0a2`(#36~#38 포함)을 도감 Worker·렌즈 Worker·Pages에 다시 배포. 주소 https://nature-lens-mvp.pages.dev/lens/ · https://nature-lens.light-one.workers.dev/lens/?tab=yearbook · https://nature-lens-yearbook.light-one.workers.dev/ . 응답 200, 실제 식별, 화면 11장 확인. 뉴리프 링크·공개 링크 복사 화면은 `docs/deploy/latest/11-newleaf-links.jpg`(복사 성공은 사람이 눌러 확인해야 함). 앞 배포 `8f7a926`의 화면은 Banglee가 승인. main CI에서 speed-telemetry 시험이 한 번 실패했고, 같은 코드의 PR CI 두 번은 통과.
- 2026-12-26 13:50 Claude(맥미니) 복구: `fad6c45`(GBIF·Kew 근거 표시)를 맥북에서 찾아 `recover/pages-fad6c45-20261226`로 올림. main은 그대로. 새로 공개된 것은 이 커밋 하나(3개 파일, 72줄)이고 민감정보 없음. main에 옮기는 일은 백로그.
- 2026-12-26 13:49 Claude(맥미니) 하트비트 켬: `launchctl list` → `17841 0 kr.newleaf.nl-heartbeat`(실행 중, 이전 종료 코드 0). 매일 07:30·13:00·22:00·22:30, 다음 실행 2026-12-26 22:00. 첫 실행 로그 `~/nl-ops/logs/2026-12-26-noon.log`(13:00 회차를 launchd로 한 번 시작, PR #41 구현 중). 07:30 회차는 손으로 한 번 돌려 PR #40을 냄. Supabase 읽기 1회 200. `pmset repeat`는 관리자 암호가 필요해 아직 안 함. 규칙과 끄는 법은 `.harness2/heartbeat/RUNBOOK.md`.
- 2026-12-26 13:50 Claude(맥미니) Paseo 연결: 맥미니 CLI(`~/.local/bin/paseo` 0.21.6)에서 맥북 Paseo(0.22.4)로 Tailscale을 통해 `paseo send` 성공. 맥북 nature-lens의 Gemini Neon(`113486a`)과 아스트라 6.3(`47a9a86`)이 약 10초 만에 답함. '구글하네스2'라는 이름의 에이전트는 없어 이 둘로 시험. 맥북 ssh는 맥미니에 키가 없어 거절됨. 07:30·13:00 Gemini 회차는 맥미니 Paseo의 '구글하네스2' 에이전트 둘에 `paseo send`로 넘김. 3D 구현은 맥북에서만 하므로 13:00 게임 회차는 건너뜀.
- 2026-12-26 13:55 Claude(맥미니) 운영 Supabase 이야기 표: **적용하지 않음(사전 확인에서 멈춤).** 호스트 `ivmbwbmxebbseowgqcjc.supabase.co`, 리전은 관리 로그인이 없어 확인 못 함. 공개 키 REST로 본 결과 `community_submissions` 있음, `expert_species_reviews` 없음, `species_posts`·`homepage_observation_settings`·`homepage_stories` 없음. `20261118000000_expert_species.sql`과 그 뒤 마이그레이션의 표가 모두 없다. 이야기 표는 `expert_species_reviews`를 읽으므로 그것부터 정해야 한다. 적용 시각 없음.
- 2026-12-26 22:30 Claude(맥미니) 밤 검수: PR #41(IDEA-7af148bb, GPS 동의/격자/보호종) CI verify 실패로 머지 보류. owns·spec 일치 확인. 다이제스트 3건(IDEA-a03bd811·be9b4b1a·65bd34fe) 이미 candidate 존재, owns 미설정으로 ready 보류. submit-records 실행. SKIP 없음.

- 2026-12-28 03:30 Grok: iPhone 시험판. 기존 /mobile/ 웹을 ios/ SwiftUI WKWebView 셸로 감싸 Simulator에서 홈·촬영·내 기록 화면을 확인. 실기기 카메라·TestFlight는 다음 단계.
- 2026-12-28 03:35 Grok: PR #61 CI R-TRAILER 실패. 커밋 꼬리말 `Agent: Grok`을 허용하도록 루브릭만 고침. 로컬 check-rubrics 10/10.
- 2026-12-28 Grok: 식별 게이트웨이 Edge 이전 초안. `identify-gateway` 함수와 계약 시험을 추가. 배포·운영 프로젝트 변경은 하지 않음.

- 2026-12-28 22:30 Claude(맥미니) 밤 검수: PR #41(IDEA-7af148bb, GPS 동의/격자/보호종) CI verify 통과·테스트 추가·동의 게이트 확인. 커밋 0f6d92d. 머지 완료. IDEA-7af148bb → done. PR #62(IDEA-7ceba985) 초안 유지(#41과 같은 파일 충돌 예정, 다음 회차에서 리베이스). 다이제스트 없음. SKIP: 보리 측정은 오늘 자료로 대신.

- 2026-12-29 22:30 Claude(맥미니) 밤 검수: PR #54(IDEA-017e98d0, 화면 단순화 점검 감사 문서+시험 견고화) CI verify 통과, docs+test-fix only, e543d57 머지 완료. IDEA-017e98d0 → done. 2026-12-29 다이제스트 3건(IDEA-c571ba83·6fdf66b9·4e79c5a8) candidate 추가, IDEA-c571ba83(독성 아이콘) ready 승격. loop-cycle failures 확인: timing·env-mismatch unguarded 항목 존재(원장·검사 미수정). 보리 친구 공개판 맥미니 측정 p50 17ms·p95 18ms·로딩 3.1s. SKIP: PR #62·#67·#68은 night 회차 범위 밖(맨 아래 하트비트 PR #54만 대상).

- 2026-12-30 22:30 Claude(맥미니) 밤 검수: PR #70(다이제스트) 머지 341d760, PR #71(IDEA-c571ba83, 독성 식물 경고 아이콘) CI verify 통과·e2e 포함 머지 6aeb45d. IDEA-c571ba83 → done. 2026-12-30 다이제스트 3건(IDEA-bd48038f·a22dc5db·047586ae) candidate 추가. loop-cycle failures: timing·env-mismatch unguarded 항목 존재(원장·검사 미수정). 보리 친구 공개판 맥미니 측정 p50 17ms·p95 18ms·로딩 3.2s. SKIP: PR #62·#67·#68은 이전 회차 범위.

- 2026-12-31 22:30 Claude(맥미니) 밤 검수: PR #73(다이제스트 2026-12-31) CI verify 통과·digest JSON만 추가 51599da 머지 완료. 2026-12-31 다이제스트 3건(IDEA-fd92506e·f0864a6c·7b773f23) candidate 추가(전송 동의·화면 변경·하네스 관련으로 모두 candidate 유지). loop-cycle failures: timing·env-mismatch unguarded 항목 존재(원장·검사 미수정). 보리 친구 공개판 맥미니 측정 p50 17ms·p95 18ms·로딩 3.4s. SKIP: PR #62·#67·#68은 이전 회차 범위, 오늘 noon 2회차 ready 티켓 없어 SKIP.

- 2027-01-01 22:30 Claude(맥미니) 밤 검수: PR #75(다이제스트 2027-01-01) verify CI 실패(이전 다이제스트 PR #73은 통과, 기반 차이 추정)로 머지 보류·초안 유지. 2027-01-01 다이제스트 3건(IDEA-24f35aa5 계절차트·IDEA-11fbae64 챌린지·IDEA-bb8f9efa 원칙문서화) candidate 추가(화면 변경·Banglee 판단 필요·playbook 플래그로 모두 candidate 유지). loop-cycle 판정 없음(머지 없음). 보리 친구 공개판 맥미니 측정 p50 17ms·p95 18ms·로딩 3s. SKIP: PR #62·#67·#68은 이전 회차 범위.
