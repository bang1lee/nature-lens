# 리서치 로그 (옵시디언 위키 × 패들렛 × 어린이/현장형 캠프)

## Round 0 (2026-12-05) — 초기 기반 리서치 (M1 준비)
- **참조 위키 문서**:
  - `자료/네이처렌즈/결정사항__281209664f84.md` (Nature Lens v2 Strategic Brief)
  - `자료/자연캠프/🌿 초등 3·4학년 여름 자연캠프 디자인 가이드__9257cee2aa50.md`
  - `자료/자연캠프/01_자연캠프_2026-06-07_FINAL__300c9ac3dbbb.md`
  - `자료/자연캠프/뉴리프_당일치기_자연캠프__836212bcb98e.md`
  - `자료/자연캠프/원본_뉴리프_자연캠프_회의록__8a50f2729626.md`
  - `자료/자연캠프/자연캠프_기획안__a87fb38eb30f.md`
  - `자료/자연캠프/2026-05-10 청소년 자연캠프 실행 보고__90eb7cc89576.md`
- **핵심 도출 및 제품 반영 결정**:
  1. **패들릿 30% 전략 + 네이처렌즈 고유 강점 결합**: 복잡한 동시편집/위젯 대신 `벽면 그리드 · 시간순 스트림 · 모둠별 보기` 3종 보드 레이아웃, `반 코드 + QR 초대`, `4종 이모지 반응(멋져요/신기해요/잘 찾았어요/응원해요)`, `댓글`, `선생님 PIN 모더레이션(고정/숨김/삭제)`을 핵심으로 채택하고, 네이처렌즈의 `사진→식물 AI 이름 추천` 및 `EXIF/GPS 자동 제거`를 보드에 바로 내장한다.
  2. **어린이 캠프 & 현장형 캠프 3종 프리셋 방 즉시 제공**:
     - `NL-KIDS-01` (안성 오흥리 초등 3·4학년 여름 자연캠프 — 놀이·스티커형)
     - `NL-FIELD-01` (금수원·오흥리 숲길 오감 탐사 — 현장형)
     - `GREEN-07` (당진 왜목마을 갯벌·해안 식물 캠프 — 현장형 + 기존 E2E 코드 호환)
  3. **오감 자연탐사 5종 미션 + 5조 모둠 운영**: 회의록·디자인 가이드의 15분 단위 활동과 5개 모둠(`1조 소나무`~`5조 들꽃`)·오감 탐사(`👀 잎 모양`, `👃 숲 냄새`, `👂 바람·물소리`, `🖐 흙·나무껍질`, `🌊 갯벌·해안`)를 보드 작성/필터 칩으로 직접 매핑한다.
  4. **아동 안전·개인정보 이중 가드**: 실명/이메일 로그인 없이 임시 이름(2~24자) + 반 코드로 입장하되, 전화번호·이메일·주민등록번호 형태(`containsPersonalContact`)와 식용·약용·독성 문구(`containsForbiddenClaim`)를 보드 카드·댓글 작성 시점에 차단한다.
  5. **이중 런타임 아키텍처**: GitHub Pages 정적 웹앱(`endpoint === null`)에서는 브라우저 `IndexedDB` + `BroadcastChannel`로 동일 브라우저 다른 탭에서도 실시간 연동되는 체험 보드를 제공하고, 로컬/실서버(`endpoint` 존재)에서는 SQLite 백엔드(`/lens/camp/*`)로 기기 간 공유 및 서버 `sharp` EXIF 제거가 동작한다.

## Round 1 (2026-12-05) — M2 리서치 (초등 3·4학년 디자인 가이드 · 15분 집중 단위 · 모둠 순환)
- **참조 위키 문서**:
  - `/Users/light_one/Documents/#Wiki/뉴리프/자료/자연캠프/🌿 초등 3·4학년 여름 자연캠프 디자인 가이드__9257cee2aa50.md`
  - `/Users/light_one/Documents/#Wiki/뉴리프/자료/자연캠프/원본_뉴리프_자연캠프_회의록__8a50f2729626.md`
  - `/Users/light_one/Documents/#Wiki/뉴리프/자료/자연캠프/01_자연캠프_2026-06-07_FINAL__300c9ac3dbbb.md`
- **조사 근거 요약**:
  - 초등 3·4학년(만 8~10세) 대상 가이드는 **산세리프(Sans-Serif) 중심의 큰 서체 크기, 고대비 밝은 포인트 톤(`PLAY_LIME #D8E972`, `PLAY_SKY #9ED4DD`, `PLAY_FORSYTHIA #FFD96B`), 둥근 카드 및 물리적 스티커 연출, "찾았어요! · 친구들과 나눠요! · 숲에서 만나요!" 같은 동사형 친근 카피**를 핵심으로 삼고 있다.
  - 회의록 및 6월 캠프 최종안은 **아이들의 최대 집중 시간을 15분 단위로 설계**하고, **모둠별(3~6조 유동 또는 5조 순환) 탐사**와 **"교육은 집어넣는 것이 아니라 아이들로부터 끄집어내는 것 / 강제성 부여 금지"** 원칙을 명시하고 있다.
- **실제 제품/코드에 반영할 구체적 결정 4가지**:
  1. **모둠 × 5대 오감 미션 스티커 현황판**: 숨긴 카드(`hidden: true`)를 제외하고 모둠별 5대 오감 미션 달성 현황을 5열 스티커 매트릭스로 시각화한다. 미달성 스티커 슬롯(`+`)을 1탭 클릭하면 해당 모둠·미션이 자동 채워진 카드 작성 폼으로 바로 연결해 "남은 미션 바로 찍기"를 지원한다.
  2. **선택적 15분 집중 타이머 & 오늘의 미션 안내**: 강제 자동 실행 없이 교사/아이가 원할 때 1탭으로 시작·일시정지·초기화할 수 있는 15분(`CAMP_SESSION_MINUTES = 15`, 900초) 탐사 타이머와 캠프 유형별 3단계 활동 안내를 제공한다.
  3. **어린이 큰 글씨·고대비 스티커 모드 (`button[aria-pressed]`)**: 체크박스 0개 불변식을 지키면서 상단 툴바에 `큰 글씨` 토글을 추가하고, 완료 스티커에는 위키 포인트 색(`#D8E972`, `#9ED4DD`, `#FFD96B`, `#A3FF5E`, `#00D255`)과 진한 잉크(`#061A0E`)를 조합해 WCAG AA/AAA 대비를 확보한다.
  4. **2단계 방 생성 마법사 + 즉시 QR 초대**: 1단계(캠프 유형·추천 반 코드·제목·현장) → 2단계(모둠 수 2~6조 선택·커스텀 모둠명 입력·선생님 PIN 설정) 순서로 방을 개설하고, 생성 완료 즉시 QR 초대장 모달을 자동으로 열어 현장 합류 속도를 높인다.

## Round 2 (2026-12-05) — M3 리서치 ("사진 한 장 · 1분 발표" · 한국형 도감/앨범 PDF · 안전한 JSON 백업/이전)
- **참조 위키 문서**:
  - `/Users/light_one/Documents/#Wiki/뉴리프/자료/자연캠프/원본_뉴리프_자연캠프_회의록__8a50f2729626.md`
  - `/Users/light_one/Documents/#Wiki/뉴리프/자료/자연캠프/사진 한 장이 대화가 되는 순간__5c6416df7280.md`
  - `/Users/light_one/Documents/#Wiki/뉴리프/자료/네이처렌즈/결정사항__281209664f84.md`
- **조사 근거 요약**:
  - 자연캠프 회의록은 당일·1박2일 활동 마무리에 모둠별 자연 사진(글) 발표를 진행하고, 매 회차 결과물(사진·글·오늘의 한 단어)을 모아 **연말 12월 통합 발표회와 사진집/도감 출판**으로 연결하는 흐름을 핵심으로 정의한다.
  - `사진 한 장이 대화가 되는 순간`과 `Nature Lens v2 Strategic Brief`는 사진 한 장이 아이들과 멘토의 대화를 여는 출발점임을 강조하며, 패들릿이 약한 **한국형 도감·앨범 PDF 출판 포맷**과 데이터 락인 방지를 위한 **JSON 내보내기/가져오기 이전 도구**를 차별화 포인트로 꼽고 있다.
- **실제 제품/코드에 반영할 구체적 결정 4가지**:
  1. **풀스크린 "사진 한 장 · 1분 발표" 슬라이드쇼 모드**: 숨긴 카드(`hidden: true`)를 원천 제외하고 `pinned` 우선·최신순 공개 덱을 구성하며, 선택적 60초 타이머와 키보드 `ArrowLeft`/`ArrowRight`/`Space` 제어, 발표자·모둠·"왜 찍었는지"·"오늘의 한 단어" 큰 글씨 무대를 제공한다.
  2. **캠프 도감·사진집 PDF 인쇄 뷰 (`@media print`)**: A4 표지(`break-after: page`) + 관찰 카드 시트(`break-inside: avoid`)로 인쇄 가능하며, 위치정보(EXIF/GPS) 자동 제거 및 식용·약용·독성 미포함 안전 각주를 포함한다.
  3. **안전한 JSON 백업 내보내기/가져오기 (`zod` 엄격 검증 + 멱등 복원)**: `campBoardBackupSchema`로 구조를 검증하고 식용/약용(`containsForbiddenClaim`)과 개인정보(`containsPersonalContact`)를 차단한다. 사진 URL은 `data:image/(jpeg|png|webp)` 및 `/lens-plants/*`만 허용해 SVG/외부 URL 주입을 원천 봉쇄하며, 동일 내용 카드는 중복 건너뛰기(`skipped`)로 멱등 복원한다.
  4. **서버 사진 인라인 변환 백업 호환**: 서버 경로(`/lens/camp/photo/:id`) 사진은 동일 오리진·경로 검증 후 브라우저에서 `data:image/jpeg;base64,...`로 변환해 JSON에 포함하므로 오프라인이나 다른 방·정적 체험 모드에서도 사진 깨짐 없이 그대로 복원된다.

## Round 3 (2026-12-06) — M4 리서치 (야외 음영지역 오프라인 대기열 · 오흥리/왜목마을/굴업도 25종 도감)
- **참조 위키 문서 (읽기 전용)**:
  - `/Users/light_one/Documents/#Wiki/뉴리프/자료/자연캠프/V03_mlx__a093cc16c382.md` (안성 오흥리 현장 식물 해설: 뽕나무 암수딴그루, 강아지풀 C4 식물 특징)
  - `/Users/light_one/Documents/#Wiki/뉴리프/자료/자연캠프/caption__65084087fb80.md` ("뽕나무 한 그루에서 이어지는 이야기 — 잎에서 누에로, 꽃에서 오디로")
  - `/Users/light_one/Documents/#Wiki/뉴리프/자료/자연캠프/V02_mlx__823aa15e9b64.md` (오흥리 갈대·달맞이꽃 현장 기록)
  - `/Users/light_one/Documents/#Wiki/뉴리프/자료/심포지엄·강좌/09-09 회의_ NURIF 하반기 일정 계획 — 갯벌 강좌, 자연 사진__a9d7d7e7470d.md` (당진 왜목마을·서천 장항 갯벌 염생식물 탐사)
  - `/Users/light_one/Documents/#Wiki/뉴리프/자료/굴업도·환경활동/_별지_천년의숲- 굴업도__173dcd0dfdf3.md` & `new굴업도 Ocean Park 관광단지 지정논란을 넘어서서_편__101f22cb122d.md` (해당화·갯메꽃·곰솔/해송·억새)
- **실제 제품/코드에 반영할 구체적 결정 4가지**:
  1. **현장 식물 도감 15→25종 확장 + `fieldTags`(`해안·갯벌`, `산림·숲길`, `들풀·길가`, `실내 화분`) 도입**: 해안·갯벌 4종(칠면초·해홍나물·해당화·갯메꽃) + 산림 수목 3종(뽕나무·굴참나무·곰솔) + 들풀·습지 3종(칡·제비꽃·갈대)을 추가한다. 기존 5종 실사진 자산을 유지하고 차용 사진 0장 원칙을 지키며, 25종 전수 `containsForbiddenClaim === false` 및 `speciesGuideSchema` 검증을 통과시킨다.
  2. **캠프 카드 오프라인 대기열 (`pendingSync` 전용 IndexedDB)**: `navigator.onLine === false` 또는 재시도 가능한 네트워크/게이트웨이 오류(`TypeError`, `AbortError`/`TimeoutError`, HTTP 408/502/503/504) 발생 시 카드를 로컬 `nature-lens-v2-camp-offline-queue` DB에 임시 보관한다. 식용/약용·개인정보·4xx 입력 검증 실패는 절대 큐잉하지 않고 즉시 차단한다.
  3. **전파 복귀 자동 동기화 + 원탭 수동 동기화 + 중복 업로드 방지**: `window` `online` 이벤트 수신 시 자동 플러시하고 수동 `지금 동기화` 버튼을 제공하며, 보드×사용자 단위 in-flight lock과 중복 키(`dedupKey`)로 중복 업로드 0건을 보장한다.
  4. **오프라인 사진 추천 폴백 & 25종 로컬 데모 다양화**: 오프라인·통신 음영지역에서 사진을 고를 때도 25종 로컬 도감 데모 판별(`identifyPlantPhotoLocalDemo`)로 폴백해 현장 식물 이름을 제안한다.

## Round 4 (2026-12-06) — M5 리서치 (보안 감사 P2 해소 · AI 기본법 제31조 고지 · Supabase 캠프 패들렛 RLS)
- **참조 근거 (읽기 전용)**:
  - Round 4 보안 감사(`security-auditor`) P2 권고 2건 (난독화+파생어 조합 필터 우회, 서버 사진 디스크 총량 상한·시크릿 경로 외부화·`Host` 헤더 검증·Supabase RLS 정합성)
  - 옵시디언 뉴리프 위키:
    - `/Users/light_one/Documents/#Wiki/뉴리프/자료/연구·기타/결정사항__5c8d616d517b.md` (AI 기본법 제31조 AI 콘텐츠 표시 의무)
    - `/Users/light_one/Documents/#Wiki/뉴리프/자료/연구·기타/보고서_조판_report.html_wiki__b2a043808e34.md` (인공지능 기본법 제31조 고지 문안)
- **실제 제품/코드에 반영할 구체적 결정 4가지**:
  1. **난독화+파생어 안전 필터 봉쇄 (`src/lib/lens/contract.ts`)**: `collapseSpacedLetters()` 출력과 구두점 공백 치환본에도 `EN_SAFETY_WORD_RE`를 적용해 `"t.o.x.i.c.i.t.y"`, `"e-d-i-b-i-l-i-t-y"`, `"p o i s o n i n g"`, `"m_e_d_i_c_i_n_a_l"` 등 동시 우회를 차단하고 일상 어휘 오탐 0건을 유지한다.
  2. **서버 저장소 디스크 총량 상한 및 하드닝 (`server/vault-store.mjs`, `server/camp-store.mjs`, `server/lens-routes.mjs`, `server/start.mjs`)**: Vault/Camp 사진 저장소에 `photo_bytes` 컬럼 및 총량 상한(`maxTotalPhotoBytes`, 기본 512MB, 초과 시 HTTP `507`), 캠프 보드 총량 상한(`maxBoards`, 기본 500, 초과 시 HTTP `429`), `.guest-hmac-secret` 외부 경로(`guestSecretPath` / `LENS_GUEST_SECRET_PATH`), `Host` 헤더 검증을 추가한다.
  3. **AI 기본법 제31조 `AI 안내 참고` 배지 명확화 (`src/components/lens/SpeciesDeepDive.tsx`, `src/components/lens/lens-v2.css`)**: AI 도감 해설·Q&A 헤더·답변 카드 및 하단 안전 고지에 `AI 안내 참고` / `AI 생성 해설` 배지와 제31조 안내 문구를 WCAG AA 대비로 명확히 노출한다.
  4. **Supabase 캠프 패들렛 RLS 마이그레이션 & PGlite 실증 (`supabase/migrations/20261206000000_camp_padlet_rls.sql`, `tests/lens-vault-rls.mjs`)**: 패들렛 방 템플릿/모둠/미션·카드 모더레이션(`pinned`/`hidden` 교사 전용)·`camp_reactions`·`camp_comments` 테이블과 비재귀 `SECURITY DEFINER` 헬퍼(`is_camp_teacher`, `can_access_camp_observation`), 학생 사칭 방지 트리거를 추가하고 PGlite로 교사/학생/비멤버 격리를 검증한다.

## Round 5 (2026-12-06) — M6 리서치 (캠프 보드 ↔ 출판 작업실(/) · 관찰 보드(/board/) 연계 & 전 뷰포트 44px UX 폴리싱)
- **참조 근거 (읽기 전용)**:
  - 옵시디언 뉴리프 위키:
    - `/Users/light_one/Documents/#Wiki/뉴리프/자료/네이처렌즈/결정사항__281209664f84.md` ("데이터 모델을 통합 호환되게 설계 — 개인 도감 → 그룹 보드 → 패들릿 대체 → 출판까지 마이그레이션 없이 점진 확장")
    - `/Users/light_one/Documents/#Wiki/뉴리프/자료/자연캠프/원본_뉴리프_자연캠프_회의록__8a50f2729626.md` & `/Users/light_one/Documents/#Wiki/뉴리프/자료/자연캠프/뉴리프_프로젝트_로드맵_요약__b513bf5731d1.md` ("사진 + 글 → 12월 연말 통합 발표회 및 사진집·도감 출판")
  - 코드베이스 구조 분석:
    - `src/components/Studio.tsx`, `src/components/Book.tsx`, `src/lib/domain.ts`, `src/lib/storage.ts`, `src/lib/backup.ts`, `src/components/mobile/ObservationBoard.tsx`
    - 라우트별 역할 분리 확정: `/lens/`는 0-옵션 AI 식별·25종 도감·개인 보관함·패들렛형 캠프 보드, `/`는 로컬 `nature-lens-v1` IndexedDB 기반 검수·컬렉션·A4 기록집 편찬 출판 작업실, `/board/`는 동일 `nature-lens-v1` 저장소를 공유하는 관찰 보드(월간 저널·계절 미션·개체 재관찰).
- **실제 제품/코드에 반영할 구체적 결정 4가지**:
  1. **출판 작업실(`/`) `Backup` v1 안전 변환 파이프라인 (`src/lib/lens/camp-export.ts`)**: 캠프 공개 카드를 `parseBackup(JSON.stringify(...))` 통과 가능한 `Backup` v1으로 변환하되, 숨김 카드(`hidden: true`)·식용/약용/독성 금지어(난독화 포함)·전화번호/이메일 등 개인정보를 자동 제외한다. 모든 가져온 기록은 항상 `status: 'draft'`, `consent: false`, `noPeople: false`, `aiAssisted: true`, 결정적 ID(`camp-{code}-{cardId}`)로 생성해 정식 출판 전 사람 검수와 동의 절차를 강제하고 중복 멱등성을 보장한다. 사진(`/lens-plants/*`, `/lens/camp/photo/*`, `data:image/*`)은 `preparePhoto` 등으로 휴대형 Data URL(EXIF 재제거)로 변환한다.
  2. **캠프 도감 모달 ↔ 출판 작업실 1탭 연계 (`src/components/lens/CampAlbumModal.tsx`, `src/components/lens/LensApp.tsx`)**: 모달에 `출판 작업실로 보내기`(동일 브라우저 `restoreLibrary` 연동), `출판 작업실 JSON 저장`(`nature-lens-studio-camp-{CODE}-{DATE}.json`), `출판 작업실 열기` 링크를 제공하고, 데스크톱 가이드에 `/`, `/board/`, `/mobile/` 역할별 바로가기를 배치한다.
  3. **전 뷰포트(360/390/1280px) 터치 타겟 44px+ & 타이포 위계 폴리싱 (`src/components/lens/lens-v2.css`)**: `.nl2-mini-btn`, `.nl2-layout-switch button`, `.nl2-reaction-btn`, `.nl2-mod-btn`, `.nl2-comment-toggle`, `.nl2-comment-send`, `.nl2-comment-form input`을 최소 `44px` 터치 영역으로 상향하고 360px 좁은 화면의 줄바꿈·여백·다크 그린 타이포 위계를 정밀 조정한다.
  4. **키보드 내비게이션 & 포커스 복귀 완성 (`LensApp.tsx`, `useModalAccessibility.ts`, `CampBoardView.tsx`, `lens-v2.css`)**: 최상단 `본문으로 바로가기` 스킵 링크(`.nl2-skip-link`), `select:focus-visible` 포커스 링, 모달 종료 시 `isConnected` 검증 기반 안전 포커스 복귀(`#main` 폴백), 카드 작성 폼 열림 시 자동 포커스 이동을 적용한다.

## Round 6 (2026-12-06 01:30 KST) — M7 리서치 (실서비스 백엔드 연결 프리플라이트 & 운영 진단 고도화)
- **참조 근거 (읽기 전용)**:
  - 옵시디언 뉴리프 위키:
    - `/Users/light_one/Documents/#Wiki/뉴리프/자료/네이처렌즈/AI 생물 판별 연결 설계 — 이전 설계 기록__b44a0d818a20.md` (비밀키 `NEXT_PUBLIC_*` 금지 및 정적 GitHub Pages/서버 분리, CORS 운영 origin 허용 목록 및 비인증 차단, URL/쿼리/본문 로그 비밀 제거)
    - `/Users/light_one/Documents/#Wiki/뉴리프/자료/네이처렌즈/결정사항__281209664f84.md` (AI 기본법 제31조 고지, 패들릿 전환 병행 및 G5 롤백 안전장치, Supabase Storage·RLS·원격 서버 분리 원칙)
  - 코드베이스 운영·배포 파일 점검:
    - `scripts/identify-preflight.mjs` (기존 10개 기본 항목만 점검하며 `/lens/`, `/lens/camp/*`, Static Pages, Worker 항목 부재)
    - `server/start.mjs`, `server/gateway.mjs`, `server/lens-routes.mjs`, `server/vault-store.mjs`, `server/camp-store.mjs` (`LENS_VAULT_DIR`, `LENS_DEMO_IDENTIFY`, `LENS_GUEST_AUTH_ENABLED`, `LENS_GUEST_AUTH_SECRET` ≥ 32자 또는 `LENS_GUEST_SECRET_PATH`, `LENS_MAX_VAULT_BYTES`, `LENS_MAX_CAMP_BYTES`, `LENS_MAX_CAMP_BOARDS`, `TRUST_PROXY`, `IDENTIFY_ALLOWED_ORIGINS` 파싱 확인)
    - `src/lib/lens/client.ts` (`NEXT_PUBLIC_LENS_API_URL` 우선 후 `NEXT_PUBLIC_IDENTIFY_URL` 폴백)
    - `worker/index.ts`, `worker/http.ts`, `worker/transfer.ts`, `wrangler.jsonc`, `wrangler.qa.jsonc`, `deploy/pages/wrangler.jsonc` (`IP_HASH_SECRET`, `DB` 바인딩, `ASSETS`/`run_worker_first: ["/api/*"]`, `wrangler.qa.jsonc` 비용 가드레일)
    - `scripts/build-embed-headers.mjs`, `public/_headers`, `.github/workflows/deploy.yml`, `docs/WEB-LAUNCH.md`, `tests/worker-smoke.mjs`
- **실제 제품/코드에 반영할 구체적 결정 4가지**:
  1. **`scripts/identify-preflight.mjs` 스코프별 정밀 진단 모듈화 (`evaluatePreflight`)**: 기존 10개 `core` 체크 키 이름과 비밀 비노출·유료 호출 0건 원칙을 그대로 유지하면서 `lens`(8개: `lens-web-endpoint`, `lens-vault-dir`, `lens-demo-disabled`, `lens-guest-auth-config`, `lens-storage-quotas`, `lens-trust-proxy`, `lens-supabase-rls-migrations`, `lens-ai-guide-key`), `pages`(3개: `pages-base-path`, `pages-embed-origin`, `pages-no-secret-in-public`), `worker`(3개: `worker-ip-hash-secret`, `worker-transfer-limits`, `worker-wrangler-config`) 스코프와 `--scope=all|core|lens|pages|worker` CLI 옵션을 도입한다.
  2. **운영 실수 사전 차단 규약 강화**: 실서비스 환경에서 `LENS_DEMO_IDENTIFY=true` 금지, `LENS_GUEST_AUTH_SECRET` 32자 하한 및 `LENS_GUEST_SECRET_PATH`의 `LENS_VAULT_DIR` 외부 분리 강제, `TRUST_PROXY` 엄격 불리언(`true`/`false`), 디스크·보드 상한(`LENS_MAX_VAULT_BYTES`/`LENS_MAX_CAMP_BYTES` ≥ 1MiB, `LENS_MAX_CAMP_BOARDS` ≥ 1), `NEXT_PUBLIC_*` 내 비밀 키 유출 방지, Supabase RLS 마이그레이션 파일(`20261204000000`, `20261206000000`) 존재 확인, `server/start.mjs`의 끝 쉼표 빈 오리진 제거(`.filter(Boolean)`)를 적용한다.
  3. **Node 게이트웨이·Cloudflare Worker CORS/오리진/fail-closed 테스트 보강 (`tests/preflight-ops.test.ts`, `tests/worker-smoke.mjs`)**: Vitest에 프리플라이트 모든 실패·성공 분기(비밀 비노출 포함), Node 게이트웨이 `/lens/camp/*` CORS·미허용 오리진 `403`·비활성 `503`, `resolveLensEndpoint()` URL 검증, Wrangler·Static Pages `_headers`·`build-embed-headers.mjs` 드라이런을 추가하고, `tests/worker-smoke.mjs`에 `/api/lens/capabilities` 404, 외래 Origin 비허용(`access-control-allow-origin: null`), 공백 `IP_HASH_SECRET` fail-closed(`503 transfer-disabled`) 검증을 추가한다.
  4. **운영 런북 현행화 (`docs/WEB-LAUNCH.md`)**: 기존 문서를 보존하고 `/lens/` 및 패들렛 캠프 보드(`/lens/camp/*`) 실서비스 환경변수 표, `identify:preflight` 스코프별 점검, Supabase RLS 적용 및 PGlite(`tests/lens-vault-rls.mjs`) 검증, Static Pages/Worker 정합성 및 현장 장애 대응(G5 롤백 안전장치) 체크리스트를 추가한다.


## Round 7 (2026-12-06 02:35 KST) — M8 리서치 & 최종 Harness² 3종 독립 감사 수렴
- **참조 근거**:
  - Round 5~6 3종 독립 감사(`design-ux-auditor`, `security-auditor`, `code-reviewer`) 지적 목록 및 `.harness2/guardrails/invariants.json` 10대 불변식
  - 옵시디언 뉴리프 위키 보안·AI 기본법·개인정보 분리 원칙 (`/Users/light_one/Documents/#Wiki/뉴리프/자료/네이처렌즈/결정사항__281209664f84.md`, `AI 생물 판별 연결 설계 — 이전 설계 기록__b44a0d818a20.md`)
- **최종 수렴 결정 및 반영 내역**:
  1. **교사 PIN 잠금 우회 및 실패 맵 오염 차단 (Round 6 P1 해소)**: `server/camp-store.mjs`에 `boardExists()`를 추가하고, `server/lens-routes.mjs` `/teacher-view` 라우트에서 `decodeURIComponent` → `CAMP_CODE_RE` 사전 검증(불일치 시 400) → `normalizeCampCode` → `!camp.boardExists(boardCode)` 조기 `403` 반환(실패 맵 오염 차단) → 정규화된 PIN 잠금 helpers(`checkBoardPinLock`, `recordBoardPinFailure`, `clearBoardPinFailures`)를 연결했다. `tests/camp-board.test.ts`에 `GREEN-07_`/`GREEN-07!`/`GREEN-07.` 400, `green-07`/`GREEN-07%20` 429, `NO-SUCH-99` 9회 연속 403 회귀 테스트를 추가했다.
  2. **오프라인 대기열 동기화·UI·이미지 정화 안정화 (Round 6 P2·Nit 해소)**: `CampBoardView.tsx`에 `activeCodeRef`로 보드 전환 후 `refreshPendingQueue()`/`loadBoard()` 경합 덮어쓰기 차단, 작성 창 닫기/토글 시 `photoReqGenRef.current += 1` + `setIdentifyingPhoto(false)` 처리, 토스트에 제출 스냅샷 `draftPayload.teamName` 사용. `CampPresentationModal.tsx` `이전 발표` 버튼에 `nl2-btn-compact` 적용. `camp-export.ts`에 `createImageBitmap` 환경 가드, `camp-demo-store.ts` `addDemoCampComment`에 `.normalize('NFC').trim()` 적용.
  3. **M8 1차(Round 5→6) 광범위 하드닝 포함**: `camp-store.mjs` N+1 배치 쿼리화 및 숨김 사진 404, `vault-store.mjs` 비동기 `scrypt` 게스트 코드, `species-guide.mjs` Gemini 예산 실제 API 호출 직전 차감, `contract.ts`/`camp-contract.ts` `\p{Cf}` 제로폭·호환 자모 결합·주민번호/전화/이메일 차단 강화, `supabase/migrations/20261206000000_camp_padlet_rls.sql` `enforce_camp_member_immutable()` 트리거, `public/sw.js` 오프라인 네비게이션 캐시 우선 조회, `identify-preflight.mjs` 공개키/비밀키 분리 검증 완료.
  4. **3종 독립 감사 최종 판정 (Round 7)**: `design-ux-auditor` **APPROVE** (`P0=0, P1=0, P2=3`), `code-reviewer` **APPROVE** (`P0=0, P1=0, P2=0, Nit=2`), `security-auditor` **APPROVE** (`P0=0, P1=0, P2=3`)로 M1~M8 전 마일스톤 수렴 종료.
