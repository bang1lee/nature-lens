# 하네스 자기개선 기록

루프가 찾은 하네스 자체의 결함과 고친 내용을 적는다. 검사 상태 변경은 `--evolve` 제안과 검수 승인으로만 한다.

| 회차 | 찾은 것 | 근거 | 고친 것 |
|---|---|---|---|
| C1 (12-26 02:36 KST) | 다른 티켓의 시험 파일이 아직 없는 브랜치가 그 시험 때문에 막혔다(동의 PR이 약한 후보 시험에 막힘) | 원장 C1 NL-CONSENT-ARG 첫 실행 | 새 실패만 막는다: 같은 검사를 `--base`에서 다시 돌려 거기서도 실패하면 `preexisting`. 티켓의 `--target` 명세는 항상 막는다 |
| C1 | 실행기 자기 시험이 타입 검사에 걸렸다(R-TYPECHECK, 확인된 적발 1건) | 원장 C1 NL-AGENTS-RUBRIC | JSDoc으로 선택 인자 표시. 검사가 제 역할을 한 사례로 기록 |
| C2 (12-26 02:45 KST) | 단일 브랜치 얕은 복제에서 `git fetch`가 기준 브랜치를 갱신하지 않아, 오래된 기준으로 판정했다. 오래된 기준에서는 회귀가 `preexisting`으로 숨을 수 있다 | Y1·Y2 첫 판정이 머지 전 기준(f0a3d2b)을 썼다 | 판정에 `baseSha`와 `behindBase`를 기록하고, 뒤처지면 경고. `--strict-base`면 막는다. 운영 규칙: 판정 전에 기준을 머지한다 |
| C2 | 승격 규칙이 같은 적발을 매 실행마다 새 증거로 셌다(6회 = 사실 2건) | `--evolve` 첫 제안 "6 confirmed" | 서로 다른 적발(상세 내용 기준)만 센다 |
| C2 | R-TRAILER를 active로 올리면, 고쳐 쓸 수 없는 과거 Codex 커밋 때문에 영구히 막힌다 | Y1·Y2에 꼬리말 없는 12-25 커밋 | 규칙 시작 시각(12-26 00:00 KST) 이후 커밋만 본다 |
| C2 | 승격 적용: R-TRAILER, R-NO-FEATURE-DEPLOY → active | `--evolve`: 실행 6회, 서로 다른 확인 적발 2건, 기각 0 | `--evolve --write`. 기능 브랜치 배포는 기존 문제라 `preexisting`으로 보고만 되고, 새로 추가하는 PR은 막힌다 |
| C4 (12-26 02:49 KST) | 하네스 결함 없음. Y4 8/9(기능 브랜치 배포만 기존 문제), `--evolve` 제안 없음 | 원장 C4 | 하네스 개선은 수렴. 다음 개선은 CI에 실행기 연결 |
| C5 (12-26 03:15 KST) | 사용자가 main 한 줄기 운영을 정했다. 실행기가 로컬에서만 돌아 PR이 루브릭 없이 들어올 수 있었다 | 사용자 지시(12-26 03:04, 03:07) | CI의 PR 검사에 실행기 연결(`--fast --strict-base`, 기준 브랜치 대비 새 실패만 막음). 공개 Pages 배포는 main만. 아이디어 접수함(`.harness2/loop/`) 추가 |

## C6 (2026-12-26 03:30 KST) — WebKit 첫 촬영 시트 대기 시간
- 결함: lens-mobile WebKit 시험이 `앨범에서 사진 고르기` 입력을 30초 안에 못 찾아 두 번(orch 푸시, #23) 붉게 끝났다. 재실행하면 통과. 원인은 CI의 next dev가 촬영 시트를 처음 열 때 컴파일하는 시간으로 보인다(관측 아님, 추정).
- 변경: 이 설정만 시험 한도 60초, CI에서 1회 재시도. 재시도로 통과한 시험은 로그에 flaky로 남는다. 두 번 실패하면 그대로 실패.
- 되돌릴 조건: 정적 빌드로 시험하도록 바꾸면 재시도를 뺀다.

## C7 (2026-12-26 03:40 KST) — 하네스 재편: 인물 지도 반영
- 출처: Banglee의 하네스 인물 지도(Boris Cherny, Lauren Tan, Karpathy, Pocock, Hamel Husain, Eugene Yan, Simon Willison, Anthropic 장기 하네스)와 본인이 짚은 약한 지점 3개.
- 추가: 단일 지표·회차 유지/폐기(`scripts/loop-cycle.mjs verdict`), 실패 표본·분류·targeted eval 후보(`failures`), `PROGRESS.md`·`FEATURES.json`, ADR 0003·0004, 저장소 고정 verify 스킬, 원칙 문서, 명세 `trifecta-split@1`과 검사 `R-PUBLIC-FEED-CONSENT`(probation).
- 첫 실패 분석 결과: env-mismatch 2건이 가드 없이 반복 → targeted eval 티켓 접수. timing 1건(WebKit 대기)은 재시도로 덮었을 뿐 원인 미관측.
- 첫 판정: C1 폐기(내 시험의 타입 오류로 R-TYPECHECK가 막음), C2 유지(77.8%→77.8%), C3 유지(→88.9%), C4 유지(88.9%).

## C8 (2026-12-26 03:55 KST) — 화면 단순화를 최상위 화면 기준으로
- 출처: Banglee 결정(동의는 처음 한 번, 공개 여부 버튼 없음, 캠프 보드는 참여자·관리자만, 선택지와 글은 최소로).
- 추가: 명세 `simple-by-default@1`을 명세 목록 맨 앞에, 검사 `R-NO-NEW-TOGGLE`(probation, 렌즈·도감 화면에 새 토글·체크박스·선택 상자가 생기면 표시).
- 가드레일 INV-01·INV-11을 첫 사용 동의 한 번에 맞게 고침(PR #26).
