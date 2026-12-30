'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Compass,
  Droplets,
  Eye,
  LoaderCircle,
  MessageCircle,
  Send,
  ShieldAlert,
  Sparkles,
  Sprout,
  Sun,
} from 'lucide-react';
import { askSpeciesQuestion } from '@/lib/lens/client';
import type { SpeciesAskResponse, SpeciesGuide } from '@/lib/lens/contract';
import { createClientId } from '@/lib/lens/session';

type QAEntry = {
  id: string;
  question: string;
  response: SpeciesAskResponse;
};

type Props = {
  guide: SpeciesGuide;
  endpoint: string | null;
};

const SOURCE_BADGES: Record<SpeciesGuide['source'], string> = {
  'curated-catalog': '뉴리프 검증 도감',
  'gemini-live': 'AI 생성 해설 · Gemini',
  'gemini-cached': 'AI 생성 해설 · 캐시',
  'fallback-catalog': '기본 생태 안내',
};

const HABITAT_LABELS: Record<SpeciesGuide['growingBasics']['habitatType'], string> = {
  outdoor: '야외 자연·공원 중심',
  indoor_pot: '실내 화분 식물',
  both: '야외 및 화분 모두 가능',
};

/**
 * Exact species binomials with documented contact-irritant or ingestion toxicity
 * (sources: NC State Extension Gardener Plant Toolbox https://plants.ces.ncsu.edu/,
 * NIBR https://species.nibr.go.kr/, NIFDS https://www.nifds.go.kr/).
 * Scope: curated subset of common camp/wild/house toxic species; absence does not imply safety.
 * Matches exact species binomial only (never genus-only).
 */
const TOXIC_PLANT_SPECIES = new Set<string>([
  // Araceae (insoluble calcium oxalate crystals in sap/leaves)
  'monstera deliciosa',
  'monstera adansonii',
  'epipremnum aureum',
  'dieffenbachia seguine',
  'arisaema amurense',
  'arisaema ringens',
  'spathiphyllum wallisii',
  'zantedeschia aethiopica',
  // Anacardiaceae (urushiol contact dermatitis)
  'toxicodendron vernicifluum',
  'toxicodendron trichocarpum',
  'toxicodendron succedaneum',
  // Ericaceae (grayanotoxin; excludes Rhododendron mucronulatum)
  'rhododendron schlippenbachii',
  'rhododendron yedoense',
  'rhododendron indicum',
  'rhododendron simsii',
  // Other documented camp/wild/garden toxic plants
  'phytolacca americana',
  'phytolacca esculenta',
  'nerium oleander',
  'ricinus communis',
  'datura stramonium',
  'aconitum jaluense',
  'veratrum patulum',
  'cicuta virosa',
  'chelidonium majus',
  'convallaria keiskei',
  'convallaria majalis',
  'lycoris radiata',
  'taxus cuspidata',
  'euphorbia helioscopia',
  'euphorbia jolkinii',
  'digitalis purpurea',
  'colchicum autumnale',
]);

export function isToxicSpecies(scientificName?: string | null): boolean {
  if (!scientificName) return false;
  const normalized = scientificName.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!normalized) return false;
  if (TOXIC_PLANT_SPECIES.has(normalized)) return true;
  const tokens = normalized.split(' ');
  return tokens.length >= 2 && TOXIC_PLANT_SPECIES.has(`${tokens[0]} ${tokens[1]}`);
}

export default function SpeciesDeepDive({ guide, endpoint }: Props) {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState('');
  const [qaHistory, setQaHistory] = useState<QAEntry[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function submitQuestion(text: string) {
    const clean = text.trim();
    if (!clean || asking) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setAsking(true);
    setAskError('');
    try {
      const response = await askSpeciesQuestion(
        endpoint,
        {
          scientificName: guide.scientificName,
          commonName: guide.koreanName,
          question: clean,
          guide,
        },
        fetch,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setQaHistory((prev) => [...prev, { id: createClientId(), question: clean, response }]);
      setQuestion('');
    } catch (e) {
      if (controller.signal.aborted) return;
      setAskError(e instanceof Error ? e.message : '질문에 답하지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      if (!controller.signal.aborted) setAsking(false);
    }
  }

  const askedSet = new Set(qaHistory.map((item) => item.question));
  const isAiGeneratedGuide = guide.source === 'gemini-live' || guide.source === 'gemini-cached';
  const isToxic = isToxicSpecies(guide.scientificName);

  return (
    <div className="nl2-deep-dive">
      <div className="nl2-guide-meta">
        <div className="nl2-guide-meta-badges">
          <span className="nl2-source-pill">
            <Sparkles size={13} aria-hidden="true" />
            {SOURCE_BADGES[guide.source]}
          </span>
          <span className="nl2-ai-badge">
            {isAiGeneratedGuide ? 'AI 생성 · 안내 참고' : 'AI 안내 참고'}
          </span>
        </div>
        <span className="nl2-tagline">{guide.tagline}</span>
      </div>

      <section className="nl2-guide-section" aria-labelledby="nl2-clues-heading">
        <h2 id="nl2-clues-heading">
          <Eye size={18} aria-hidden="true" />
          한눈에 알아보는 핵심 단서
        </h2>
        <ul className="nl2-clue-list">
          {guide.keyFeatures.map((feature, index) => (
            <li key={`${guide.scientificName}-feat-${index}`}>
              <span className="nl2-clue-dot" aria-hidden="true" />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
      </section>

      {guide.similarSpecies.length > 0 && (
        <section className="nl2-guide-section" aria-labelledby="nl2-similar-heading">
          <h2 id="nl2-similar-heading">
            <Compass size={18} aria-hidden="true" />
            닮은 식물과 구별 포인트
          </h2>
          <div className="nl2-similar-list">
            {guide.similarSpecies.map((item) => (
              <article key={item.name} className="nl2-similar-item">
                <div className="nl2-similar-title">
                  <strong>{item.name}</strong>
                  {item.scientificName && <em>{item.scientificName}</em>}
                </div>
                <p>{item.difference}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="nl2-guide-section" aria-labelledby="nl2-season-heading">
        <h2 id="nl2-season-heading">
          <Sprout size={18} aria-hidden="true" />
          계절과 생태 이야기
        </h2>
        <p className="nl2-season-copy">{guide.seasonStory}</p>
      </section>

      <section className="nl2-guide-section" aria-labelledby="nl2-growing-heading">
        <div className="nl2-section-head nl2-section-wrap">
          <h2 id="nl2-growing-heading">
            <Sun size={18} aria-hidden="true" />
            기본 생육 환경
          </h2>
          <span className="nl2-habitat-pill">{HABITAT_LABELS[guide.growingBasics.habitatType]}</span>
        </div>
        <dl className="nl2-env-grid">
          <div className="nl2-env-cell">
            <dt>
              <Sun size={14} aria-hidden="true" /> 햇빛
            </dt>
            <dd>{guide.growingBasics.light}</dd>
          </div>
          <div className="nl2-env-cell">
            <dt>
              <Droplets size={14} aria-hidden="true" /> 물
            </dt>
            <dd>{guide.growingBasics.water}</dd>
          </div>
          <div className="nl2-env-cell nl2-env-wide">
            <dt>
              <Sprout size={14} aria-hidden="true" /> 흙과 온도
            </dt>
            <dd>{guide.growingBasics.soilAndTemp}</dd>
          </div>
        </dl>
      </section>

      <section className="nl2-guide-section nl2-qa-section" aria-labelledby="nl2-qa-heading">
        <div className="nl2-section-head nl2-section-wrap">
          <h2 id="nl2-qa-heading">
            <MessageCircle size={18} aria-hidden="true" />
            이 식물 더 물어보기
          </h2>
          <span className="nl2-ai-badge">AI 안내 참고</span>
        </div>
        <p className="nl2-qa-sub">잎 모양, 구별 팁, 계절 특징 등 궁금한 점을 물어보세요.</p>
        <div className="nl2-chip-row">
          {guide.suggestedQuestions.map((q) => (
            <button
              key={q}
              type="button"
              className={`nl2-q-chip ${askedSet.has(q) ? 'is-asked' : ''}`}
              disabled={asking}
              onClick={() => void submitQuestion(q)}
            >
              {q}
            </button>
          ))}
        </div>

        <form
          className="nl2-qa-form"
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(question);
          }}
        >
          <input
            aria-label="식물에 대해 더 물어보기"
            type="text"
            maxLength={300}
            value={question}
            disabled={asking}
            placeholder="예: 잎 뒷면 털이 있으면 무슨 특징인가요?"
            onChange={(e) => setQuestion(e.target.value)}
          />
          <button
            type="submit"
            className="nl2-qa-send"
            aria-label="질문 보내기"
            disabled={asking || !question.trim()}
          >
            {asking ? <LoaderCircle size={18} className="nl2-spin" /> : <Send size={18} />}
          </button>
        </form>

        {askError && (
          <p className="nl2-inline-error" role="alert">
            {askError}
          </p>
        )}

        {(qaHistory.length > 0 || asking) && (
          <div className="nl2-qa-thread" aria-live="polite">
            {qaHistory.map((item) => (
              <div key={item.id} className="nl2-qa-pair">
                <div className="nl2-qa-q">
                  <span>질문</span>
                  <p>{item.question}</p>
                </div>
                <div className={`nl2-qa-a ${item.response.blockedBySafety ? 'is-safety' : ''}`}>
                  <div className="nl2-qa-a-head">
                    <span>{item.response.blockedBySafety ? '안전 안내' : guide.koreanName}</span>
                    {!item.response.blockedBySafety && (
                      <small className="nl2-qa-ai-tag">
                        {item.response.source === 'gemini-live' ? 'AI 생성 답변' : 'AI 안내 참고'}
                      </small>
                    )}
                  </div>
                  <p>{item.response.answer}</p>
                </div>
              </div>
            ))}
            {asking && (
              <div className="nl2-qa-a" role="status">
                <span>답변 작성 중</span>
                <p>생태 도감 정보를 확인하고 있어요…</p>
              </div>
            )}
          </div>
        )}
      </section>

      <div
        className="nl2-safety-footer"
        style={
          isToxic
            ? {
                border: '1px solid rgba(255, 180, 172, 0.55)',
                background: 'rgba(143, 29, 20, 0.35)',
                color: '#ffe5e2',
              }
            : undefined
        }
      >
        <ShieldAlert size={16} aria-hidden="true" style={isToxic ? { color: '#ffb4ac' } : undefined} />
        <div className="nl2-safety-footer-copy">
          {isToxic && <p><strong>접촉·섭취 주의:</strong> 수액이나 잎에 자극·독성 성분이 알려진 식물이에요. 눈으로만 관찰해 주세요.</p>}
          <p>{guide.safetyNotice}</p>
          <p className="nl2-ai-disclosure">
            AI 안내 참고 (인공지능 기본법 제31조): 식물 이름 추천·AI 해설 및 질의응답은 인공지능이 생성한 참고 정보이며,
            현장 관찰과 공인 도감을 함께 확인해 주세요.
          </p>
        </div>
      </div>
    </div>
  );
}
