'use client';

import { useState } from 'react';

const weeks = [
  {
    day: 5, label: '첫 사진', title: '갈라진 줄기 아래로 하얀 꽃이 피었다.',
    notes: [['아침 · 이슬', '두 갈래로 나뉜 줄기와 가장 낮은 가지가 한눈에 보이게 찍었어요. 다음에도 이 가지를 찾아주세요.']],
    question: '다음 주에는 어느 가지에 꽃이 가장 많이 남아 있을까요?',
  }, {
    day: 12, label: '두 시선', title: '아래쪽 꽃은 졌는데, 그늘진 가지에는 세 송이가 남았다.',
    notes: [['오전 · 솔이', '아래쪽 가지에는 꽃잎이 거의 없고 연둣빛 잎이 나왔어요.'],
      ['오후 · 여울', '그늘진 위쪽 가지 끝에는 아직 꽃 세 송이가 보여요.']],
    question: '다음 주에도 그늘진 가지에 꽃이 남아 있을까요?',
  }, {
    day: 19, label: '빈 주', title: '이번 주는 빈칸으로 남겨요.',
    notes: [['4월 19일~25일', '관찰 기록이 없어요. 마지막 꽃이 언제 졌는지는 알 수 없어요.']],
    question: '다시 만나는 날, 지난 사진 속 가지에서 무엇이 보이나요?',
  }, {
    day: 26, label: '새잎', title: '같은 가지에 새잎이 펼쳐졌다.',
    notes: [['4월 26일 관찰 · 이슬', '위쪽 가지에 연두색 잎이 빽빽해졌어요.'],
      ['5월 3일에 올린 사진', '사진을 찍은 날을 따라 4월에 실었어요. 5월 첫 주는 다음 관찰을 위해 비워 둡니다.']],
    question: '새잎 사이에 작은 열매가 보이나요?',
  },
];

export function WeekReader() {
  const [index, setIndex] = useState(1);
  const week = weeks[index];
  return <section aria-labelledby="annual-month">
    <div className="annual-line">
      <h2 id="annual-month">2027년 4월</h2>
      <span>시범 4주 중 3주 관찰</span>
    </div>
    <div className="annual-weeks" role="group" aria-label="주별 기록 선택">
      {weeks.map(({day, label}, i) => <button key={day} type="button"
        aria-pressed={i === index} onClick={() => setIndex(i)}>
        {day}일 주 <span>{label}</span>
      </button>)}
    </div>
    <article aria-live="polite" aria-atomic="true">
      <h3>{week.title}</h3>
      <div className="annual-notes">
        {week.notes.map(([by, text]) => <div key={by}><b>{by}</b><p>{text}</p></div>)}
      </div>
      <aside><b>다음 사람에게 남긴 질문</b><p>{week.question}</p></aside>
    </article>
  </section>;
}
