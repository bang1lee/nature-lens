# 진행 기록 (에이전트가 세션을 시작할 때 먼저 읽는다)

새 세션은 이 파일 → `FEATURES.json` → `node scripts/loop-intake.mjs next` 순으로 읽고, 한 번에 한 기능만 잡는다. 끝낼 때 아래에 한 줄 덧붙인다(날짜 KST, 무엇을, 어디까지 관측했는지).

- 2026-12-26 02:22 Claude: 밤샘 운영 시작. 기능 브랜치 정리 후 orch에 #14~#21 머지(CI 통과).
- 2026-12-26 03:12 Claude: PR #9로 orch를 main에 머지. main 푸시 CI와 GitHub Pages 배포 성공 관측.
- 2026-12-26 03:35 Claude: main 한 줄기(#23), 큰 화면(#22), 공유 도감 서버(#24), 리서치 레인, 하네스 재편(단일 지표, 실패 표본, verify 스킬, 삼중 위험 ADR) PR 진행. 홈페이지·Worker 배포는 사람 몫으로 남김.
- 2026-12-26 04:50 Claude: #22·#24~#29 main 머지(전부 CI 통과 후). 첫 사용 동의 한 번(#26), 캠프 참여자만(#27), 같은 나무 자동 선택(#29), 용량 문서·닷츠 주문서(#28). 다음: 홈페이지 피드 재료 결정 대기, 종 글 캐시·역할 검증, 화면 단순화 점검. 배포는 닷츠(docs/deploy/DOTS-ORDER.md).
- 2026-12-26 11:40 Claude: 아침 결정 반영. 닷츠 배포 진행, Pl@ntNet 비영리 신청(문안 준비, 제출은 Banglee), Cloudflare Free → Workers Paid+R2 추천(docs/server-choice.md), 홈페이지 피드는 검증 관찰+연구팀 글, 모임 기록은 운영자 전용 내보내기. 머지 끝난 옛 브랜치 24개 삭제는 이 환경에서 GitHub가 막아 목록만 남김.
- 2026-12-26 12:55 Claude: 낮 운영. #32(Pl@ntNet 보류 기록)·#33(운영자 전용 내보내기 API) main 머지, Pages 배포 성공. 맥미니 연결됨 → 어느 기계든 `docs/agents/HANDOFF-OPERATOR.md`로 이어받기. 백로그 상태 정리(끝난 7개 done).
- 2026-12-26 13:25 Claude(맥미니): #35(홈페이지 이야기 피드) main 머지, main CI·GitHub Pages 성공. `8f7a926`을 도감 Worker·렌즈 Worker·홈페이지 Pages에 배포하고 health, 모임 흐름, 실제 식별, 큰 화면 확인. 주소·되돌릴 ID·스크린샷·알려진 문제는 `docs/deploy/LATEST.md`. 옛 브랜치 27개 삭제됨. 화면은 Banglee가 확인하고 승인. 다음: 빠진 뉴리프 링크 복구 → 오프라인 e2e 가드(IDEA-7b74f6b9).
