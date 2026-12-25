# Nature Lens × 패들렛 캠프 하트비트 자율 개발·리서치 런북

매 하트비트 틱마다 아래 6단계 절차를 순서대로 1회 수행합니다.

## 1단계: 현재 상태와 맥락 읽기
1. `.harness2/heartbeat/STATE.json`, `.harness2/heartbeat/ROADMAP.md`, `.harness2/heartbeat/OBSIDIAN_CONTEXT.md`를 읽습니다.
2. `git status -sb`와 `git branch --show-current`를 확인해 현재 작업트리(`/Users/light_one/.local/share/openrig-poc/nature-lens/.research/mvp-integration`)가 `feat/orchestration-mvp-20261201`에 있는지 확인합니다.
   - 만약 `status === "completed"`이면 `mcp_paseo_delete_heartbeat`로 자신을 종료하고 보고 후 멈춥니다.
   - 만약 `status === "blocked"`이면 원인을 재확인하고 차단 해소 가능 여부를 보고한 뒤 중단합니다.

## 2단계: 타깃 마일스톤 선정 및 리서치 수행
1. `ROADMAP.md`에서 `STATE.json`의 `nextMilestone`에 해당하는 마일스톤 **1개**를 선정합니다.
2. 옵시디언 위키(`/Users/light_one/Documents/#Wiki/뉴리프`)의 관련 원문과 현재 코드베이스, 필요 시 웹/공식 문서(`search_web` 등)를 조사합니다.
3. `.harness2/heartbeat/RESEARCH_LOG.md` 끝에 날짜/시간, 마일스톤, 조사 근거(파일 경로·URL), **실제 제품/코드에 반영할 구체적 결정 2~4가지**를 추가합니다.

## 3단계: TDD 구현 (Harness² 불변식 준수)
1. **절대 불변식**:
   - 촬영/식별/캠프 플로우에 동의/옵션 `<input type="checkbox">` **0개** 유지 (`button[aria-pressed]`만 사용).
   - 식용·약용·효능·독성 단정 문구 원천 차단(`containsForbiddenClaim`).
   - 아동 개인정보 보호: 전화번호·이메일·주민번호 형태 차단(`containsPersonalContact`), EXIF/GPS 메타데이터 제거.
   - `src/lib/lens/camp-contract.ts` 등 `server/*.mjs`와 공유하는 `.ts` 계약 파일은 `zod`만 import하는 자기완결 모듈 유지.
   - `src/**`에서 `server/` 절대 import 금지.
   - WCAG 2 AA 명도 대비(4.5:1 이상), `#00D255` 버튼/배지 위 글자는 `#061A0E`, 360px/390px/1280px 가로 넘침 0px.
2. 먼저 테스트(`tests/camp-board.test.ts` 또는 해당 테스트)를 추가/보완한 뒤 구현합니다.

## 4단계: 필수 전체 검증 게이트
아래 명령을 순서대로 실행하고 모두 통과시킵니다:
```bash
cd /Users/light_one/.local/share/openrig-poc/nature-lens/.research/mvp-integration
npx vitest run
npm run test:boundary
npm run typecheck && npm run typecheck:worker
npx playwright test -c tests/lens-v2.playwright.config.ts
NEXT_PUBLIC_BASE_PATH=/nature-lens npm run build && npm run test:production
git checkout -- next-env.d.ts tsconfig.json
```
- 작업 중 생긴 임시 스크린샷/미추적 테스트 아티팩트(예: `docs/overnight-*`)가 있으면 삭제해 워킹트리를 깨끗이 유지합니다.
- **2회 연속 같은 원인으로 실패하면** 억지로 우회하지 말고 `STATE.json`에 `status: "blocked"`와 실패 원인을 기록하고 사용자에게 보고합니다.

## 5단계: 상태 갱신, 커밋 및 GitHub Pages 배포
1. `.harness2/heartbeat/STATE.json`의 `completedMilestones`, `nextMilestone`, `lastCommit`, `lastUpdatedAt`, `lastVerificationSummary`를 갱신합니다.
2. `.harness2/heartbeat/PROGRESS_LOG.md` 끝에 이번 틱에서 한 리서치·구현·테스트·배포 결과를 한국어로 기록합니다.
3. **오직 `feat/orchestration-mvp-20261201` 브랜치에만** 커밋하고 푸시합니다 (`main` 브랜치 금지, 유료 API 실호출/비밀키 커밋 금지):
   ```bash
   git add <변경 파일들>
   git commit -m "feat(camp): <마일스톤 요약>"
   git push origin feat/orchestration-mvp-20261201
   ```
4. M8까지 모두 완료되고 3종 독립 감사(`design-ux-auditor`, `security-auditor`, `code-reviewer`) 모두 `APPROVE` (`P0=0, P1=0`)를 받으면 `STATE.json` `status`를 `"completed"`로 저장하고 `mcp_paseo_delete_heartbeat`로 하트비트를 종료합니다.

## 6단계: 사용자 보고 (한국어 필수 규약)
- 목적과 배경, 완료·확인한 수치/파일/검증 결과, 현재 상태와 다음 틱 계획을 **쉬운 한국어**(전문용어마다 괄호로 뜻 설명)로 보고합니다.
