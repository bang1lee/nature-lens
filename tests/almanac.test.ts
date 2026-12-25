import { describe, it, expect } from 'vitest';
import { actionSchema, validDay, weekStats, editionEntries, isoKorea, type Moment } from '../src/lib/almanac';

const id = '11111111-1111-4111-8111-111111111111';
const stamp = (date: string, i = 1, change: Partial<Moment> = {}): Moment => ({
  id: String(i),
  tree: 'tree1',
  author: 'a',
  date,
  phase: '잎',
  note: '새잎',
  question: '',
  monthly: false,
  annual: false,
  rev: 1,
  ...change,
});

describe('shared yearbook', () => {
  it('uses observed Korean calendar days and clips dates at the year boundary', () => {
    expect(isoKorea(Date.parse('2026-12-31T15:00:00Z'))).toBe('2027-01-01');
    expect(validDay('2024-02-29', '2024-03-01')).toBe(true);
    for (const d of ['2026-02-29', '2024-02-30', '2024-03-02', '2024-13-00', '2024-2-29']) {
      expect(validDay(d, '2024-03-01')).toBe(false);
    }
    const rows = [stamp('2027-12-31'), stamp('2028-01-01', 2)];
    expect(weekStats(rows, '2027').photos).toBe(1);
    expect(weekStats(rows, '2028').weeks).toBe(1);
  });
  it('counts different observers and different trees without filling missing weeks', () => {
    const rows = [
      stamp('2027-04-12'),
      stamp('2027-04-18', 2, { author: 'b' }),
      stamp('2027-04-18', 3, { tree: 'tree2' }),
      stamp('2027-04-26', 4),
      stamp('2027-05-02', 5),
    ];
    expect(weekStats(rows, '2027')).toEqual({ photos: 5, weeks: 2, treeWeeks: 3, people: 2, personWeeks: 3 });
    expect(weekStats(rows, '2027', 'tree1').treeWeeks).toBe(2);
  });
  it('keeps 52 observed weeks distinct from 624 contributions and 12 separate editions', () => {
    const year = Array.from({ length: 52 }, (_, week) =>
      Array.from({ length: 12 }, (_, actor) => {
        const day = new Date(Date.UTC(2025, 0, 6 + week * 7)).toISOString().slice(0, 10);
        return stamp(day, week * 12 + actor, {
          tree: 'tree' + (actor % 4),
          author: 'author' + actor,
          annual: actor % 2 === 0,
          monthly: actor % 3 === 0,
        });
      }),
    ).flat();
    expect(weekStats(year, '2025')).toEqual({
      photos: 624,
      weeks: 52,
      treeWeeks: 208,
      people: 12,
      personWeeks: 624,
    });
    expect(editionEntries(year, '2025')).toHaveLength(312);
    const monthly = Array.from({ length: 12 }, (_, i) =>
      editionEntries(year, '2025-' + String(i + 1).padStart(2, '0')),
    );
    expect(monthly.every((issue) => issue.length >= 16)).toBe(true);
    expect(monthly.flat()).toHaveLength(208);
  });
  it('respects separate consents including when one permission is withdrawn', () => {
    const rows = [
      stamp('2026-01-01'),
      stamp('2026-01-02', 2, { monthly: true }),
      stamp('2026-01-04', 3, { annual: true }),
      stamp('2026-02-01', 4, { monthly: true, annual: true }),
    ];
    expect(editionEntries(rows, '2026-01').map((r) => r.id)).toEqual(['2']);
    expect(editionEntries(rows, '2026').map((r) => r.id)).toEqual(['3', '4']);
    rows[2].annual = false;
    expect(editionEntries(rows, '2026').map((r) => r.id)).toEqual(['4']);
  });
  it('rejects contact data, unsafe claims, implicit consent, unknown fields and client-set ownership', () => {
    const valid = { action: 'create', name: '동네 산책', alias: '산새', subject: '벚나무 1호' };
    expect(actionSchema.safeParse(valid).success).toBe(true);
    for (const change of [
      { alias: ' ' },
      { alias: '010-1234-5678' },
      { name: '숲에서 식용 가능' },
      { alias: 'test@example.com' },
      { owner: true },
      { lat: 1 },
      { name: 'a'.repeat(70) },
    ]) {
      expect(actionSchema.safeParse({ ...valid, ...change }).success).toBe(false);
    }
    const post = {
      action: 'post',
      group: id,
      actor: id,
      id,
      tree: id,
      date: '2024-04-05',
      phase: '꽃',
      note: '첫 꽃',
      question: '',
      photo: 'data:image/jpeg;base64,/9j/AA==',
      safe: true,
      share: true,
      monthly: false,
      annual: false,
    };
    expect(actionSchema.safeParse(post).success).toBe(true);
    for (const change of [
      { share: false },
      { safe: false },
      { annual: undefined },
      { author: id },
      { note: ' ' },
      { date: '3000-06-11' },
      { photo: 'data:image/png;base64,YWJj' },
    ])
      expect(actionSchema.safeParse({ ...post, ...change }).success).toBe(false);
  });
});
