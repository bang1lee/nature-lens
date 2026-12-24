import { describe, expect, it } from 'vitest';
import { annualSubjects, mondayOf } from '../src/lib/yearbook';

const row = (id: string, date: string, specimenId?: string, demo = false) =>
  ({ id, date, specimenId, demo, title: '동네 벚나무', updatedAt: '2028-01-20', photo: 'private' });

describe('calendar-year observation journal', () => {
  it('keeps two photos in a single week, a real gap, and the original day of a late upload', () => {
    const rows = [row('d','2027-04-26','a'), row('b','2027-04-12','a'),
      row('a','2027-04-05'), row('c','2027-04-18','a')];
    const [tree] = annualSubjects(rows, '2027');
    expect(tree.weeks).toEqual(['2027-04-05','2027-04-12','2027-04-26']);
    expect(tree.months).toHaveLength(12);
    expect(tree.months[3].map(r => r.id)).toEqual(['a','b','c','d']);
    expect(tree.months[4]).toEqual([]);
    expect(rows[0].id).toBe('d');
  });

  it('separates identical names and excludes examples, even with no original record', () => {
    const trees = annualSubjects([row('a','2027-03-02','missing'), row('c','2027-03-16','missing'),
      row('b','2027-03-02'), row('demo','2027-04-04','missing',true)], '2027');
    expect(trees).toHaveLength(2);
    expect(trees.find(t=>t.key==='missing')?.weeks).toHaveLength(2);
    expect(annualSubjects([row('demo','2027-04-04',undefined,true)],'2027')).toEqual([]);
  });

  it('clips the year at the observed date and counts weeks spanning two months once', () => {
    const rows = ['2027-04-30','2027-05-02','2027-12-31','2028-01-01','2028-02-29']
      .map(date => row(date, date, 'one'));
    expect(annualSubjects(rows,'2027')[0].weeks).toEqual(['2027-04-26','2027-12-27']);
    expect(annualSubjects(rows,'2028')[0].weeks).toEqual(['2027-12-27','2028-02-28']);
    expect(mondayOf('2027-05-03')).toBe('2027-05-03');
    expect(mondayOf('2027-05-02')).toBe('2027-04-26');
  });
});
