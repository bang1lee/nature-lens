import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import SpeciesStory from '../src/components/mobile/SpeciesStory';
import PublicSpeciesDetail from '../src/components/mobile/PublicSpeciesDetail';
import { getSpeciesProfile, speciesProfiles } from '../src/lib/species-profiles';

describe('sourced species profiles', () => {
  it('matches only an exact species name and species rank', () => {
    expect(getSpeciesProfile('  PINUS  densiflora ', 'species')?.scientificName).toBe('Pinus densiflora');
    expect(getSpeciesProfile('Pinus densiflora', 'genus')).toBeUndefined();
    expect(getSpeciesProfile('Pinus', 'genus')).toBeUndefined();
    expect(getSpeciesProfile('Pinus koraiensis', 'species')).toBeUndefined();
    expect(getSpeciesProfile('Acer palmatum var. dissectum', 'species')).toBeUndefined();
  });

  it('connects each authored profile to species-specific feature and distribution sources', () => {
    expect(speciesProfiles.map((profile) => profile.scientificName)).toEqual([
      'Acer palmatum', 'Pinus densiflora', 'Hibiscus syriacus',
    ]);
    for (const profile of speciesProfiles) {
      expect(profile.facts.length).toBeGreaterThan(0);
      expect(profile.nativeRange).toBeTruthy();
      expect(profile.care).toBeTruthy();
      expect(profile.sources).toHaveLength(2);
      for (const source of profile.sources) expect(new URL(source.url).protocol).toBe('https:');
    }
  });

  it.each([
    ['Acer palmatum', '붉은색~자주색', '한국과 일본'],
    ['Pinus densiflora', '바늘잎 두 개가 한 묶음', '러시아 극동'],
    ['Hibiscus syriacus', '흰색·분홍색·보라색', '중국 남부와 타이완'],
  ])('shows the same sourced features, broad range and care in both views for %s', (name, fact, range) => {
    const field = renderToStaticMarkup(createElement(SpeciesStory, { scientificName: name, rank: 'species' }));
    const publicDetail = renderToStaticMarkup(createElement(PublicSpeciesDetail, { scientificName: name, observations: 1 }));
    for (const html of [field, publicDetail]) {
      expect(html).toContain(fact);
      expect(html).toContain(range);
      expect(html).toContain('기르는 환경');
      expect(html).toContain('이 관찰의 위치가 아니에요');
      expect(html).toContain('powo.science.kew.org');
      expect(html).toContain('plants.ces.ncsu.edu');
    }
    expect(field).toContain('후보가 맞을 때 참고');
    expect(publicDetail).toContain('href="#species-profile"');
    expect(publicDetail).toContain('id="species-profile"');
    expect(publicDetail).toContain('aria-labelledby="species-profile-heading"');
  });

  it('explains missing profile data without borrowing a related species profile', () => {
    const field = renderToStaticMarkup(createElement(SpeciesStory, { scientificName: 'Pinus thunbergii', rank: 'species' }));
    const publicDetail = renderToStaticMarkup(createElement(PublicSpeciesDetail, { scientificName: 'Pinus thunbergii', observations: 1 }));
    for (const html of [field, publicDetail]) {
      expect(html).toContain('아직 출처를 확인한 특징·자생 범위·기르기 정보가 없어요');
      expect(html).not.toContain('바늘잎 두 개가 한 묶음');
      expect(html).not.toContain('powo.science.kew.org');
    }
    expect(renderToStaticMarkup(createElement(SpeciesStory, { scientificName: 'Pinus densiflora', rank: 'genus' }))).toBe('');
  });
});
