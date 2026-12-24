'use client';

import { useState } from 'react';
import type { Observation } from '@/lib/domain';
import { annualSubjects, mondayOf } from '@/lib/yearbook';
import './private-year.css';

type Props = {
  year: string;
  records: Observation[];
  onOpen?: (record: Observation) => void;
};

export default function PrivateYear(props: Props) {
  const [open, setOpen] = useState(false);
  return <div className="private-year">
    {props.year && <details onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>{props.year}년 내 관찰 달력</summary>
      {open && <Calendar {...props} />}
    </details>}
    <a href={(process.env.NEXT_PUBLIC_BASE_PATH || '') + '/yearbook/'}>
      함께 만드는 한 해 도감 · 예시 보기 <span aria-hidden="true">→</span>
    </a>
  </div>;
}

function Calendar({ year, records, onOpen }: Props) {
  const [selected, setSelected] = useState('');
  const [month, setMonth] = useState<number>();
  const subjects = annualSubjects(records, year);
  const subject = subjects.find(item => item.key === selected) || subjects[0];
  if (!subject) return <p>저장한 관찰이 없어요. 위에서 도감 월을 바꾸면 다른 해도 볼 수 있어요.</p>;
  const current = month ?? Number(subject.entries[subject.entries.length - 1].date.slice(5, 7)) - 1;
  const seen = subject.months[current];
  return <div>
    <p>이 브라우저에 저장한 내 사진만 보여요. 같은 대상으로 연결한 기록을 월요일부터 일요일까지 한 주로 셉니다.</p>
    <label>관찰 대상
      <select value={subject.key} onChange={event => { setSelected(event.target.value); setMonth(undefined); }}>
        {subjects.map(({key, entries}, i) => <option key={key} value={key}>
          {i + 1}. {entries[0].title} · {entries[0].date}
        </option>)}
      </select>
    </label>
    <p role="status">{year}년 중 {subject.weeks.length}주 관찰 · 사진 {subject.entries.length}장</p>
    <div className="private-months" role="group" aria-label="사진을 볼 달">
      {subject.months.map((entries, i) => <button key={i} type="button" aria-pressed={current === i}
        onClick={() => setMonth(i)}>{i + 1}월 <span>{entries.length ? entries.length + '장' : '없음'}</span></button>)}
    </div>
    <h3>{current + 1}월의 관찰</h3>
    {!seen.length && <p>이달에 남긴 사진이 없어요.</p>}
    {seen.map((record, i) => <div key={record.id}>
      {(!i || mondayOf(seen[i-1].date) !== mondayOf(record.date)) &&
        <strong>{mondayOf(record.date)} 시작 주</strong>}
      <div className="private-sighting">
        <img src={record.photo} alt={record.title} loading="lazy" width="64" height="64" />
        <div>{record.date} · {record.title}
          {onOpen && <button type="button" className="m-text" onClick={() => onOpen(record)}>
            {record.date} 기록 열기
          </button>}
        </div>
      </div>
    </div>)}
  </div>;
}
