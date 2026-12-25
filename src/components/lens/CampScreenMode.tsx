'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';
import { CAMP_REACTION_KEYS, CAMP_REACTION_LABELS, type CampCard } from '@/lib/lens/camp-contract';
import { resolveCampPhotoUrl } from '@/lib/lens/camp-client';
import { CAMP_SCREEN_SECONDS, nextIndex, screenQueue } from '@/lib/lens/camp-screen';
import { useModalAccessibility } from './useModalAccessibility';

/**
 * 큰 화면 채널: the board on a TV or projector. Cards rotate on their own,
 * pinned ones first; new cards, cheers and comments appear as the board
 * refreshes. Hidden cards never show.
 */
export default function CampScreenMode({
  title,
  cards,
  endpoint,
  onClose,
}: {
  title: string;
  cards: readonly CampCard[];
  endpoint: string | null;
  onClose: () => void;
}) {
  const queue = useMemo(() => screenQueue(cards), [cards]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const panel = useRef<HTMLElement>(null);
  useModalAccessibility(true, panel, onClose);
  const index = nextIndex(queue, currentId, 0);
  const card = queue[index];

  useEffect(() => {
    if (paused || queue.length < 2) return;
    const t = setTimeout(() => setCurrentId(queue[nextIndex(queue, card?.id ?? null, 1)]?.id ?? null), CAMP_SCREEN_SECONDS * 1000);
    return () => clearTimeout(t);
  }, [paused, queue, card?.id]);

  function go(step: number) {
    setCurrentId(queue[nextIndex(queue, card?.id ?? null, step)]?.id ?? null);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === ' ') { e.preventDefault(); setPaused((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <section ref={panel} className="nl2-screen" role="dialog" aria-modal="true" aria-label={`${title} 큰 화면`}>
      <header className="nl2-screen-head">
        <strong>{title}</strong>
        <span>{queue.length ? `${index + 1} / ${queue.length}` : '0장'}</span>
        <div className="nl2-screen-controls">
          <button type="button" className="nl2-icon-btn" aria-label="이전 카드" onClick={() => go(-1)} disabled={queue.length < 2}>
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
          <button type="button" className="nl2-icon-btn" aria-label={paused ? '자동 넘김 다시 시작' : '자동 넘김 멈추기'} onClick={() => setPaused((p) => !p)}>
            {paused ? <Play size={20} aria-hidden="true" /> : <Pause size={20} aria-hidden="true" />}
          </button>
          <button type="button" className="nl2-icon-btn" aria-label="다음 카드" onClick={() => go(1)} disabled={queue.length < 2}>
            <ChevronRight size={22} aria-hidden="true" />
          </button>
          <button type="button" className="nl2-icon-btn" aria-label="큰 화면 닫기" onClick={onClose}>
            <X size={22} aria-hidden="true" />
          </button>
        </div>
      </header>
      {card ? (
        <article className="nl2-screen-card" aria-live="polite">
          <img src={resolveCampPhotoUrl(card.photoUrl, endpoint)} alt={`${card.speciesKorean} 관찰 사진`} />
          <div className="nl2-screen-copy">
            <span className="nl2-family-chip">{card.teamName} · {card.authorName}</span>
            <h2>{card.speciesKorean}</h2>
            {card.oneWord && <p className="nl2-screen-oneword">“{card.oneWord}”</p>}
            {card.note && <p>{card.note}</p>}
            <ul className="nl2-screen-cheers" aria-label="환호">
              {CAMP_REACTION_KEYS.map((k) => (
                <li key={k}>
                  <span aria-hidden="true">{CAMP_REACTION_LABELS[k].emoji}</span> {CAMP_REACTION_LABELS[k].label} {card.reactions[k] || 0}
                </li>
              ))}
            </ul>
            {card.comments.length > 0 && (
              <ul className="nl2-screen-comments" aria-label="친구 한마디">
                {card.comments.slice(-2).map((c) => (
                  <li key={c.id}>
                    <b>{c.authorName}</b> {c.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </article>
      ) : (
        <p className="nl2-screen-empty">아직 띄울 카드가 없어요. 첫 발견을 올려 주세요.</p>
      )}
    </section>
  );
}
