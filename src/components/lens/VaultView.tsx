'use client';

import { useState } from 'react';
import { Camera, Cloud, FolderHeart, Search, Sparkles, Trash2 } from 'lucide-react';
import type { VaultRecord } from '@/lib/lens/contract';
import type { ActiveLensSession } from '@/lib/lens/session';
import VaultImage from './VaultImage';
import LegacyLibrary from './LegacyLibrary';

function YearbookLink() {
  return <a className="nl2-link-btn" href={(process.env.NEXT_PUBLIC_BASE_PATH || '') + '/yearbook/'}>
    함께 만드는 한 해 도감 · 예시 보기
  </a>;
}

type Props = {
  endpoint: string | null;
  session: ActiveLensSession | null;
  records: VaultRecord[];
  loading: boolean;
  onOpenAccount: () => void;
  onOpenCapture: () => void;
  onOpenRecord: (record: VaultRecord) => void;
  onRequestDelete: (id: string, label: string) => void;
};

export default function VaultView({
  endpoint,
  session,
  records,
  loading,
  onOpenAccount,
  onOpenCapture,
  onOpenRecord,
  onRequestDelete,
}: Props) {
  const [query, setQuery] = useState('');
  const [manageMode, setManageMode] = useState(false);

  const cleanQuery = query.trim().toLowerCase();
  const filtered = cleanQuery
    ? records.filter((r) =>
        `${r.speciesKorean} ${r.scientificName} ${r.notes}`.toLowerCase().includes(cleanQuery),
      )
    : records;

  if (!session) {
    return (
      <section className="nl2-vault" aria-labelledby="nl2-vault-title">
        <div className="nl2-page-head">
          <div>
            <h1 id="nl2-vault-title">내 식물 기록함</h1>
            <p>{endpoint ? '나만 보는 비공개 서버 보관함' : '이 브라우저에 저장한 사진과 기록'}</p>
          </div>
        </div>
        <div className="nl2-vault-empty">
          <Cloud size={34} aria-hidden="true" />
          <h2>사진과 도감을 {endpoint ? '서버' : '이 브라우저'}에 보관하세요</h2>
          <p>
            {endpoint
              ? '별명을 정하면 내 비공개 서버 기록함이 열려요.'
              : '같은 브라우저에서 다시 열어볼 수 있어요. 이 사이트의 데이터를 지우면 기록도 삭제돼요.'}
          </p>
          <button type="button" className="nl2-btn-key" onClick={onOpenAccount}>
            <Sparkles size={17} aria-hidden="true" /> 이름 정하고 시작 · 로그인
          </button>
        </div>
        <YearbookLink />
        <LegacyLibrary />
      </section>
    );
  }

  return (
    <section className="nl2-vault" aria-labelledby="nl2-vault-title">
      <div className="nl2-page-head nl2-page-head-row">
        <div>
          <h1 id="nl2-vault-title">{session.displayName} 님의 기록함</h1>
          <p>{endpoint ? `서버 보관 ${records.length}건 · 나만 보는 비공개 공간` : `이 브라우저에 보관한 기록 ${records.length}건`}</p>
        </div>
        {records.length > 0 && (
          <button
            type="button"
            className="nl2-link-btn"
            aria-pressed={manageMode}
            onClick={() => setManageMode((v) => !v)}
          >
            {manageMode ? '완료' : '정리'}
          </button>
        )}
      </div>

      <label className="nl2-search-box">
        <Search size={17} aria-hidden="true" />
        <input
          aria-label="보관된 식물 검색"
          type="search"
          value={query}
          placeholder="식물 이름, 학명, 메모 검색"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>

      {loading ? (
        <div className="nl2-vault-empty">
          <p>기록함을 불러오고 있어요…</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="nl2-vault-empty">
          <FolderHeart size={34} aria-hidden="true" />
          <h2>{cleanQuery ? '검색된 식물이 없어요' : '첫 식물을 담아 보세요'}</h2>
          <p>
            {cleanQuery
              ? '다른 이름이나 메모 단어로 찾아보세요.'
              : '식물을 찍으면 이름과 심층 도감까지 한 번에 이곳에 보관됩니다.'}
          </p>
          {!cleanQuery && (
            <button type="button" className="nl2-btn-key" onClick={onOpenCapture}>
              <Camera size={17} aria-hidden="true" /> 식물 촬영하기
            </button>
          )}
        </div>
      ) : (
        <div className="nl2-vault-grid">
          {filtered.map((item) => (
            <article key={item.id} className="nl2-vault-card">
              <button
                type="button"
                className="nl2-vault-card-open"
                aria-label={`${item.speciesKorean} 상세 보기`}
                onClick={() => onOpenRecord(item)}
              >
                <div className="nl2-vault-thumb">
                  <VaultImage
                    src={item.photoUrl}
                    alt={item.speciesKorean}
                    endpoint={endpoint}
                    token={session.token}
                  />
                </div>
                <div className="nl2-vault-copy">
                  <strong>{item.speciesKorean}</strong>
                  <em>{item.scientificName}</em>
                  <small>{item.observedOn}</small>
                </div>
              </button>
              {manageMode && (
                <button
                  type="button"
                  className="nl2-card-delete"
                  aria-label={`${item.speciesKorean} 삭제`}
                  onClick={() => onRequestDelete(item.id, item.speciesKorean)}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              )}
            </article>
          ))}
        </div>
      )}
      <YearbookLink />
      <LegacyLibrary />
    </section>
  );
}
