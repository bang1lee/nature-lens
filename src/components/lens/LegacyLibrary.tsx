'use client';

import { useState } from 'react';
import { readLegacySummary, type LegacySummary } from '@/lib/lens/legacy-library';

export default function LegacyLibrary() {
  const [result, setResult] = useState<LegacySummary | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [limit, setLimit] = useState(8);
  const original = `${process.env.NEXT_PUBLIC_BASE_PATH || ''}/mobile/`;

  async function open() {
    setPending(true);
    setError(false);
    setResult(null);
    try {
      setResult(await readLegacySummary());
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="nl2-vault-empty nl2-legacy-library" aria-label="기존 모바일 관찰 기록">
      <h2>기존 모바일 관찰 기록</h2>
      <p>같은 주소와 브라우저에 저장된 원본을 읽기만 해요. 사진·메모·위치는 옮기거나 전송하지 않아요.</p>
      <button type="button" className="nl2-btn-key" onClick={() => void open()} disabled={pending}>
        {pending ? '찾는 중…' : result ? '기존 기록 다시 확인' : '기존 기록 보기'}
      </button>
      {error && <p role="alert">이 브라우저에서 기존 기록을 읽지 못했어요. 기존 모바일판에서 확인해 주세요.</p>}
      {result && (
        <div className="nl2-legacy-results">
          <p role="status">{result.observations.length || result.collections
            ? `관찰 ${result.observations.length}건 · 컬렉션 ${result.collections}개`
            : '이 주소와 브라우저에 저장된 기존 관찰이 없어요.'}</p>
          {result.observations.length > 0 && <ul aria-label="기존 관찰 목록">
            {result.observations.slice(0, limit).map((item) =>
              <li key={item.id}><strong>{item.title || item.species || '이름 미정'}</strong> <small>{[item.scientificName, item.date].filter(Boolean).join(' · ')}</small></li>)}
          </ul>}
          {limit < result.observations.length && <button type="button" className="nl2-link-btn" onClick={() => setLimit(limit + 20)}>더 보기</button>}
        </div>
      )}
      <a className="nl2-link-btn" href={original}>기존 모바일판에서 원본과 백업 열기</a>
    </section>
  );
}
