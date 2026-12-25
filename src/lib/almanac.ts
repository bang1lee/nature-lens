import { z } from 'zod';
import { containsContractPersonalContact, containsForbiddenClaim } from './lens/contract';
import { mondayOf } from './yearbook';

export const DAYS = 86_400_000;
export const INVITE_LIFETIME = 7 * DAYS;
export const PHOTO_LIMIT = 375 * 1024;
export const phases = [
  '겨울눈',
  '잎',
  '꽃',
  '열매',
  '빛깔',
  '동물',
  '변화 없음',
  '잘 모르겠어요',
  '기타',
] as const;
export type Phase = (typeof phases)[number];
export type Moment = {
  id: string;
  tree: string;
  author: string;
  date: string;
  phase: Phase;
  note: string;
  question: string;
  monthly: boolean;
  annual: boolean;
  rev: number;
};
export type Subject = { id: string; name: string; hint: string };
export type Member = { id: string; alias: string; owner: boolean };
export type Club = { id: string; name: string; actor: string; owner: boolean; alias: string };
export type Community = {
  groups: Club[];
  active: null | {
    info: Club;
    subjects: Subject[];
    members: Member[];
    entries: Moment[];
    invitation?: { code: string; expires: number };
  };
};

export function isoKorea(ms = Date.now()) {
  return new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
}
export function validDay(day: string, today = isoKorea()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '1900-01-01' || day > today) return false;
  const value = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(value) && new Date(value).toISOString().slice(0, 10) === day;
}
export function weekStats(rows: readonly Moment[], year: string, tree?: string) {
  const filtered = rows.filter((r) => r.date.startsWith(year + '-') && (!tree || tree === r.tree));
  const weeks = new Set<string>(),
    trees = new Set<string>(),
    people = new Set<string>(),
    participants = new Set<string>();
  for (const r of filtered) {
    const key = mondayOf(r.date);
    weeks.add(key);
    trees.add(r.tree + '@' + key);
    people.add(r.author);
    participants.add(r.author + '@' + key);
  }
  return {
    photos: filtered.length,
    weeks: weeks.size,
    treeWeeks: trees.size,
    people: people.size,
    personWeeks: participants.size,
  };
}
export function editionEntries(rows: readonly Moment[], period: string) {
  if (!/^\d{4}(-(?:0[1-9]|1[0-2]))?$/.test(period)) return [];
  return rows
    .filter((r) => r.date.startsWith(period + '-') && (period.length === 4 ? r.annual : r.monthly))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

export function checkWords(value: string) {
  const s = value.normalize('NFKC').replace(/\p{Cf}/gu, '');
  if (
    containsContractPersonalContact(s) ||
    /(?:https?:\/\/|www\.|(?:^|\s)@[A-Za-z0-9_.]{2,}|\d{2}\.\d{4,}\s*[, ]\s*\d{2,3}\.\d{4,})/i.test(s)
  )
    return '연락처, 링크와 정확한 위치를 빼 주세요.';
  if (containsForbiddenClaim(s)) return '먹거나 약으로 사용하는 방법은 기록할 수 없어요.';
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s)) return '입력한 내용을 다시 확인해 주세요.';
  return '';
}
const words = (limit: number, required = true) =>
  z
    .string()
    .normalize('NFC')
    .trim()
    .min(required ? 1 : 0)
    .max(limit)
    .superRefine((s, ctx) => {
      const message = checkWords(s);
      if (message) ctx.addIssue({ code: 'custom', message });
    });
const alias = words(16);
const name = words(36);
const id = z.uuid();
const token = z.string().regex(/^[a-f0-9]{48}$/);
const room = { group: id, actor: id };
const permissions = { monthly: z.boolean(), annual: z.boolean() };
const record = {
  tree: id,
  date: z.string().refine((day) => validDay(day)),
  phase: z.enum(phases),
  note: words(240),
  question: words(120, false),
};
export const actionSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('create'), name, alias, subject: words(36) }),
  z.strictObject({ action: z.literal('preview'), code: token }),
  z.strictObject({ action: z.literal('join'), code: token, alias }),
  z.strictObject({ action: z.literal('restore'), code: token }),
  z.strictObject({ action: z.literal('recovery'), ...room }),
  z.strictObject({ action: z.literal('invite'), ...room, enable: z.boolean() }),
  z.strictObject({ action: z.literal('addSubject'), ...room, name, hint: words(96, false) }),
  z.strictObject({
    action: z.literal('post'),
    ...room,
    ...record,
    ...permissions,
    id,
    share: z.literal(true),
    safe: z.literal(true),
    photo: z
      .string()
      .max((PHOTO_LIMIT * 4) / 3 + 23)
      .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/),
  }),
  z.strictObject({
    action: z.literal('rights'),
    ...room,
    ...permissions,
    id,
    rev: z.number().int().positive(),
  }),
  z.strictObject({ action: z.literal('withdraw'), ...room, id }),
  z.strictObject({ action: z.literal('remove'), ...room, id }),
  z.strictObject({ action: z.literal('leave'), ...room }),
  z.strictObject({ action: z.literal('close'), ...room }),
]);
export type BookAction = z.infer<typeof actionSchema>;
export type Reply = { group?: string; code?: string; name?: string; id?: string; member?: boolean };

export function parseInvite(value: string) {
  const trimmed = value.trim();
  const code = trimmed.includes('#join=') ? trimmed.slice(trimmed.indexOf('#join=') + 6) : trimmed;
  return token.safeParse(code).success ? code : '';
}
