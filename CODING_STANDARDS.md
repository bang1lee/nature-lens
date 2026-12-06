# Coding Standards (NatureLens)

`code-review` 스킬의 **Standards 축**이 diff를 검토할 때 적용하는 프로젝트 문서화 표준이다.
이미 툴링(`npm run test:boundary`, `tsc --noEmit`, `tsc --noEmit -p worker/tsconfig.json`)이 기계적으로 강제하는 구문·타입 오류는 리뷰에서 중복 지적하지 않고, 아래 아키텍처·도메인·안전성·접근성 규율을 검증한다.

## 1. 아키텍처 경계 및 모듈 설계

- **프론트엔드 → 서버 격리**: `src/` 아래 파일은 `server/`의 어떤 모듈도 직·간접적으로 import하지 않는다(`npm run test:boundary` 불변식). 공유 계약은 `src/lib/ai/contract.ts`나 `src/lib/transfer-contract.ts` 같은 순수 스키마 파일에 둔다.
- **딥 모듈 & 명확한 Seam**: `codebase-design` 원칙에 따라 구현 세부(내부 타이머, DB 트랜잭션, 페인트 측정)를 UI 컴포넌트에 흩뿌리지 않고, 테스트 가능한 좁은 인터페이스를 가진 모듈(`src/lib/...`) 뒤에 감춘다.

## 2. 동의 · 프라이버시 · 보안

- **동의 전 무전송**: 사용자가 명시적 전송 동의 및 인물 비포함 체크를 완료해 식별 버튼을 누르기 전에는 외부 식별 API나 게스트 가입 요청을 보내지 않는다.
- **계측/로그 PII 금지**: 속도 계측(`Attempt Telemetry`), 콘솔 로그, 테스트 아티팩트에 사진 base64 데이터, 정밀 GPS 좌표, 인증 토큰(JWT), 파일명, 사용자 메모를 절대 포함하지 않는다.
- **실서비스 호출/비밀 키 하드코딩 금지**: 코드·테스트·문서에 API 키나 실서버 시크릿을 남기지 않는다. 모든 자동 테스트는 합성/테스트 자료와 모의 응답만 사용한다.

## 3. 도메인 정합성 & 하위 호환

- **종(Species) 정확 매칭 불변식**: `SpeciesProfile`, `SpeciesStory`, `SpeciesInsight` 조회는 반드시 정규화된 **정확 종명**과 허용된 rank(`rank === 'species'`, 단 게이트웨이 응답 호환용 `'unknown'` 처리는 기존 `DecisionResult` 규칙을 따름)에만 매칭한다. 속(`genus`)이나 근연종 자료를 대신 보여주지 않는다.
- **출처·적용 범위 명시**: 모든 종 특징·분류·주의 정보에는 확인 가능한 `https://` 출처 URL과 적용 범위(`scope`)를 연결하며, 식용·약용·효능 문구를 허용하지 않는다(`containsForbiddenClaim` 준수).
- **스키마 하위 호환성**: `src/lib/domain.ts`의 `.strict()` Zod 스키마(`observationSchema`, `backupSchema` 등)에 새 필드를 추가할 때는 반드시 `.optional()`로 선언하여 기존 IndexedDB 레코드 및 기존 백업 JSON 복원(`parseBackup`)이 실패하지 않게 한다.
- **개체 비혼합 규칙**: 같은 종을 다시 만나더라도 사용자가 명시적으로 같은 개체임을 확인하기 전에는 기존 `Individual Specimen`(`specimenId`)에 자동 병합하지 않는다.

## 4. 상태 무결성 & 장애 복구

- **데모 모드 비활성 불변식**: `DecisionResult`가 `demo: true`일 때는 후보 적용, 이름 수정 등 상태를 바꾸는 `<button>`을 절대 렌더링하지 않는다.
- **상태 엄격 분리**: `Unavailable`(네트워크/30초 타임아웃/429/인증/응답오류)을 `Abstain`(판단 유보)으로 바꾸거나, `Abstain`을 오류로 취급하지 않는다.
- **경합·취소 안전성**: 사용자가 대기를 취소하거나 새 사진으로 교체한 뒤 도착한 늦은 응답은 현재 화면 상태나 IndexedDB 저장소에 반영하지 않는다.
- **무한 자동 재시도 금지**: 타임아웃(30초 자동 종결)이나 실패 후 백그라운드에서 식별 요청을 자동 재전송하지 않고, 사진과 기기 초안을 보존한 채 수동 재시도·저장 선택만 제공한다.
- **백그라운드 탭 계측 격리**: `document.visibilityState !== 'visible'` 상태에서 완료된 시도는 정상 가시 페인트 성공(`visibleInViewport: true`) 표본에 임의로 합산하지 않고 상태를 분리 기록한다.

## 5. 모바일 UI · 접근성 · 검증 분리

- **모바일 뷰포트 & 선택 동선**: 320px/390px 폭에서 가로 넘침(`scrollWidth > innerWidth`) 0, `@axe-core/playwright` 자동 접근성 위반 0, 두 번째 후보 선택을 위한 추가 탭 0회를 유지한다.
- **키보드 및 오프라인 접근성**: 모든 `<details>`/버튼/폼 입력은 키보드로 조작 가능해야 하며, 오프라인 준비 후 저장된 기기 초안과 도감은 네트워크 없이 다시 열려야 한다.
- **증거 분리 보고**: 코드 주석·테스트·PR/리뷰 보고서에서 `Local Mock Verification`, `Live Roundtrip`, `Production Deployment`를 명확히 구분한다.
