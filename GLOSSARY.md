# NatureLens

한국 현장 식물·자연 관찰 베타 앱의 도메인 언어 정의. 사용자가 가입 장벽 없이 사진을 찍고 식별 후보를 대조한 뒤 기기 초안을 보존하고, 같은 개체를 다시 관찰해 공개 저널로 이어가는 전 과정의 표준 용어를 고정한다.

## Language

### Actor & Session

**Guest Session**:
가입이나 이메일 로그인 없이 익명 인증 토큰으로 즉시 식별과 기기 내 기록을 수행하는 임시 사용자 세션.
_Avoid_: 비회원 계정, 임시 회원, 미로그인 유저

**Member**:
이메일 로그인으로 인증되어 예측 기록(내일 확인), 관찰 저널 발행, 타인의 관찰 응답을 수행할 수 있는 사용자.
_Avoid_: 정회원, 유료 사용자, 로그인 세션

### Observation & Storage

**Device Draft**:
사용자의 브라우저 IndexedDB에 저장된 로컬 관찰 기록으로, 외부 서버에 게시되지 않았으며 오프라인에서도 열람·수정할 수 있는 상태.
_Avoid_: 임시 저장, 로컬 캐시, 미완성 글

**Public Publication**:
사용자가 공개 범위와 개인정보 비포함 동의를 명시적으로 확인한 뒤 서버 DB 및 사진 스토리지에 업로드되어 확정을 받은 관찰 기록.
_Avoid_: 자동 업로드, 클라우드 백업, 서버 저장 완료(서버 확정 전 단계에서 혼용 금지)

**Individual Specimen**:
특정 장소에 실제로 존재하는 단 하나의 생물 개체(`specimenId`로 묶이며 같은 종의 다른 개체와 자동으로 합쳐지지 않음).
_Avoid_: 같은 종 기록, 나무 그룹, 관찰 묶음

**Species**:
생물학적 종(`rank === 'species'`) 수준의 분류 단위로, 출처가 검증된 종 프로필과 특징 단서를 정확 매칭할 때만 연결되는 기준.
_Avoid_: 속(Genus) fallback, 유사종 대체, 대표 품종

### Identification States

**Candidate**:
식별 공급자가 반환한 미확정 이름 후보(`state: 'candidates'`). 유사도 점수는 정답 확률이 아니며 반드시 사람이 확인·선택해야 한다.
_Avoid_: 정답, 확정 결과, 신뢰도(%)

**Abstain**:
사진 흔들림·다수 개체·근거 부족·지원 범위 외 사유로 공급자나 판정기가 종 후보를 제시하지 않고 판단을 유보한 정상 상태(`state: 'abstain'`).
_Avoid_: 식별 오류, 서버 장애, 실패

**Unavailable**:
네트워크 끊김, 30초 시간 초과, 인증 만료, 일일 한도 초과(429), 잘못된 응답 등으로 식별 연결 자체를 완료할 수 없는 상태(`state: 'unavailable'`).
_Avoid_: 판단 유보, 후보 없음

**Verified Name**:
전문가 검수를 거쳤거나 신뢰 출처 기준에 따라 확정된 생물 이름(`status: 'reviewed'` 또는 전문가 판정).
_Avoid_: AI 추천명, 자동 선택된 후보

### Field Insights & Speed

**Field Clue**:
식별 결과 첫 화면에서 사용자가 사진 속 식물과 눈앞의 실물을 즉시 대조할 수 있도록 제공하는 출처 기반 핵심 단서 한 줄(`firstClue`).
_Avoid_: 백과사전 요약, AI 생성 설명

**Observation Prompt**:
다음 산책에서 같은 개체를 다시 관찰할 때 확인해 볼 구체적 질문(`nextObservation` 및 사용자가 저장한 `savedPrompts`).
_Avoid_: 알림 메시지, 숙제, 미션 텍스트

**Attempt Telemetry**:
명시적 식별 버튼 클릭(`performance.now()`)부터 첫 후보가 화면에 실제로 그려져 보일 때까지의 단조 시계 단계별 소요 시간과 종결 상태 기록(사진·위치·토큰 미포함).
_Avoid_: 사용자 추적 로그, 서버 APM

### Verification Tiers

**Local Mock Verification**:
외부 네트워크나 실제 공급자 호출 없이 합성 사진, 모의 응답, 로컬 IndexedDB/Worker를 사용해 수행하는 단위·경계·E2E 검증.
_Avoid_: 실서비스 통과, 운영 검증 완료

**Live Roundtrip**:
동의된 시험 사진과 실제 인증/게이트웨이/DB 왕복을 통해 실제 공급자 응답과 저장 일관성을 확인하는 검증.
_Avoid_: 로컬 테스트, 시뮬레이션 통과

**Production Deployment**:
실제 배포된 Cloudflare Pages / Render / GitHub Pages URL에서 공개 자산과 엔드포인트 동작을 확인하는 검증.
_Avoid_: 로컬 빌드 확인, 개발 서버 확인
