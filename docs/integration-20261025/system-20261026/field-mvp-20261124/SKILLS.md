# UI 담당 에이전트와 공유 GitHub 스킬

에이전트 이름은 `naturelens-mvp-ui`다. 앱 Git의 역할 파일은 [naturelens-mvp-ui.toml](../../../../.codex/agents/naturelens-mvp-ui.toml)에 있다. 기본 모델은 프로젝트가 지정한 `gpt-6.1-terra`, 추론 강도는 `max`다.

## 선정한 출처

사용자가 직접 GitHub 주소를 공유한 로컬 대화에서 Addy Osmani의 agent-skills, Matt Pocock의 skills, Leonxlnx의 taste-skill을 확인했다. Addy 저장소는 사용자 ai-system 체크아웃의 `codex-skills/sources.lock.json`에도 커밋이 지정되어 있다. 이번 작업에서는 기존 모바일 앱의 상호작용과 검증을 다루는 다음 두 스킬을 주로 적용했다. [Addy agent-skills](https://github.com/addyosmani/agent-skills) · [Matt Pocock skills](https://github.com/mattpocock/skills) · [taste-skill](https://github.com/leonxlnx/taste-skill)

| 스킬 | 이번 작업에 적용한 내용 | 고정 GitHub 원본 |
|---|---|---|
| frontend-ui-engineering | 작은 화면에서 실제 선택 버튼까지 닿는 거리, 키보드 초점, 미지원·빈 상태, 기존 컴포넌트 재사용 | [301b02b · UI](https://github.com/addyosmani/agent-skills/blob/301b02b12bff98e4688e6984af6556802322bbde/skills/frontend-ui-engineering/SKILL.md) |
| browser-testing-with-devtools | 브라우저에서 버튼을 누르고 기록 저장·복귀까지 확인. 콘솔, 네트워크, 화면 너비와 접근성 측정 | [301b02b · 브라우저 검증](https://github.com/addyosmani/agent-skills/blob/301b02b12bff98e4688e6984af6556802322bbde/skills/browser-testing-with-devtools/SKILL.md) |
| replica-build | 기존 PictureThis 기능표의 행을 정상 진입점과 통과 조건에 대응. 네이처렌즈가 이미 쓰던 설치본을 함께 활용 | [77c9436 · 레퍼런스 기능 구현](https://github.com/Jakeschincariol/replica-skill/blob/77c9436fb3d18c3d58169efb8caf4fe906b0dc51/replica-build/SKILL.md) |

2026-11-24에 세 파일의 로컬 바이트를 해당 커밋의 GitHub 원문과 각각 대조했다. SHA-256 앞 16자리는 표 순서대로 `93a0ebffbb607534`, `e28dd45416e6df93`, `e50e00ec3ea1cb23`이다. Addy 원문은 `~/.local/share/codex-skill-sources/addyosmani--agent-skills/301b02b12bff98e4688e6984af6556802322bbde/skills/`, replica-build는 `~/.codex/plugins/cache/replica-skill/replica-skill/1.0.0/replica-build/`에서 읽을 수 있다.

## 공유 저장소에서 더 찾은 앱 개발 스킬

| 작업 | 스킬 | 용도 |
|---|---|---|
| 기능 구현과 검토 | Matt Pocock의 `implement`, `tdd`, `code-review` | 합의한 동작을 작은 단위로 구현하고 회귀 검사와 명세 대조를 한다. [원본](https://github.com/mattpocock/skills#engineering) |
| 모바일 화면 시안 | Leonxlnx의 `imagegen-frontend-mobile` | iOS·Android의 여러 화면을 같은 스타일로 시각화한다. 사용자가 공유한 taste-skill README에서 현재 관리 저장소로 이동하는 링크를 확인했다. [이전 안내](https://github.com/Leonxlnx/taste-skill#moved-skills) · [현재 원본](https://github.com/Leonxlnx/imagegen-skills#skills) |

이번 빌드에 사용한 스킬은 위의 고정 원본 표에 표시했다. 추가 후보는 다음 기능의 구현이나 시안을 맡길 때 선택할 수 있다.

## 재호출과 검증

앱 Git에서 새 Codex 세션을 열고 다음처럼 요청한다.

> naturelens-mvp-ui 에이전트에 M2 후보 비교 작업을 맡겨. 320px 화면에서 첫 두 후보 버튼의 위치를 재고 2순위를 저장한 뒤 기록을 다시 열어 확인해.

에이전트는 진행표에서 한 항목을 고르고 작업 파일, 실제 진입점, 테스트와 남은 운영 의존성을 보고한다. 이번 대화는 역할 생성 전에 시작되어 첫 구현은 동일 TOML 지침을 읽은 worker가 수행했다. 별도의 새 Codex 세션에서는 정확한 `agent_type=naturelens-mvp-ui`로 읽기 전용 점검을 호출했다. 로컬 Codex 실행 장부에서 자식의 역할 이름, 모델과 추론 강도를 확인했고 자식이 `src/app/mobile/page.tsx`와 `MobileApp` 진입을 확인했다.
