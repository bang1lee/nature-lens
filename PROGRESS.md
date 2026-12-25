# 진행 기록 (에이전트가 세션을 시작할 때 먼저 읽는다)

새 세션은 이 파일 → `FEATURES.json` → `node scripts/loop-intake.mjs next` 순으로 읽고, 한 번에 한 기능만 잡는다. 끝낼 때 아래에 한 줄 덧붙인다(날짜 KST, 무엇을, 어디까지 관측했는지).

- 2026-12-26 02:22 Claude: 밤샘 운영 시작. 기능 브랜치 정리 후 orch에 #14~#21 머지(CI 통과).
- 2026-12-26 03:12 Claude: PR #9로 orch를 main에 머지. main 푸시 CI와 GitHub Pages 배포 성공 관측.
- 2026-12-26 03:35 Claude: main 한 줄기(#23), 큰 화면(#22), 공유 도감 서버(#24), 리서치 레인, 하네스 재편(단일 지표, 실패 표본, verify 스킬, 삼중 위험 ADR) PR 진행. 홈페이지·Worker 배포는 사람 몫으로 남김.
