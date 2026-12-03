'use client';

import { useState } from 'react';
import { Radio, Sparkles, Users } from 'lucide-react';
import type { ActiveLensSession } from '@/lib/lens/session';

type Props = {
  session: ActiveLensSession | null;
  onOpenAccount: () => void;
};

const PRESET_CODES = ['NL-CAMP-01', 'GREEN-07', 'OAK-03'] as const;

const SAMPLE_CAMP_FEED = [
  {
    id: 'sample-1',
    author: '지호',
    species: '단풍나무',
    scientific: 'Acer palmatum',
    note: '잎 끝이 7갈래로 갈라지고 마주 난 것을 찾았어요.',
    time: '예시 · 3분 전',
  },
  {
    id: 'sample-2',
    author: '서연',
    species: '소나무',
    scientific: 'Pinus densiflora',
    note: '솔방울 옆에 새 바늘잎 두 가닥이 나란히 있어요.',
    time: '예시 · 8분 전',
  },
  {
    id: 'sample-3',
    author: '선생님',
    species: '무궁화',
    scientific: 'Hibiscus syriacus',
    note: '꽃 가운데 붉은 단심과 긴 수술대 모양을 함께 관찰해 보세요.',
    time: '예시 · 14분 전',
  },
];

export default function CampPreviewView({ session, onOpenAccount }: Props) {
  const [classCode, setClassCode] = useState('NL-CAMP-01');
  const normalizedCode =
    classCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 16) || 'NL-CAMP-01';

  return (
    <section className="nl2-camp" aria-labelledby="nl2-camp-title">
      <div className="nl2-camp-hero">
        <span className="nl2-camp-badge">
          <Radio size={13} aria-hidden="true" /> 2차 업데이트 예정 · 학급 채널 설계 연결됨
        </span>
        <h1 id="nl2-camp-title">뉴리프 자연캠프 학급 채널</h1>
        <p>
          아이들이 반 코드와 이름만으로 입장해, 산책하며 찍은 식물 사진을 학급 친구·선생님과 실시간으로 나누는 공간입니다.
        </p>
      </div>

      <div className="nl2-camp-join-card">
        <label htmlFor="nl2-camp-code-input">학급 코드 미리보기</label>
        <div className="nl2-camp-code-row">
          <input
            id="nl2-camp-code-input"
            type="text"
            maxLength={16}
            value={classCode}
            onChange={(e) => setClassCode(e.target.value)}
            placeholder="예: NL-CAMP-01"
          />
          <button type="button" className="nl2-camp-nick" onClick={onOpenAccount}>
            <Users size={14} aria-hidden="true" />
            <span>{session ? session.displayName : '이름 정하기'}</span>
          </button>
        </div>

        <div className="nl2-camp-presets" role="group" aria-label="예시 반 코드 빠른 선택">
          {PRESET_CODES.map((code) => (
            <button
              key={code}
              type="button"
              className={`nl2-filter-chip ${normalizedCode === code ? 'is-selected' : ''}`}
              aria-pressed={normalizedCode === code}
              onClick={() => setClassCode(code)}
            >
              {code}
            </button>
          ))}
        </div>

        {!session && (
          <button type="button" className="nl2-btn-secondary" onClick={onOpenAccount}>
            <Sparkles size={15} aria-hidden="true" /> 지금 만든 이름이 캠프 학급 닉네임으로 이어져요
          </button>
        )}
      </div>

      <div className="nl2-camp-feed-head">
        <h2>{normalizedCode} 실시간 공유 미리보기</h2>
        <span>예시 시안</span>
      </div>

      <ul className="nl2-camp-list">
        {SAMPLE_CAMP_FEED.map((item) => (
          <li key={item.id} className="nl2-camp-item">
            <div className="nl2-camp-item-top">
              <strong>{item.species}</strong>
              <small>{item.time}</small>
            </div>
            <em>{item.scientific}</em>
            <p>{item.note}</p>
            <span className="nl2-camp-author">
              {normalizedCode} · {item.author}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
