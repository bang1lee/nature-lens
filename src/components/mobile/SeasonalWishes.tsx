'use client';
import ToggleButton from '../ToggleButton';
import { useEffect, useState } from 'react';
import type { Observation, SeasonalWish as Wish } from '@/lib/domain';
import { seasonForMonth } from '@/lib/field-notes';
import { koreanFieldStories } from '@/lib/korean-field-stories';
import './field-notes.css';

import { readWishes, changeWishes, wishStorageKey } from '@/lib/seasonal-wishes';
const monthsBySeason = {
  봄: [3, 4, 5], 여름: [6, 7, 8], 가을: [9, 10, 11], 겨울: [12, 1, 2],
};
type Season = keyof typeof monthsBySeason;
const calendar = koreanFieldStories.flatMap((item) => (item.seasons ?? []).flatMap((entry) => {
  const range = /^(\d+)(?:–(\d+))?월$/.exec(entry.label);
  if (!range || !item.koreanName) return [];
  return [{
    name: item.koreanName, scientificName: item.scientificName, source: item.sources[0],
    from: Number(range[1]), to: Number(range[2] ?? range[1]), ...entry,
  }];
}));

export default function SeasonalWishes({ records, onOpen }: {
  records: Observation[]; onOpen: (record: Observation) => void;
}) {
  const [wishes, setWishes] = useState<Wish[]>([]);
  const [wish, setWish] = useState('');
  const [message, setMessage] = useState('');
  const [season, setSeason] = useState<Season>('봄');
  const [month, setMonth] = useState(0);
  const [linking, setLinking] = useState('');
  useEffect(() => {
    const current = new Date().getMonth() + 1;
    setSeason(seasonForMonth(current));
    setMonth(current);
    function load() {
      try { setWishes(readWishes()); }
      catch { setMessage('찾고 싶은 식물 목록을 불러오지 못했어요.'); }
    }
    function sync(event: StorageEvent) { if (!event.key || event.key === wishStorageKey) load(); }
    load();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  async function update(change: (saved: Wish[]) => Wish[]) {
    try {
      const next = await changeWishes(change);
      setWishes(next);
      setMessage('');
      return true;
    } catch {
      setMessage('미션을 저장하지 못했어요. 기기 저장소를 확인해 주세요.');
      return false;
    }
  }
  function add(name: string) {
    return update((saved) => saved.some((w) => w.name === name && w.season === season) ? saved :
      [...saved, { id: crypto.randomUUID(), name, season, done: false }]);
  }
  async function setProgress(id: string, done: boolean, recordId?: string) {
    if (await update((saved) => saved.map((w) => w.id === id ? { ...w, done, recordId } : w))) setLinking('');
  }
  const months = month ? [month] : monthsBySeason[season];
  const suggestions = calendar.filter((entry) => months.some((m) => m >= entry.from && m <= entry.to));
  const personalRecords = records.filter((r) => !r.demo);
  return (
    <section className="m-field-notes m-seasonal-wishes" aria-label="계절 미션">
      <h2>계절에 찾고 싶은 식물</h2>
      <label>계절
        <select value={season} onChange={(e) => { setSeason(e.target.value as Season); setMonth(0); }}>
          {Object.keys(monthsBySeason).map((s) => <option key={s}>{s}</option>)}
        </select>
      </label>
      <div className="m-mission-planner">
        <form onSubmit={async (e) => {
          e.preventDefault();
          if (wish.trim() && await add(wish.trim())) setWish('');
        }}>
          <label>찾고 싶은 식물
            <input value={wish} onChange={(e) => setWish(e.target.value)} maxLength={100} placeholder="예: 봄꽃" />
          </label>
          <button type="submit" disabled={!wish.trim()}>미션 추가</button>
        </form>
      </div>
      <h3>{month ? `${month}월` : season}의 관찰 달력</h3>
      <label>관찰 시기
        <select value={month} onChange={(e) => setMonth(Number(e.target.value))}>
          <option value={0}>{season} 전체</option>
          {monthsBySeason[season].map((m) => <option key={m} value={m}>{m}월</option>)}
        </select>
      </label>
      <p>산림청 자료에 기록된 시기예요. 지역과 날씨에 따라 달라질 수 있어요.</p>
      <ul className="m-season-events">
        {suggestions.map((entry) => {
          const added = wishes.some((w) => w.name === entry.name && w.season === season);
          return <li key={entry.scientificName}>
            <div><strong>{entry.name}</strong> <i lang="la">{entry.scientificName}</i>
              <p>{entry.label} · {entry.observation}</p>
              <a href={entry.source.url} target="_blank" rel="noreferrer">{entry.source.title} ↗</a>
            </div>
            <button type="button" disabled={added} aria-label={`${entry.name} ${added ? '추가됨' : '미션에 추가'}`} onClick={() => add(entry.name)}>
              {added ? '추가됨' : '미션에 추가'}
            </button>
          </li>;
        })}
      </ul>
      {!suggestions.length && <p>이 시기에 등록된 관찰 자료가 아직 없어요. 다른 달도 살펴보세요.</p>}
      {message && <p role="status">{message}</p>}
      {wishes.length > 0 && <h3>내 미션</h3>}
      <ul className="m-saved-missions">
        {wishes.map((item) => {
          const linked = personalRecords.find((r) => r.id === item.recordId);
          return <li key={item.id}>
            <ToggleButton pressed={item.done} onPressedChange={pressed => setProgress(item.id, pressed)}>{item.season} · {item.name}</ToggleButton>
            <div className="m-field-actions">
              {linked && <button type="button" onClick={() => onOpen(linked)}>연결한 기록 보기</button>}
              {personalRecords.length > 0 && <button type="button" aria-expanded={linking === item.id}
                onClick={() => setLinking(linking === item.id ? '' : item.id)}>{linked ? '기록 변경' : '관찰 기록 연결'}</button>}
              <button type="button" aria-label={`${item.name} 미션 삭제`} onClick={() => update((saved) => saved.filter((w) => w.id !== item.id))}>삭제</button>
            </div>
            {item.recordId && !linked && <p>연결했던 기록이 이 기기에 없어요.</p>}
            {linking === item.id && <label>이 미션을 완료한 관찰
              <select value={linked?.id ?? ''} onChange={(e) => setProgress(item.id, true, e.target.value)}>
                <option disabled value="">기록 선택</option>
                {personalRecords.map((r) => <option key={r.id} value={r.id}>{r.date} · {r.title}</option>)}
              </select>
            </label>}
          </li>;
        })}
      </ul>
    </section>
  );
}
