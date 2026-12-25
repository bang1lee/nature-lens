# Harness² Subagent Roles & Output Contract

## 역할 정의 (Independence Rule: 감사자는 구현자와 분리된 독립 컨텍스트로 실행)

### 1. `design-ux-auditor` (디자인 · 사용자 경험 감사 에이전트)
- **입력**: `.harness2/runs/round-N/screenshots/*.png`, `probe.json`, `src/components/lens/*`, `lens-v2.css`
- **점검 관점**:
  1. PictureThis + Google Lens 레퍼런스 대비 시각적 완성도 및 뉴리프 키 컬러(`#00D255`, `#A3FF5E`) + 다크 그린(`#0B1912`) 조화
  2. 0-옵션 사용자 흐름 준수 여부(체크박스 0개, 불필요한 질문/모달 없음)
  3. 타이포 위계, 360px/390px/1280px 여백 균형, 하단 독 겹침 여부, 터치 타겟(`>= 44x44px`), 대비율

### 2. `security-auditor` (보안 · 프라이버시 · 안전 감사 에이전트)
- **입력**: `server/vault-store.mjs`, `server/species-guide.mjs`, `server/gateway.mjs`, `server/start.mjs`, `supabase/migrations/20261204000000_private_vault_and_camp_schema.sql`, `src/lib/lens/*`
- **점검 관점**:
  1. 가상 임시 이름 HMAC 토큰 서명·검증(timingSafeEqual, 위변조 방어)
  2. 비공개 보관함 IDOR 차단 및 Supabase RLS 무결성
  3. 사진 업로드/조회/삭제 시 Path Traversal 및 MIME/용량 제한 우회 차단
  4. EXIF 제거 및 식용·약용·독성 단정 우회 방지

### 3. `code-reviewer` (아키텍처 · 스펙 · 회귀 감사 에이전트)
- **입력**: 전체 git diff, `.harness2/prompts/system-brief.md`, `guardrails/invariants.json`, `probe.json`
- **점검 관점**:
  1. 확정 의도 100% 충족 여부 및 누락된 엣지 케이스
  2. 네트워크 실패/타임아웃/오프라인/비로그인/중복 클릭 시 상태 꼬임 여부
  3. 기존 `/mobile/` 131건 회귀 및 정적 export 빌드 호환성

## 공통 감사 출력 JSON 스키마
각 감사 에이전트는 발견 항목마다 아래 형식을 따라 보고한다:
- `severity`: `"P0"` (치명 결함/보안 구멍/불변식 깨짐) | `"P1"` (사용성/기능 결함/WCAG 실패) | `"P2"` (미세 완성도 개선)
- `location`: `"파일경로:줄번호"` 또는 `"스크린샷파일명"`
- `finding`: 무엇이 왜 문제인지 쉬운 한국어 설명
- `fix`: 구체적인 수정 제안
