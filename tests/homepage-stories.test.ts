import { describe, expect, it } from 'vitest';
import { parseHomepageStories } from '../src/lib/homepage-stories';

const observation = {
  id: '11111111-1111-4111-8111-111111111111', kind: 'observation', scientific_name: 'Acer palmatum',
  korean_name: '단풍나무', title: null, body: null, photo: 'data:image/jpeg;base64,AA==', author_name: '숲친구',
  sources: [], observed_on: '2026-11-02', published_at: '2026-12-26T00:00:00Z', visibility: 'public', hidden: false,
};
const post = {
  ...observation, id: '22222222-2222-4222-8222-222222222222', kind: 'post', title: '단풍은 왜 붉을까',
  body: '잎을 살펴보세요.', photo: null, author_name: '뉴리프 연구팀', observed_on: null,
  sources: [{ title: '식물 정보', url: 'https://example.org/acer' }],
};

describe('homepage stories', () => {
  it('keeps reviewed observations and sourced research posts in server order', () => {
    expect(parseHomepageStories([post, observation]).map((s) => s.kind)).toEqual(['post', 'observation']);
  });
  it('drops hidden, non-public and unknown kinds, such as a yearbook group record', () => {
    expect(parseHomepageStories([
      { ...observation, hidden: true },
      { ...post, visibility: 'class' },
      { ...observation, visibility: undefined },
      { ...observation, kind: 'group-entry' },
    ])).toEqual([]);
  });
  it('drops posts without sources and links that are not web addresses', () => {
    expect(parseHomepageStories([
      { ...post, sources: [] },
      { ...post, sources: [{ title: 'x', url: 'javascript:alert(1)' }] },
      { ...observation, photo: 'https://tracker.example/p.jpg' },
    ])).toEqual([]);
  });
  it('does not pass private columns through', () => {
    const [story] = parseHomepageStories([{ ...observation, notes: '집 앞', owner_id: 'u', expert_id: 'e' }]);
    expect(Object.keys(story).sort()).toEqual(
      ['authorName', 'id', 'kind', 'koreanName', 'observedOn', 'photo', 'scientificName']);
  });
});
