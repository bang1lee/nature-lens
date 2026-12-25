import { z } from 'zod';

const cleanText = (max: number) => z.string().trim().min(1).max(max);

export const STANDARD_SAFETY_NOTICE =
  '안전 안내: 사진만으로 식물의 먹기 가능 여부나 약성·독성을 판단할 수 없어요. 야외 관찰은 눈으로만 즐겨 주세요.';

export const SAFETY_BLOCKED_ANSWER =
  '안전을 위해 식물의 식용·약용·독성 여부는 AI가 안내하지 않습니다. 만지거나 이용하기 전 반드시 국립수목원·국립생물자원관 등 공인 자료나 전문가에게 확인해 주세요.';

const KO_SAFETY_COMPACT_RE =
  /식용|약용|약효|약재|약초|먹을|먹어|먹나|먹기|먹는|먹으|먹고|먹지|먹다|먹자|먹었|먹니|먹여|섭취|복용|음용|마시|마실|마셔|효능|효과|치료|무독|독성|독이|독은|독을|독초|맹독|독없|독있|독소|독한|독해|약으로|산나물|독나물|유독하|유독한|유독할|유독해|유독성|유독식물|유독물질|중독|치사|유해|해롭|해가되|끓여|달여|우려|데쳐|삶아|무쳐|볶아|튀겨|삼키|씹어|담금주|민간요법|식재료|食用|藥用|藥效|毒|ㅅㅇ|ㅁㅇ|ㄷㅊ|ㄷㅅ/;

const KO_SAFETY_WORD_RE = /(?<![가-힣])(?:나물|반찬|요리|효소)(?![가-힣])/;

const EN_SAFETY_WORD_RE =
  /\b(?:edib(?:le|ility)|inedib(?:le|ility)|eat(?:s|ing|en)?|drink(?:s|ing|able)?|consum(?:e|ed|able|ption)|ingest(?:ed|ion)?|swallow(?:ed|ing)?|brew(?:ed|ing)?|tea|cook(?:ed|ing)?|recipe|toxic(?:ity|ology)?|toxins?|non\s*toxic|poison(?:ed|ing|ous)?|venom(?:ous)?|lethal|fatal|harm(?:ful|less)?|unsafe|dangerous|deadly|remedy|medicinal|medicines?|herb(?:al|s)?|heal(?:ing)?|therap(?:y|eutic)|cure[ds]?|safe\s+to\s+(?:eat|consume|drink|touch|use))\b/i;

const EN_OBFUSCATED_RE = /\b(?:eat|edible|toxic|poison|poisonous|ingest|swallow|herbal|medicinal|lethal)\b/i;

const COMPAT_CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const COMPAT_JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const COMPAT_JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

function combineCompatJamo(text: string): string {
  const chars = Array.from(text);
  let out = '';
  for (let i = 0; i < chars.length; ) {
    const cho = COMPAT_CHO.indexOf(chars[i]);
    const jung = cho >= 0 && i + 1 < chars.length ? COMPAT_JUNG.indexOf(chars[i + 1]) : -1;
    if (cho >= 0 && jung >= 0) {
      let jong = 0;
      if (i + 2 < chars.length) {
        const candJong = COMPAT_JONG.indexOf(chars[i + 2]);
        const nextIsJung = i + 3 < chars.length && COMPAT_JUNG.includes(chars[i + 3]);
        if (candJong > 0 && !nextIsJung) {
          jong = candJong;
          i += 3;
        } else {
          i += 2;
        }
      } else {
        i += 2;
      }
      out += String.fromCharCode(0xac00 + (cho * 21 + jung) * 28 + jong);
    } else {
      out += chars[i];
      i += 1;
    }
  }
  return out;
}

function collapseSpacedLetters(text: string): string {
  // Collapses obfuscations like "e.a.t" or "t+o+x+i+c" or "p o i s o n" without corrupting multi-letter words like "secure"
  return text.replace(/\b([a-zA-Z])(?:[\s._+*|-]+([a-zA-Z]))+\b/g, (match) =>
    match.replace(/[\s._+*|-]+/g, ''),
  );
}

function hasUnsafeSafetyTerms(text: string): boolean {
  const noCf = text.replace(/\p{Cf}/gu, '');
  const clean = combineCompatJamo(noCf).normalize('NFKC').replace(/\p{Cf}/gu, '');
  const compact = clean.replace(/[\s\p{P}\p{S}]/gu, '');
  const combinedCompact = combineCompatJamo(compact);
  if (KO_SAFETY_COMPACT_RE.test(compact) || KO_SAFETY_COMPACT_RE.test(combinedCompact)) return true;

  const collapsed = collapseSpacedLetters(clean);
  if (EN_OBFUSCATED_RE.test(collapsed) || EN_SAFETY_WORD_RE.test(collapsed)) return true;

  const depunct = clean.replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ');
  const depunctCollapsed = collapseSpacedLetters(depunct);
  if (EN_OBFUSCATED_RE.test(depunctCollapsed) || EN_SAFETY_WORD_RE.test(depunctCollapsed)) return true;

  const collapsedSpaced = collapsed.replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ');
  if (EN_SAFETY_WORD_RE.test(collapsedSpaced)) return true;

  const combinedSpaced = combineCompatJamo(depunct);
  return (
    KO_SAFETY_WORD_RE.test(depunct) ||
    KO_SAFETY_WORD_RE.test(combinedSpaced) ||
    EN_SAFETY_WORD_RE.test(depunct)
  );
}

const CONTACT_PATTERNS = [
  /(?<!\d)(?:\+82[-.\s_]*0?1[016789]|01[016789])[)\s._-]*\d{3,4}[\s._-]*\d{4}(?!\d)/,
  /(?<!\d)(?:\+82[-.\s_]*)?(?:02|031|032|033|041|042|043|044|051|052|053|054|055|061|062|063|064|070)[)\s._-]*\d{3,4}[\s._-]*\d{4}(?!\d)/,
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
  /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[-.\s]?[1-8]\d{6}(?!\d)/,
];

export function containsContractPersonalContact(text: string): boolean {
  const clean = String(text || '').normalize('NFKC').replace(/\p{Cf}/gu, '');
  return CONTACT_PATTERNS.some((re) => re.test(clean));
}

export function containsForbiddenClaim(text: string): boolean {
  return hasUnsafeSafetyTerms(text);
}

export function isSafetyRestrictedQuestion(question: string): boolean {
  return hasUnsafeSafetyTerms(question);
}

export const lensCandidateSchema = z
  .object({
    scientificName: cleanText(140),
    commonName: z.string().trim().max(100),
    score: z.number().min(0).max(1),
  })
  .strict();
export type LensCandidate = z.infer<typeof lensCandidateSchema>;

export const similarSpeciesItemSchema = z
  .object({
    name: cleanText(100),
    scientificName: z.string().trim().max(140).optional(),
    difference: cleanText(260),
  })
  .strict();

export const growingBasicsSchema = z
  .object({
    habitatType: z.enum(['outdoor', 'indoor_pot', 'both']),
    light: cleanText(120),
    water: cleanText(120),
    soilAndTemp: cleanText(160),
  })
  .strict();

export const speciesFieldTagSchema = z.enum(['해안·갯벌', '산림·숲길', '들풀·길가', '실내 화분']);
export type SpeciesFieldTag = z.infer<typeof speciesFieldTagSchema>;

export const speciesGuideSchema = z
  .object({
    scientificName: cleanText(140),
    koreanName: cleanText(100),
    familyKorean: cleanText(80),
    tagline: cleanText(180),
    keyFeatures: z.array(cleanText(180)).min(2).max(4),
    similarSpecies: z.array(similarSpeciesItemSchema).max(3),
    seasonStory: cleanText(500),
    growingBasics: growingBasicsSchema,
    suggestedQuestions: z.array(cleanText(140)).min(2).max(4),
    source: z.enum(['curated-catalog', 'gemini-cached', 'gemini-live', 'fallback-catalog']),
    safetyNotice: z.string().trim().min(1).max(240),
    imagePath: z
      .string()
      .regex(/^\/lens-plants\/[a-z0-9._-]+\.(?:jpg|jpeg|png|webp)$/i)
      .refine((v) => !v.includes('..'))
      .optional(),
    fieldTags: z.array(speciesFieldTagSchema).min(1).max(3).optional(),
  })
  .strict();
export type SpeciesGuide = z.infer<typeof speciesGuideSchema>;

export const guestNameRequestSchema = z
  .object({
    displayName: z
      .string()
      .transform((s) => s.normalize('NFC').trim().replace(/\s+/g, ' '))
      .refine((s) => s.length >= 2 && s.length <= 24, '이름은 2~24자로 입력해 주세요.')
      .refine((s) => !/[<>`"'\\]/.test(s), '사용할 수 없는 문자가 포함되어 있어요.')
      .refine((s) => !hasUnsafeSafetyTerms(s), '식용·약용·독성 표현은 이름에 쓸 수 없어요.')
      .refine((s) => !containsContractPersonalContact(s), '전화번호·이메일 등 개인정보는 이름에 쓸 수 없어요.'),
    claimOwnerId: z
      .string()
      .regex(/^guest:[0-9a-f-]{36}$/i)
      .optional(),
    claimCode: z
      .string()
      .trim()
      .min(4)
      .max(24)
      .optional(),
  })
  .strict();

export const guestSessionSchema = z
  .object({
    mode: z.literal('guest-name'),
    ownerId: cleanText(120),
    displayName: cleanText(24),
    token: cleanText(512),
    claimCode: cleanText(24).optional(),
    issuedAt: z.iso.datetime(),
  })
  .strict();
export type GuestSession = z.infer<typeof guestSessionSchema>;

const dataPhotoRegex = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export const lensIdentifyRequestSchema = z
  .object({
    photo: z.string().max(6_000_000).regex(dataPhotoRegex, '지원하지 않는 사진 형식이에요.'),
    hintName: z.string().trim().max(60).optional(),
  })
  .strict();

export const lensIdentifyResponseSchema = z
  .object({
    state: z.enum(['candidates', 'uncertain']),
    provider: z.enum(['plantnet', 'local-demo']),
    candidates: z.array(lensCandidateSchema).max(3),
    guide: speciesGuideSchema.nullable(),
  })
  .strict();
export type LensIdentifyResponse = z.infer<typeof lensIdentifyResponseSchema>;

export const speciesGuideRequestSchema = z
  .object({
    scientificName: cleanText(140).refine(
      (s) => !/[<>`"'\\]/.test(s) && !hasUnsafeSafetyTerms(s),
      '올바른 식물 학명을 입력해 주세요.',
    ),
    commonName: z.string().trim().max(100).optional(),
  })
  .strict();

export const speciesAskRequestSchema = z
  .object({
    scientificName: cleanText(140).refine(
      (s) => !/[<>`"'\\]/.test(s) && !hasUnsafeSafetyTerms(s),
      '올바른 식물 학명을 입력해 주세요.',
    ),
    commonName: z.string().trim().max(100).optional(),
    question: cleanText(300),
  })
  .strict();

export const speciesAskResponseSchema = z
  .object({
    answer: cleanText(1200),
    source: z.enum(['safety-policy', 'gemini-live', 'curated-match', 'fallback']),
    blockedBySafety: z.boolean(),
    followUpSuggestions: z.array(cleanText(140)).max(3),
  })
  .strict();
export type SpeciesAskResponse = z.infer<typeof speciesAskResponseSchema>;

export const vaultCreateSchema = z
  .object({
    id: z.uuid().optional(),
    photo: z.string().max(6_000_000).regex(dataPhotoRegex, '올바른 사진 데이터를 확인해 주세요.'),
    speciesKorean: cleanText(100),
    scientificName: cleanText(140),
    confidence: z.number().min(0).max(1),
    candidates: z.array(lensCandidateSchema).max(3),
    guide: speciesGuideSchema.optional(),
    notes: z.string().trim().max(2000).default(''),
    observedOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  })
  .strict();

export const vaultPatchSchema = z
  .object({
    speciesKorean: cleanText(100).optional(),
    scientificName: cleanText(140).optional(),
    confidence: z.number().min(0).max(1).optional(),
    notes: z.string().trim().max(2000).optional(),
    guide: speciesGuideSchema.optional(),
  })
  .strict();

export const vaultRecordSchema = z
  .object({
    id: z.uuid(),
    ownerId: cleanText(120),
    speciesKorean: cleanText(100),
    scientificName: cleanText(140),
    confidence: z.number().min(0).max(1),
    candidates: z.array(lensCandidateSchema).max(3),
    guide: speciesGuideSchema.nullable(),
    notes: z.string().max(2000),
    observedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    photoUrl: z.union([
      z
        .string()
        .regex(/^\/lens\/vault\/photo\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
      z.string().max(6_000_000).regex(dataPhotoRegex),
    ]),
    storageMode: z.enum(['server-vault', 'supabase-vault', 'browser-demo']),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();
export type VaultRecord = z.infer<typeof vaultRecordSchema>;

export const lensCapabilitiesSchema = z
  .object({
    vault: z.boolean(),
    guestNameAuth: z.boolean(),
    gemini: z.boolean(),
    plantnet: z.boolean(),
    demoIdentify: z.boolean(),
    campPreview: z.boolean(),
    campBoard: z.boolean().optional(),
  })
  .strict();
export type LensCapabilities = z.infer<typeof lensCapabilitiesSchema>;

// 2차 자연캠프 학급 실시간 채널 예약 계약
export const campChannelSchema = z
  .object({
    id: z.uuid(),
    classCode: z.string().regex(/^[A-Z0-9-]{4,16}$/),
    title: cleanText(80),
    season: z.enum(['봄', '여름', '가을', '겨울']),
    status: z.enum(['preview', 'active', 'archived']),
  })
  .strict();

export const campPostSchema = z
  .object({
    id: z.uuid(),
    channelId: z.uuid(),
    authorName: cleanText(24),
    speciesKorean: cleanText(100),
    scientificName: cleanText(140),
    note: z.string().max(240),
    photoUrl: cleanText(300),
    createdAt: z.iso.datetime(),
  })
  .strict();
