import type { Observation } from './domain';

type Entry = Pick<Observation, 'id' | 'specimenId' | 'date' | 'demo'>;

// Observation.date is already a validated local calendar day. Do calendar
// arithmetic in UTC so the reader's timezone cannot move a Sunday to Monday.
export function mondayOf(day: string): string {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}

export function annualSubjects<T extends Entry>(records: readonly T[], year: string) {
  const groups = new Map<string, T[]>();
  for (const item of records) {
    if (item.demo || !item.date.startsWith(year + '-')) continue;
    const key = item.specimenId || item.id;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return Array.from(groups, ([key, entries]) => {
    entries.sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    const weeks = new Set<string>();
    const months = Array.from({length: 12}, (): T[] => []);
    for (const entry of entries) {
      weeks.add(mondayOf(entry.date));
      months[Number(entry.date.slice(5,7)) - 1].push(entry);
    }
    return { key, entries, months, weeks: [...weeks] };
  });
}
