# 하네스 원칙 (2026-12-26)

Banglee의 "하네스 인물 지도"를 네이처 렌즈 루프에 옮긴 것. 출처는 공개 글·발표의 요지이고, 여기 적힌 것은 이 저장소에서 지키는 규칙이다.

| 원칙 | 출처(요지) | 이 저장소에서 | 상태 |
|---|---|---|---|
| 프롬프트가 아니라 루프: 발견 → 위임 → 검증 → 기록 → 다음 행동 | Boris Cherny | [loop.md](loop.md)의 접수 → 분류 → 구현 → 검사 → 머지 → 교정 하강 | 적용 |
| 검증자는 작성자와 다르다 | Boris Cherny, Karpathy | 워커는 검사·명세·실행기를 소유할 수 없고, Claude가 검수·머지 | 적용 |
| 교정은 산문 규칙이 아니라 결정적 검사로 | Lauren Tan | 고친 실수는 `probation` 검사나 시험으로 내린다(교정 하강) | 적용 |
| 단일 지표, 고정 예산, keep/discard | Karpathy | 지표 = 루브릭 통과율. `scripts/loop-cycle.mjs verdict Cn`이 회차마다 유지/폐기 판정. 예산 = 회차당 티켓 1~3개, Gemini 한도 15% 아래면 정지 | 적용 |
| 하나의 수정 파일 | Karpathy | 티켓마다 소유 파일(`owns`)만 바꾼다 | 적용 |
| 지표보다 오류 분석: trace 표본, 실패 분류, targeted eval | Hamel Husain | `.harness2/loop/failures.jsonl`에 실패를 남기고 `loop-cycle.mjs failures`가 최근 10건·분류·가드 없는 반복 분류를 낸다. 반복 분류는 targeted eval 티켓으로 | 적용 |
| eval 토대, 피드백 자산화, 가드레일 층 분리 | Eugene Yan | 명세(`rubrics.json`)·결정적 검사(`checks.json`)·CI 층 분리, 원장에 판정 누적 | 적용 |
| 정렬 인터뷰, CONTEXT와 ADR, 수직 슬라이스, TDD | Matt Pocock | `docs/adr/`, PR 하나 = 화면부터 시험까지 한 조각, 시험 없는 src 변경은 R-TEST-WITH-SRC가 표시 | 적용(정렬 인터뷰는 대화에서) |
| 장기 하네스: initializer, progress 파일, feature list, 한 번에 한 기능 | Anthropic | 루트 `PROGRESS.md`, `FEATURES.json`, 티켓 하나씩 | 적용 |
| lethal trifecta: 사적 데이터·신뢰 불가 콘텐츠·외부 통신 중 하나를 끊는다 | Simon Willison | [ADR 0004](../adr/0004-lethal-trifecta-split.md), 명세 `trifecta-split@1` | 적용(probation) |
| 이용자는 고르지 않는다: 선택지·글 최소, 이미지·다이어그램·아이콘 | Banglee (2026-12-26) | 명세 `simple-by-default@1`(최상위 화면 기준), 검사 `R-NO-NEW-TOGGLE`(probation) | 적용 |
| 프로젝트별 verify 스킬 고정 | 약한 지점 | `.claude/skills/verify/SKILL.md` | 적용 |
| 유지보수 routines 정기화 | 약한 지점 | 07:17 리서치 하트비트. 주 1회 `--evolve`·실패 분류 점검은 루틴으로 제안(설정은 메인 채팅) | 일부 |

## 보류
- 2·3순위 추천 인물(Mitchell Hashimoto, Geoffrey Huntley 등)은 리서치 레인의 인물 팔로업 대상으로만 넣고, 원칙 표에는 근거가 쌓인 뒤 올린다.
- 정렬 인터뷰를 파일 양식으로 고정하는 일은 다음 큰 기능(홈페이지 연동) 시작 때 시험한다.
