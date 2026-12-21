'use client';

import { useState } from 'react';
import { BookOpen, Leaf, Search } from 'lucide-react';
import {
  CURATED_SPECIES_CATALOG,
  type CuratedSpeciesGuide,
  type SpeciesFieldTag,
} from '@/lib/lens/species-catalog';

type Props = {
  onSelectSpecies: (plant: CuratedSpeciesGuide) => void;
};

type GuideFilterKey = 'all' | 'outdoor' | 'indoor_pot' | SpeciesFieldTag;

const base = process.env.NEXT_PUBLIC_BASE_PATH || '';

export default function GuideListView({ onSelectSpecies }: Props) {
  const [query, setQuery] = useState('');
  const [habitatFilter, setHabitatFilter] = useState<GuideFilterKey>('all');

  const clean = query.trim().toLowerCase();
  const filtered = CURATED_SPECIES_CATALOG.filter((item) => {
    if (habitatFilter === 'outdoor' || habitatFilter === 'indoor_pot') {
      if (item.growingBasics.habitatType !== habitatFilter) return false;
    } else if (habitatFilter !== 'all') {
      if (!item.fieldTags.includes(habitatFilter)) return false;
    }
    if (!clean) return true;
    return `${item.koreanName} ${item.scientificName} ${item.familyKorean} ${item.tagline} ${item.fieldTags.join(' ')}`
      .toLowerCase()
      .includes(clean);
  });

  return (
    <section className="nl2-guide-list" aria-labelledby="nl2-guide-list-title">
      <div className="nl2-page-head">
        <div>
          <h1 id="nl2-guide-list-title">한국 식물 도감</h1>
          <p>자생 식물과 실내 식물의 특징 · 생태 · 생육 환경 {CURATED_SPECIES_CATALOG.length}종</p>
        </div>
      </div>

      <label className="nl2-search-box">
        <Search size={17} aria-hidden="true" />
        <input
          aria-label="도감 식물 검색"
          type="search"
          value={query}
          placeholder="식물 이름, 학명, 과명, 서식지 검색"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>

      <div className="nl2-filter-row" role="group" aria-label="서식 구분 필터">
        {(
          [
            ['all', `전체 ${CURATED_SPECIES_CATALOG.length}종`],
            ['outdoor', '야외 자연'],
            ['indoor_pot', '실내 화분'],
            ['해안·갯벌', '해안·갯벌'],
            ['산림·숲길', '산림·숲길'],
            ['들풀·길가', '들풀·길가'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`nl2-filter-chip ${habitatFilter === key ? 'is-selected' : ''}`}
            aria-pressed={habitatFilter === key}
            onClick={() => setHabitatFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="nl2-vault-empty">
          <BookOpen size={30} aria-hidden="true" />
          <h2>찾으시는 식물이 도감에 없어요</h2>
          <p>직접 사진을 찍으면 AI가 새로운 식물 해설을 만들어 드려요.</p>
        </div>
      ) : (
        <div className="nl2-spotlight-grid">
          {filtered.map((plant) => (
            <button
              key={plant.scientificName}
              type="button"
              className="nl2-spotlight-card"
              onClick={() => onSelectSpecies(plant)}
            >
              {plant.imagePath ? (
                <div className="nl2-spotlight-thumb">
                  <img
                    src={`${base}${plant.imagePath}`}
                    alt={plant.koreanName}
                    loading="lazy"
                    decoding="async"
                  />
                </div>
              ) : (
                <div className="nl2-spotlight-thumb is-placeholder" aria-hidden="true">
                  <Leaf size={26} />
                  <span>{plant.fieldTags[0] || (plant.growingBasics.habitatType === 'indoor_pot' ? '실내 식생 도감' : '야외 자생 도감')}</span>
                </div>
              )}
              <div className="nl2-spotlight-body">
                <div className="nl2-spotlight-tags">
                  <span className="nl2-spotlight-family">{plant.familyKorean}</span>
                  {plant.fieldTags[0] && <span className="nl2-field-tag">{plant.fieldTags[0]}</span>}
                </div>
                <strong>{plant.koreanName}</strong>
                <em>{plant.scientificName}</em>
                <p>{plant.tagline}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
