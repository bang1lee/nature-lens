import { z } from 'zod';

const cleanText = (max: number) => z.string().trim().min(1).max(max);

export const CAMP_CODE_RE = /^[A-Z0-9-]{4,16}$/;

export function normalizeCampCode(raw: string): string {
  return String(raw || '')
    .normalize('NFC')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 16);
}

export const CAMP_REACTION_KEYS = ['sprout', 'eye', 'sparkle', 'heart'] as const;
export type CampReactionKey = (typeof CAMP_REACTION_KEYS)[number];

export const CAMP_REACTION_LABELS: Record<CampReactionKey, { emoji: string; label: string }> = {
  sprout: { emoji: '🌿', label: '멋져요' },
  eye: { emoji: '👀', label: '신기해요' },
  sparkle: { emoji: '✨', label: '잘 찾았어요' },
  heart: { emoji: '💚', label: '응원해요' },
};

export const CAMP_SESSION_MINUTES = 15;

export const CAMP_TEMPLATES = {
  'children-play': {
    id: 'children-play' as const,
    badge: '어린이 캠프 · 초등 놀이형',
    description: '15분 단위 오감 미션과 큰 글씨·스티커 카드로 아이들의 시선을 끄집어내는 보드예요.',
    recommendedTeamCount: 5,
    defaultLocation: '안성 오흥리 자연학습장',
    codePrefix: 'KIDS',
    guideHeadline: '15분씩 5가지 오감 스티커를 모아 보아요!',
    guideSteps: [
      '15분 동안 숲길·풀숲을 둘러보며 오감에 딱 맞는 식물을 찾아요.',
      '사진을 찍고 왜 찍었는지 한 줄 소감과 오늘의 한 단어를 적어요.',
      '모둠 스티커 판을 채우며 친구들 발견 카드에 공감 스티커를 눌러요!',
    ],
  },
  'field-expedition': {
    id: 'field-expedition' as const,
    badge: '현장형 탐사 캠프 · 오감 보드',
    description: '숲길·갯벌 현장에서 모둠별로 식물을 찾고 사진 한 장과 1분 이야기를 나누는 보드예요.',
    recommendedTeamCount: 4,
    defaultLocation: '안성 금수원 뒷산 ~ 오흥리',
    codePrefix: 'FIELD',
    guideHeadline: '15분 집중 탐사로 모둠별 오감 기록을 채워요',
    guideSteps: [
      '모둠별로 숲길·물가 구역을 돌며 자연의 색·향기·소리를 관찰해요.',
      '대표 식물 사진과 짧은 현장 메모를 올려 모둠 미션 보드를 채워요.',
      '탐사를 마친 뒤 가장 마음에 남는 사진 1장을 골라 1분 이야기를 나눠요.',
    ],
  },
} as const;

export type CampTemplateId = keyof typeof CAMP_TEMPLATES;

export const CAMP_TEAM_NAME_POOL = [
  '1조 소나무',
  '2조 단풍',
  '3조 민들레',
  '4조 참나무',
  '5조 들꽃',
  '6조 반딧불',
  '7조 물총새',
  '8조 갯벌게',
] as const;

export const DEFAULT_CAMP_TEAMS = [
  '1조 소나무',
  '2조 단풍',
  '3조 민들레',
  '4조 참나무',
  '5조 들꽃',
] as const;

/** Builds 2~8 deduplicated NFC team names from a custom CSV/newline list or the default pool. */
export function buildCampTeamNames(count: number, customInput?: string): string[] {
  if (customInput !== undefined && customInput.trim().length > 0) {
    const seen = new Set<string>();
    const custom: string[] = [];
    for (const part of customInput.split(/[,\n\r]+/)) {
      const normalized = part.normalize('NFC').trim().slice(0, 32);
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      custom.push(normalized);
      if (custom.length >= 8) break;
    }
    if (custom.length > 0) return custom;
  }

  const safeCount = Number.isFinite(count) ? Math.floor(count) : DEFAULT_CAMP_TEAMS.length;
  const clamped = Math.min(8, Math.max(2, safeCount));
  return [...CAMP_TEAM_NAME_POOL.slice(0, clamped)];
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Suggests a room code valid under CAMP_CODE_RE (e.g. KIDS-7F2A9Q). Six random
 * characters (about a billion codes) so only people given the code or QR find
 * the board: the camp board is for participants and admins (2026-12-26).
 */
export const CAMP_CODE_SUFFIX = 6;
export function generateSuggestedCampCode(template: CampTemplateId, seed?: string): string {
  const prefix = CAMP_TEMPLATES[template].codePrefix;
  let state = 2166136261;
  if (seed && seed.length > 0) {
    for (let i = 0; i < seed.length; i += 1) {
      state ^= seed.charCodeAt(i);
      state = Math.imul(state, 16777619);
    }
  } else if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint32Array(CAMP_CODE_SUFFIX);
    globalThis.crypto.getRandomValues(bytes);
    let suffix = '';
    for (let i = 0; i < CAMP_CODE_SUFFIX; i += 1) {
      suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    return `${prefix}-${suffix}`;
  } else {
    state = Math.floor(Math.random() * 0xffffffff);
  }

  let suffix = '';
  for (let i = 0; i < CAMP_CODE_SUFFIX; i += 1) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    suffix += CODE_ALPHABET[(state >>> 0) % CODE_ALPHABET.length];
  }
  return `${prefix}-${suffix}`;
}

export const campMissionSchema = z
  .object({
    id: cleanText(40),
    emoji: cleanText(12),
    title: cleanText(60),
    prompt: cleanText(160),
    sense: z.enum(['시각', '후각', '청각', '촉각', '현장']),
  })
  .strict();
export type CampMission = z.infer<typeof campMissionSchema>;

export const CAMP_MISSIONS: readonly CampMission[] = [
  {
    id: 'leaf-shape',
    emoji: '👀',
    title: '특이한 잎 모양',
    prompt: '손바닥처럼 갈라지거나 톱니가 멋진 잎을 찾아보아요.',
    sense: '시각',
  },
  {
    id: 'forest-scent',
    emoji: '👃',
    title: '숲의 향기',
    prompt: '솔잎·꽃·풀숲 가까이에서 느껴진 향기를 적어보아요.',
    sense: '후각',
  },
  {
    id: 'nature-sound',
    emoji: '👂',
    title: '바람과 물소리',
    prompt: '나뭇잎이 흔들리거나 물 흐르는 소리 곁의 식물을 찍어요.',
    sense: '청각',
  },
  {
    id: 'bark-soil',
    emoji: '🖐',
    title: '흙과 나무껍질',
    prompt: '우둘투둘한 나무껍질이나 부드러운 이끼·흙을 관찰해요.',
    sense: '촉각',
  },
  {
    id: 'coast-water',
    emoji: '🌊',
    title: '물가·갯벌 생명',
    prompt: '물가·갯벌·돌 틈에서 버티며 자라는 식물을 찾아요.',
    sense: '현장',
  },
] as const;

const PERSONAL_CONTACT_PATTERNS = [
  /(?<!\d)(?:\+82[-.\s_]*0?1[016789]|01[016789])[)\s._-]*\d{3,4}[\s._-]*\d{4}(?!\d)/,
  /(?<!\d)(?:\+82[-.\s_]*)?(?:02|031|032|033|041|042|043|044|051|052|053|054|055|061|062|063|064|070)[)\s._-]*\d{3,4}[\s._-]*\d{4}(?!\d)/,
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
  /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[-.\s]?[1-8]\d{6}(?!\d)/,
];

/** Blocks phone numbers, emails, and national ID patterns to protect minor participants. */
export function containsPersonalContact(text: string): boolean {
  const clean = String(text || '').normalize('NFKC').replace(/\p{Cf}/gu, '');
  return PERSONAL_CONTACT_PATTERNS.some((re) => re.test(clean));
}

export const campTemplateSchema = z.enum(['children-play', 'field-expedition']);
export const campReactionKeySchema = z.enum(CAMP_REACTION_KEYS);

export const campBoardSummarySchema = z
  .object({
    classCode: z.string().regex(CAMP_CODE_RE),
    title: cleanText(80),
    location: cleanText(80),
    template: campTemplateSchema,
    teams: z.array(cleanText(32)).min(1).max(8),
    missions: z.array(campMissionSchema).min(1).max(8),
    demoTeacherPinHint: z.string().trim().max(40).optional(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();
export type CampBoardSummary = z.infer<typeof campBoardSummarySchema>;

export const campCommentSchema = z
  .object({
    id: cleanText(64),
    authorOwnerId: cleanText(120),
    authorName: cleanText(24),
    text: cleanText(200),
    createdAt: z.iso.datetime(),
  })
  .strict();
export type CampComment = z.infer<typeof campCommentSchema>;

const dataPhotoRegex = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const presetPhotoRegex = /^\/lens-plants\/[a-z0-9._-]+\.(?:jpg|jpeg|png|webp)$/i;
const serverCampPhotoRegex =
  /^\/lens\/camp\/photo\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const campCardPhotoUrlSchema = z.union([
  z.string().regex(serverCampPhotoRegex),
  z.string().regex(presetPhotoRegex),
  z.string().max(6_000_000).regex(dataPhotoRegex),
]);

export const campCardCreatePhotoSchema = z.union([
  z.string().max(6_000_000).regex(dataPhotoRegex, '지원하지 않는 사진 형식이에요.'),
  z.string().regex(presetPhotoRegex),
]);

export const campCardSchema = z
  .object({
    id: cleanText(64),
    classCode: z.string().regex(CAMP_CODE_RE),
    authorOwnerId: cleanText(120),
    authorName: cleanText(24),
    teamName: cleanText(32),
    missionId: cleanText(40),
    speciesKorean: cleanText(100),
    scientificName: z.string().trim().max(140),
    photoUrl: campCardPhotoUrlSchema,
    note: z.string().trim().max(240),
    oneWord: z.string().trim().max(24),
    reactions: z.object({
      sprout: z.number().int().min(0),
      eye: z.number().int().min(0),
      sparkle: z.number().int().min(0),
      heart: z.number().int().min(0),
    }),
    myReactions: z.array(campReactionKeySchema),
    pinned: z.boolean(),
    hidden: z.boolean(),
    comments: z.array(campCommentSchema),
    storageMode: z.enum(['server-camp', 'browser-demo']),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();
export type CampCard = z.infer<typeof campCardSchema>;

export const campBoardResponseSchema = z
  .object({
    board: campBoardSummarySchema,
    cards: z.array(campCardSchema),
  })
  .strict();
export type CampBoardResponse = z.infer<typeof campBoardResponseSchema>;

export const campBoardCreateSchema = z
  .object({
    classCode: z
      .string()
      .transform((s) => normalizeCampCode(s))
      .refine((s) => CAMP_CODE_RE.test(s), '반 코드는 영문·숫자·하이픈(-) 4~16자로 입력해 주세요.'),
    title: cleanText(80),
    location: cleanText(80).default('안성 오흥리 · 자연학습장'),
    template: campTemplateSchema.default('children-play'),
    teams: z.array(cleanText(32)).min(1).max(8).optional(),
    teacherPin: z
      .string()
      .trim()
      .regex(/^\d{4,8}$/, '선생님 PIN은 숫자 4~8자리로 입력해 주세요.'),
  })
  .strict();

const canonicalCardUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const privateSourceMessage = '캠프 백업 식별자에 연락처나 개인정보를 포함할 수 없어요.';
export const campRestoreSourceSchema = z.object({
  classCode: z.string().regex(CAMP_CODE_RE).refine((code) => !containsPersonalContact(code), privateSourceMessage),
  cardId: cleanText(64).refine((id) => canonicalCardUuid.test(id) || !containsPersonalContact(id), privateSourceMessage),
}).strict();
export type CampRestoreSource = z.infer<typeof campRestoreSourceSchema>;

export async function restoredCampCardId(targetClassCode: string, source: CampRestoreSource): Promise<string> {
  const key = JSON.stringify(['camp-backup-v1', normalizeCampCode(targetClassCode), source.classCode, source.cardId]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  const bytes = new Uint8Array(digest, 0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80; // UUIDv8, separate from randomly assigned card IDs.
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export const campCardCreateSchema = z
  .object({
    photo: campCardCreatePhotoSchema,
    restoreSource: campRestoreSourceSchema.optional(),
    teamName: cleanText(32),
    missionId: cleanText(40),
    speciesKorean: cleanText(100),
    scientificName: z.string().trim().max(140).default('Plantae'),
    note: z.string().trim().min(1, '발견한 느낌을 한 줄 적어 주세요.').max(240),
    oneWord: z.string().trim().max(24).default(''),
  })
  .strict();

export const campReactRequestSchema = z
  .object({
    reaction: campReactionKeySchema,
  })
  .strict();

export const campCommentCreateSchema = z
  .object({
    text: cleanText(200),
  })
  .strict();

export const campModerateRequestSchema = z
  .object({
    teacherPin: cleanText(16),
    pinned: z.boolean().optional(),
    hidden: z.boolean().optional(),
  })
  .strict();

export const campTeacherViewRequestSchema = z
  .object({
    teacherPin: cleanText(16),
  })
  .strict();

export const campDeleteRequestSchema = z
  .object({
    teacherPin: z.string().trim().max(16).optional(),
  })
  .strict();

export type PresetCampCardSeed = {
  id: string;
  authorOwnerId: string;
  authorName: string;
  teamName: string;
  missionId: string;
  speciesKorean: string;
  scientificName: string;
  photoUrl: string;
  note: string;
  oneWord: string;
  reactions: Record<CampReactionKey, number>;
  pinned: boolean;
  comments: Array<{ id: string; authorOwnerId: string; authorName: string; text: string; createdAt: string }>;
  createdAt: string;
};

export type PresetCampBoardSeed = {
  classCode: string;
  title: string;
  location: string;
  template: CampTemplateId;
  teams: string[];
  missions: CampMission[];
  teacherPin: string;
  demoTeacherPinHint: string;
  cards: PresetCampCardSeed[];
};

export const PRESET_CAMP_BOARDS: readonly PresetCampBoardSeed[] = [
  {
    classCode: 'NL-KIDS-01',
    title: '오흥리 초등 3·4학년 여름 자연캠프',
    location: '안성 오흥리 자연학습장',
    template: 'children-play',
    teams: [...DEFAULT_CAMP_TEAMS],
    missions: [...CAMP_MISSIONS],
    teacherPin: '2026',
    demoTeacherPinHint: '체험 PIN: 2026',
    cards: [
      {
        id: '11111111-1111-4111-8111-111111111101',
        authorOwnerId: 'preset:teacher-ohheung',
        authorName: '이슬 선생님',
        teamName: '2조 단풍',
        missionId: 'leaf-shape',
        speciesKorean: '단풍나무',
        scientificName: 'Acer palmatum',
        photoUrl: '/lens-plants/maple.jpg',
        note: '별 모양처럼 7갈래로 쫙 뻗은 잎을 찾았어요! 같은 모양이 마주 보고 자라요.',
        oneWord: '#일곱별잎',
        reactions: { sprout: 4, eye: 2, sparkle: 3, heart: 5 },
        pinned: true,
        comments: [
          {
            id: '22222222-2222-4222-8222-222222222101',
            authorOwnerId: 'preset:student-jiho',
            authorName: '지호',
            text: '우리 조 숲길 입구에서도 마주 난 잎을 바로 발견했어요!',
            createdAt: '2026-06-07T01:40:00.000Z',
          },
        ],
        createdAt: '2026-06-07T01:25:00.000Z',
      },
      {
        id: '11111111-1111-4111-8111-111111111102',
        authorOwnerId: 'preset:student-seoyeon',
        authorName: '서연',
        teamName: '3조 민들레',
        missionId: 'nature-sound',
        speciesKorean: '민들레',
        scientificName: 'Taraxacum officinale',
        photoUrl: '/lens-plants/dandelion.jpg',
        note: '산들바람이 불자 둥근 홀씨가 천천히 날아갈 준비를 하고 있었어요.',
        oneWord: '#바람우산',
        reactions: { sprout: 3, eye: 3, sparkle: 2, heart: 4 },
        pinned: false,
        comments: [],
        createdAt: '2026-06-07T01:32:00.000Z',
      },
      {
        id: '11111111-1111-4111-8111-111111111103',
        authorOwnerId: 'preset:student-minjun',
        authorName: '민준',
        teamName: '5조 들꽃',
        missionId: 'leaf-shape',
        speciesKorean: '왕벚나무',
        scientificName: 'Prunus × yedoensis',
        photoUrl: '/lens-plants/cherry.jpg',
        note: '잎자루 끝과 가지가 햇빛 쪽으로 부드럽게 뻗어 있었어요.',
        oneWord: '#봄빛나무',
        reactions: { sprout: 2, eye: 1, sparkle: 2, heart: 3 },
        pinned: false,
        comments: [],
        createdAt: '2026-06-07T01:45:00.000Z',
      },
    ],
  },
  {
    classCode: 'NL-FIELD-01',
    title: '금수원·오흥리 숲길 오감 탐사',
    location: '안성 금수원 뒷산 ~ 오흥리',
    template: 'field-expedition',
    teams: [...DEFAULT_CAMP_TEAMS],
    missions: [...CAMP_MISSIONS],
    teacherPin: '2026',
    demoTeacherPinHint: '체험 PIN: 2026',
    cards: [
      {
        id: '11111111-1111-4111-8111-111111111201',
        authorOwnerId: 'preset:mentor-hana',
        authorName: '하나 멘토',
        teamName: '1조 소나무',
        missionId: 'forest-scent',
        speciesKorean: '소나무',
        scientificName: 'Pinus densiflora',
        photoUrl: '/lens-plants/pine.jpg',
        note: '바늘잎 두 가닥이 한 묶음으로 나고, 붉은 줄기 곁에서 시원한 숲 향이 나요.',
        oneWord: '#두가닥솔향',
        reactions: { sprout: 5, eye: 2, sparkle: 4, heart: 3 },
        pinned: true,
        comments: [],
        createdAt: '2026-05-10T01:15:00.000Z',
      },
      {
        id: '11111111-1111-4111-8111-111111111202',
        authorOwnerId: 'preset:student-yujin',
        authorName: '유진',
        teamName: '4조 참나무',
        missionId: 'bark-soil',
        speciesKorean: '단풍나무',
        scientificName: 'Acer palmatum',
        photoUrl: '/lens-plants/maple.jpg',
        note: '촉촉한 흙길 옆에서 붉은 잎맥이 햇빛에 비쳐 선명하게 보였어요.',
        oneWord: '#숲길잎맥',
        reactions: { sprout: 2, eye: 3, sparkle: 1, heart: 2 },
        pinned: false,
        comments: [],
        createdAt: '2026-05-10T01:30:00.000Z',
      },
    ],
  },
  {
    classCode: 'GREEN-07',
    title: '왜목마을 갯벌·해안 식물 캠프',
    location: '당진 왜목마을 해안 탐사로',
    template: 'field-expedition',
    teams: [...DEFAULT_CAMP_TEAMS],
    missions: [...CAMP_MISSIONS],
    teacherPin: '2026',
    demoTeacherPinHint: '체험 PIN: 2026',
    cards: [
      {
        id: '11111111-1111-4111-8111-111111111301',
        authorOwnerId: 'preset:teacher-coast',
        authorName: '바다 선생님',
        teamName: '1조 소나무',
        missionId: 'coast-water',
        speciesKorean: '해변 소나무(곰솔 곁숲)',
        scientificName: 'Pinus densiflora',
        photoUrl: '/lens-plants/pine.jpg',
        note: '바닷바람을 막아주는 해안 숲의 소나무 줄기와 잎 끝을 비교해 보았어요.',
        oneWord: '#해안방풍림',
        reactions: { sprout: 4, eye: 3, sparkle: 2, heart: 4 },
        pinned: true,
        comments: [],
        createdAt: '2026-06-28T02:10:00.000Z',
      },
      {
        id: '11111111-1111-4111-8111-111111111302',
        authorOwnerId: 'preset:student-dohyun',
        authorName: '도현',
        teamName: '3조 민들레',
        missionId: 'nature-sound',
        speciesKorean: '들풀 민들레',
        scientificName: 'Taraxacum officinale',
        photoUrl: '/lens-plants/dandelion.jpg',
        note: '파도 소리가 들리는 언덕 돌 틈에서도 노란 꽃대가 씩씩하게 서 있어요.',
        oneWord: '#갯벌언덕꽃',
        reactions: { sprout: 2, eye: 2, sparkle: 3, heart: 2 },
        pinned: false,
        comments: [],
        createdAt: '2026-06-28T02:20:00.000Z',
      },
    ],
  },
] as const;

export function findPresetCampBoard(classCode: string): PresetCampBoardSeed | null {
  const code = normalizeCampCode(classCode);
  return PRESET_CAMP_BOARDS.find((b) => b.classCode === code) ?? null;
}
