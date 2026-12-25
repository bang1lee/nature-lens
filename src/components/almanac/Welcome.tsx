'use client';
import { useState } from 'react';
import { Camera, Users, ArrowUpRight, ArrowRight, NotebookPen, BookOpen } from 'lucide-react';
import type { Controls } from './common';

const seasons = [
  ['봄', 'cherry', '벚나무', '어느 가지에서 첫 꽃이 피었나요?'],
  ['여름', 'moss', '이끼', '비가 오기 전과 후, 색이 어떻게 달라졌나요?'],
  ['가을', 'maple', '단풍나무', '어떤 잎이 가장 먼저 붉어졌나요?'],
  ['겨울', 'pine', '소나무', '가지 끝의 겨울눈이 얼마나 자랐나요?'],
];
export function Welcome({ show }: Pick<Controls, 'show'>) {
  const [season, setSeason] = useState(0);
  const [when, file, label, question] = seasons[season];
  return (
    <section className="yb-welcome" aria-labelledby="yb-main-title">
      <div className="yb-intro">
        <p className="yb-imprint">
          <NotebookPen size={19} aria-hidden="true" />한 해 도감
        </p>
        <h1 id="yb-main-title">
          매주 한 장,
          <br />
          우리 동네의 사계절
        </h1>
        <p>
          같은 나무를 다시 만나 사진과 한 줄을 남겨요. 이웃의 관찰이 모이면 한 해의 변화를 담은 도감이 됩니다.
        </p>
        <div className="yb-actions">
          <button className="yb-action" onClick={() => show({ kind: 'capture', room: false })}>
            <Camera size={19} aria-hidden="true" />첫 관찰 남기기
          </button>
          <button className="yb-secondary" onClick={() => show({ kind: 'create' })}>
            <Users size={19} aria-hidden="true" />
            모임 만들기
          </button>
        </div>
        <p className="yb-small">사진은 이 기기에 먼저 저장돼요. 직접 고른 사진만 모임에 보냅니다.</p>
      </div>
      <figure className="yb-season">
        <div className="yb-frame">
          <img
            key={file}
            src={file === 'moss' ? '/community/moss.jpg' : '/lens-plants/' + file + '.jpg'}
            alt={when + '의 ' + label + ' 예시 이미지'}
            width="720"
            height="540"
            fetchPriority="high"
          />
          <span>
            {when} · {label} 예시
          </span>
          <p aria-live="polite">{question}</p>
        </div>
        <figcaption>
          <span>계절별 관찰 질문</span>
          <div role="group" aria-label="계절별 관찰 질문">
            {seasons.map(([name], i) => (
              <button key={name} aria-pressed={i === season} onClick={() => setSeason(i)}>
                {name}
              </button>
            ))}
          </div>
        </figcaption>
      </figure>
      <div className="yb-doors">
        <a href="/yearbook/">
          <BookOpen size={24} aria-hidden="true" />
          <span>
            <strong>벚나무 한 그루의 4월</strong>
            <small>세 사람이 함께 쓴 도감 예시 읽기</small>
          </span>
          <ArrowUpRight aria-hidden="true" size={21} />
        </a>
        <button onClick={() => show({ kind: 'restore' })}>
          <Users size={24} aria-hidden="true" />
          <span>
            <strong>기기 바꾸기</strong>
            <small>연결 코드로 내 모임 이어가기</small>
          </span>
          <ArrowRight aria-hidden="true" size={21} />
        </button>
      </div>
    </section>
  );
}
