# 식물 정보와 전문가 검증 기획 (2026-12-26)

Banglee 결정과 방향(2026-12-26 03:29 KST):
- 정보의 롤모델은 PictureThis. 정보 구조와 신선함을 배우되 글·사진·화면을 그대로 옮기지 않는다(트레이드 드레스). 뉴리프에 맞춘 내용이 나와야 한다.
- 식물 글은 뉴리프 연구팀이 쓴다. 누가 썼는지 보이고, 같이 공부하는 소통 창구가 된다.
- 이용자는 일반인, 주니어 연구자, 선생님·지도자, 연구자. 등록된 분들이 자기 이름으로 검증하고 써 준다. 주니어 연구자가 발굴되는 길이 보여야 한다.
- Pl@ntNet 무료 500건/일은 이미 앱에서 돈다. 결과가 짧고 불친절해서 리서치 에이전트로 맥락 정보를 붙이는 설계를 해 두었다.

## 1. 리서치 에이전트 층 평가: 방향은 맞다, 조건 네 개
1. **사진마다가 아니라 종마다 한 번.** 같은 소나무를 백 명이 찍어도 글은 한 번 만들고 캐시한다. 비용과 일관성이 같이 해결된다. Pl@ntNet 500건/일은 식별에만 쓴다.
2. **근거 있는 글만.** 에이전트는 출처를 먼저 가져오고(국립수목원 국가생물종지식정보 공공 API, GBIF 종 정보, 위키백과) 그 안에서만 쓴다. 문단마다 출처를 단다. 출처에 없는 문장은 쓰지 않는다.
3. **검증 전에는 "AI 초안" 표시.** 연구팀이 고치거나 승인하면 "○○○ 연구자 검증"으로 바뀐다. 약한 식별(0.5 미만)에는 종 글을 붙이지 않는다(`claim-within-evidence@1`, 이미 적용).
4. **위험한 내용은 사람만.** 독성·식용·약용 문단은 공공 DB 원문이나 연구자 글에서만 온다. AI가 새로 쓰지 않는다.

이 조건이면 "불친절하고 짧은" 문제를 풀면서 틀린 정보를 아이들에게 보여 줄 위험을 막는다. 조건이 없으면 그럴듯한 오답이 연구팀 이름 옆에 붙는다.

## 2. 데이터 모델

```ts
// 종 글 (종마다 하나, 캐시)
type SpeciesGuide = {
  taxonKey: string;            // 학명 정규화 (예: "pinus densiflora")
  koName: string;
  version: number;
  sections: GuideSection[];    // 순서 = 화면 순서
};
type GuideSection = {
  key: 'glance' | 'identify' | 'season' | 'ecology' | 'story' | 'care' | 'caution';
  body: string;
  sources: { label: string; url: string; license?: string }[];
  status: 'ai-draft' | 'written' | 'verified';
  authorId: string | null;     // 사람이 쓴 경우
  verifiedBy: string[];        // 연구자·선생님 id
  updatedAt: string;
};

// 사람과 역할
type Role = 'member' | 'junior' | 'teacher' | 'researcher';
type Person = {
  id: string; displayName: string; role: Role; org?: string;  // 예: "뉴리프 연구팀"
  contributed: number;         // 쓴 글·제안 수
  verifiedAgreed: number;      // 전문가와 일치한 검증 수
  grantedBy?: string; grantedAt?: string;  // 역할은 연구자가 사람 손으로 올린다
};

// 관찰 검증
type ObservationReview = {
  observationId: string; reviewerId: string;
  verdict: 'agree' | 'disagree' | 'refine';
  taxonKey?: string; note?: string; at: string;
};
// 관찰 상태: unverified → community(일반 2명 이상 동의) → expert(연구자·선생님 1명 동의)

// 공개 (ADR 0004): 지금은 공개 기본 허용. 필드는 남겨 나중에 동의 절차를 끼운다.
type Visibility = { visibility: 'public' | 'class' | 'private'; hidden: boolean; hiddenBy?: string };
```

## 3. 화면 (네이처 렌즈 디자인 그대로, 정보 구조만 새로)
1. **결과 카드**: 사진 → 이름과 확신 정도 → "한눈에" 3줄 → 접는 문단(알아보는 법, 계절, 생태, 이야기, 돌보기, 주의) → 문단마다 "누가 썼나" 줄(이름·역할 배지·검증 도장)과 출처 → "전문가에게 확인 요청" 버튼.
2. **전문가 받은편지함**(선생님·연구자): 확인 요청이 온 관찰 목록, 동의·다름·더 정확히 버튼, 종 글 초안 승인·수정.
3. **내 기여**: 쓴 것, 전문가와 일치한 검증 수, 다음 역할까지 남은 것(예: 일치 20건 → 주니어 연구자 추천). 추천은 자동, 승급은 연구자가 누른다.
4. **종 페이지 이야기**: 그 종에 달린 연구팀 글과 이용자 질문. 역할 배지로 누가 말하는지 보인다.
5. **뉴리프 홈페이지 연결**: 검증된 관찰과 연구팀 글이 홈페이지의 안내·기록·커뮤니티로 흘러간다(공유 서버, #24 위).

## 4. 순서 (루프 티켓)
1. 종 글 캐시 + 근거 있는 AI 초안 + 출처 표시 (서버: 공유 도감 Worker의 저장소)
2. 역할과 검증 기록 (Person, ObservationReview), 결과 카드의 "누가 썼나" 줄
3. 전문가 받은편지함, 내 기여 화면과 승급 추천
4. 홈페이지 이야기 피드(검증된 것 먼저)
5. 미성년자 게시물 위치는 공개 화면에서 동네 수준(권고)

## 5. 열린 질문
- 연구팀 계정은 누가 만들고 역할을 주는가(초기엔 Banglee가 연구자 몇 명을 직접 지정하는 안을 권한다).
- 국가생물종지식정보 API의 이용 한도와 재게시 조건은 신청 페이지에서 확인해야 한다(이 환경에서는 페이지를 열 수 없었다).
