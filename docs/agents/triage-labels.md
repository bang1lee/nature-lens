# Triage Labels

Matt Pocock의 5가지 표준 트리아지 상태 라벨과 네이처렌즈의 **AFK 자동 실행 / HITL 승인 게이트** 경계 정의.

| Label in mattpocock/skills | Label in our tracker | Meaning & NatureLens Boundary |
| --- | --- | --- |
| `needs-triage` | `needs-triage` | 관리자가 분류·재현·우선순위를 평가해야 하는 이슈 |
| `needs-info` | `needs-info` | 제보자의 재현 정보·조건 응답 대기 |
| `ready-for-agent` | `ready-for-agent` | 스펙·Seam·수락 기준이 확정되어 에이전트가 **AFK(로컬 모의/단위/E2E/빌드)** 로 바로 구현 가능한 티켓 |
| `ready-for-human` | `ready-for-human` | **사람 승인·외부 접근·수동 검증이 필수인 게이트** (실사진 Pl@ntNet/Kindwise 전송, Supabase/Render 키 설정, Android·iOS 실기기 테스트, `git push`/PR 머지/Cloudflare Pages 운영 배포, 기존 디자인·모델 변경) |
| `wontfix` | `wontfix` | 처리하지 않거나 이미 구현되어 닫힌 이슈 |

## Usage rules

- 모든 트리아지된 이슈는 분류 라벨(`bug` 또는 `enhancement`) 1개와 상태 라벨 1개를 함께 가진다.
- `ready-for-agent` 티켓이라도 구현 중 외부 실호출·비밀 키·운영 배포가 필요해지면 즉시 중단하고 `ready-for-human`으로 전환해 에스컬레이션한다.
