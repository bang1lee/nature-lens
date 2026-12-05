import 'fake-indexeddb/auto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import DecisionResult, { decisionDemos } from '../src/components/mobile/DecisionResult';
import SpeciesStory from '../src/components/mobile/SpeciesStory';
import { decisionSchema, fromGatewayResult } from '../src/lib/ai/decision';
import {
  containsForbiddenClaim,
  observationSchema,
  parseBackup,
  publicationIssues,
  savedPromptSchema,
  type Observation,
} from '../src/lib/domain';
import { deleteObservation, readLibrary, saveObservation } from '../src/lib/storage';
import {
  collectSpecimenPrompts,
  createSavedPrompt,
  getSpeciesInsight,
  groupInsightFacts,
  persistToggledPrompt,
  speciesInsights,
  toggleSavedPrompt,
} from '../src/lib/species-insights';

const baseObservation: Observation = {
  id: 'obs-insight-1',
  title: '무궁화 기록',
  species: '무궁화',
  scientificName: 'Hibiscus syriacus',
  date: '2026-10-01',
  notes: '세 갈래 잎을 보았다.',
  habitat: '산책길',
  protection: 'unknown',
  consent: true,
  noPeople: true,
  aiAssisted: true,
  status: 'reviewed',
  sessionId: null,
  photo: 'data:image/jpeg;base64,YQ==',
  demo: false,
  updatedAt: '2026-10-01T09:00:00.000Z',
};

describe('species-insights catalog (Seam 1)', () => {
  it('provides exactly the 3 curated species with 18 sourced facts and safe wording', () => {
    expect(speciesInsights.map((entry) => entry.scientificName)).toEqual([
      'Hibiscus syriacus',
      'Acer palmatum',
      'Pinus densiflora',
    ]);

    const totalFacts = speciesInsights.reduce((sum, entry) => sum + entry.facts.length, 0);
    expect(totalFacts).toBe(18);

    for (const entry of speciesInsights) {
      expect(entry.rank).toBe('species');
      expect(entry.koreanName).toBeTruthy();
      expect(entry.firstClue.trim().length).toBeGreaterThan(0);
      expect(entry.nextObservation.trim().length).toBeGreaterThan(0);
      expect(containsForbiddenClaim(entry.firstClue)).toBe(false);
      expect(containsForbiddenClaim(entry.nextObservation)).toBe(false);

      const sourceEntries = Object.entries(entry.sources);
      expect(sourceEntries.length).toBeGreaterThan(0);
      for (const [, url] of sourceEntries) {
        expect(new URL(url).protocol).toBe('https:');
      }

      for (const fact of entry.facts) {
        expect(fact.scope.trim().length).toBeGreaterThan(0);
        expect(entry.sources[fact.sourceId]).toBeDefined();
        expect(containsForbiddenClaim(fact.scope)).toBe(false);
        if (typeof fact.value === 'string') {
          expect(containsForbiddenClaim(fact.value)).toBe(false);
        }
      }
    }
  });

  it('includes the 7-step Kew classification hierarchy for Hibiscus syriacus', () => {
    const hibiscus = getSpeciesInsight('Hibiscus syriacus', 'species');
    expect(hibiscus).toBeDefined();
    const classification = hibiscus!.facts.find((fact) => fact.field === 'classification');
    expect(classification).toBeDefined();
    expect(classification!.sourceId).toBe('kew');
    expect(classification!.value).toEqual([
      'Streptophyta',
      'Equisetopsida',
      'Magnoliidae',
      'Malvales',
      'Malvaceae',
      'Hibiscus',
      'Hibiscus syriacus',
    ]);
  });

  it('matches only exact species names at rank === species (no genus or related species fallback)', () => {
    expect(getSpeciesInsight('  HIBISCUS   syriacus  ', 'species')?.koreanName).toBe('무궁화');
    expect(getSpeciesInsight('acer   palmatum', 'species')?.koreanName).toBe('단풍나무');
    expect(getSpeciesInsight('Pinus densiflora', 'species')?.koreanName).toBe('소나무');

    expect(getSpeciesInsight('Hibiscus syriacus', 'genus')).toBeUndefined();
    expect(getSpeciesInsight('Pinus densiflora', 'unknown')).toBeUndefined();
    expect(getSpeciesInsight('Pinus', 'genus')).toBeUndefined();
    expect(getSpeciesInsight('Pinus thunbergii', 'species')).toBeUndefined();
    expect(getSpeciesInsight('Pinus koraiensis', 'species')).toBeUndefined();
    expect(getSpeciesInsight('Acer palmatum var. dissectum', 'species')).toBeUndefined();
    expect(getSpeciesInsight('', 'species')).toBeUndefined();
  });

  it('groups facts into 생김새, 살아가는 법, and 분류 with formatted values, scopes and URLs', () => {
    const hibiscus = getSpeciesInsight('Hibiscus syriacus', 'species')!;
    const grouped = groupInsightFacts(hibiscus);
    expect(grouped.map((category) => category.title)).toEqual(['생김새', '살아가는 법', '분류']);

    const appearance = grouped.find((c) => c.key === 'appearance')!;
    expect(appearance.items.map((i) => i.field)).toEqual(['type', 'matureHeight', 'leaf', 'fruit']);
    expect(appearance.items.find((i) => i.field === 'matureHeight')?.displayValue).toBe('2.5~4m');

    const ecology = grouped.find((c) => c.key === 'ecology')!;
    expect(ecology.items.map((i) => i.field)).toEqual([
      'timeToMaturity',
      'flowerVisitors',
      'light',
      'hardiness',
      'propagation',
    ]);
    expect(ecology.items.find((i) => i.field === 'timeToMaturity')?.displayValue).toBe('10~20년');

    const taxonomy = grouped.find((c) => c.key === 'taxonomy')!;
    expect(taxonomy.taxonomy?.summary).toBe('무궁화속 → 아욱과');
    expect(taxonomy.taxonomy?.steps).toHaveLength(7);
    expect(taxonomy.taxonomy?.steps.map((s) => s.rankLabel)).toEqual([
      '종',
      '속',
      '과',
      '목',
      '아강',
      '강',
      '문',
    ]);
    expect(taxonomy.taxonomy?.sourceUrl).toBe('https://powo.science.kew.org/taxon/560890-1');

    const pine = getSpeciesInsight('Pinus densiflora', 'species')!;
    const pineGrouped = groupInsightFacts(pine);
    expect(pineGrouped.map((c) => c.title)).toEqual(['생김새', '살아가는 법']);
    expect(pineGrouped[0].items.map((i) => i.field)).toEqual([
      'type',
      'leaf',
      'reproductiveStructure',
    ]);
  });
});

describe('savedPrompts domain schema, backup compatibility and storage (Seam 2)', () => {
  it('remains backward-compatible with legacy observations and backups while rejecting strict schema violations', () => {
    const legacyBackup = JSON.stringify({
      version: 1,
      observations: [baseObservation],
      collections: [],
    });
    expect(parseBackup(legacyBackup).observations[0].savedPrompts).toBeUndefined();

    const prompt = createSavedPrompt(
      {
        scientificName: 'Hibiscus syriacus',
        koreanName: '무궁화',
        prompt: '꽃이 보이던 자리에 가을에는 무엇이 남았나요?',
      },
      new Date('2026-10-01T10:00:00.000Z'),
    );
    expect(savedPromptSchema.parse(prompt)).toEqual(prompt);

    const withPrompts = observationSchema.parse({
      ...baseObservation,
      savedPrompts: [prompt],
    });
    expect(withPrompts.savedPrompts).toEqual([prompt]);

    const restored = parseBackup(
      JSON.stringify({ version: 1, observations: [withPrompts], collections: [] }),
    );
    expect(restored.observations[0].status).toBe('draft');
    expect(restored.observations[0].savedPrompts).toEqual([prompt]);

    expect(() =>
      observationSchema.parse({
        ...baseObservation,
        savedPrompts: [{ ...prompt, extraField: 'nope' }],
      }),
    ).toThrow();
    expect(() =>
      observationSchema.parse({
        ...baseObservation,
        savedPrompts: [{ ...prompt, savedAt: 'not-a-date' }],
      }),
    ).toThrow();
    expect(() =>
      observationSchema.parse({
        ...baseObservation,
        savedPrompts: Array.from({ length: 21 }, (_, idx) => ({ ...prompt, id: `p-${idx}` })),
      }),
    ).toThrow();
  });

  it('rejects forbidden food/medical claims in savedPrompts during publication checks and prompt creation', () => {
    const unsafePrompt = savedPromptSchema.parse({
      id: 'bad-1',
      scientificName: 'Hibiscus syriacus',
      prompt: '식 용 가능 여부를 확인한다',
      savedAt: '2026-10-01T10:00:00.000Z',
    });
    expect(
      publicationIssues({
        ...baseObservation,
        savedPrompts: [unsafePrompt],
      }).length,
    ).toBeGreaterThan(0);

    expect(() =>
      createSavedPrompt({
        scientificName: 'Hibiscus syriacus',
        prompt: '약용 효능을 확인하기',
      }),
    ).toThrow();
  });

  it('persists savedPrompts across IndexedDB reloads and clears them if the photograph changes', async () => {
    const prompt = createSavedPrompt({
      scientificName: 'Pinus densiflora',
      koreanName: '소나무',
      prompt: '같은 가지의 솔방울이 다시 왔을 때 어떻게 달라졌나요?',
    });
    const saved = await saveObservation(
      { ...baseObservation, id: 'storage-prompt-1', savedPrompts: [prompt] },
      null,
    );
    const reloaded = (await readLibrary()).observations.find((o) => o.id === saved.id)!;
    expect(reloaded.savedPrompts).toEqual([prompt]);

    const updatedSamePhoto = await saveObservation(
      { ...reloaded, notes: '솔방울이 2개 보였다' },
      reloaded.updatedAt,
    );
    expect(updatedSamePhoto.savedPrompts).toEqual([prompt]);

    const replacedPhoto = await saveObservation(
      { ...updatedSamePhoto, photo: 'data:image/jpeg;base64,Yg==' },
      updatedSamePhoto.updatedAt,
    );
    expect(replacedPhoto.savedPrompts).toBeUndefined();
    await deleteObservation(saved.id);
  });

  it('toggles prompts idempotently and collects specimen prompts without mixing distinct specimens of the same species', () => {
    const firstList = toggleSavedPrompt(undefined, {
      scientificName: 'Acer palmatum',
      koreanName: '단풍나무',
      prompt: '같은 가지에서 잎과 날개 달린 열매가 함께 보이나요?',
    });
    expect(firstList).toHaveLength(1);
    const toggledOff = toggleSavedPrompt(firstList, {
      scientificName: '  acer  palmatum ',
      prompt: '같은 가지에서 잎과 날개 달린 열매가 함께 보이나요?',
    });
    expect(toggledOff).toHaveLength(0);

    const specimenFirst: Observation = {
      ...baseObservation,
      id: 'spec-a-1',
      title: '공원 입구 무궁화',
      date: '2026-08-15',
      savedPrompts: [
        createSavedPrompt({
          scientificName: 'Hibiscus syriacus',
          koreanName: '무궁화',
          prompt: '꽃이 보이던 자리에 가을에는 무엇이 남았나요?',
        }),
      ],
    };
    const specimenSecond: Observation = {
      ...baseObservation,
      id: 'spec-a-2',
      specimenId: 'spec-a-1',
      previousObservationId: 'spec-a-1',
      title: '같은 무궁화 10월',
      date: '2026-10-12',
    };
    const otherTreeSameSpecies: Observation = {
      ...baseObservation,
      id: 'spec-b-1',
      title: '다른 동네 무궁화',
      date: '2026-09-01',
      savedPrompts: [
        createSavedPrompt({
          scientificName: 'Hibiscus syriacus',
          koreanName: '무궁화',
          prompt: '다른 개체만의 메모 질문',
        }),
      ],
    };

    const collected = collectSpecimenPrompts(
      [specimenFirst, specimenSecond, otherTreeSameSpecies],
      specimenSecond,
    );
    expect(collected.currentPrompts).toEqual([]);
    expect(collected.inheritedPrompts).toHaveLength(1);
    expect(collected.inheritedPrompts[0].prompt).toBe(
      '꽃이 보이던 자리에 가을에는 무엇이 남았나요?',
    );
    expect(collected.inheritedPrompts[0].observationId).toBe('spec-a-1');
  });

  it('persists toggled observation prompts via saveObservation and returns the latest record from readLibrary', async () => {
    const initial = await saveObservation(
      { ...baseObservation, id: 'persist-prompt-1' },
      null,
    );
    const input = {
      scientificName: 'Hibiscus syriacus',
      koreanName: '무궁화',
      prompt: '꽃이 보이던 자리에 가을에는 무엇이 남았나요?',
    };

    const addedResult = await persistToggledPrompt(initial, input);
    expect(addedResult.added).toBe(true);
    expect(addedResult.statusMessage).toBe('다음 산책 관찰 질문을 저장했어요.');
    expect(addedResult.record.savedPrompts).toHaveLength(1);
    expect(addedResult.record.updatedAt).not.toBe(initial.updatedAt);

    const fromDb = (await readLibrary()).observations.find((o) => o.id === initial.id)!;
    expect(fromDb.savedPrompts).toEqual(addedResult.record.savedPrompts);

    const removedResult = await persistToggledPrompt(addedResult.record, input);
    expect(removedResult.added).toBe(false);
    expect(removedResult.statusMessage).toBe('저장한 관찰 질문에서 뺐어요.');
    expect(removedResult.record.savedPrompts).toBeUndefined();

    const draftOnly = await persistToggledPrompt(initial, input, { draft: true });
    expect(draftOnly.added).toBe(true);
    expect(draftOnly.record.savedPrompts).toHaveLength(1);
    expect(draftOnly.record.updatedAt).toBe(initial.updatedAt);

    await deleteObservation(initial.id);
  });
});

describe('DecisionResult and SpeciesStory insights presentation (Seam 3a)', () => {
  it('renders firstClue only on primary candidate, keeps 식물 더보기 on matched candidates, and toggles prompts', () => {
    const decision = fromGatewayResult({
      state: 'candidates',
      provider: 'plantnet',
      modelVersion: 'test',
      needsHumanReview: true,
      candidates: [
        { scientificName: 'Hibiscus syriacus', commonName: '무궁화', score: 0.88 },
        { scientificName: 'Acer palmatum', commonName: '단풍나무', score: 0.62 },
      ],
    });
    const html = renderToStaticMarkup(
      createElement(DecisionResult, {
        decision,
        onCandidate: () => {},
        onTogglePrompt: () => {},
      }),
    );

    expect(html).toContain('잎은 흔히 세 갈래이고 가장자리에 톱니가 있어요.');
    expect(html).not.toContain('마주 난 잎이 손바닥처럼 갈라져요.');
    expect(html).toContain('날개 달린 열매');
    expect(html).toContain('https://plants.ces.ncsu.edu/plants/acer-palmatum/');
    expect(html).toContain('식물 더보기 (생김새·살아가는 법·분류)');
    expect(html).toContain('생김새');
    expect(html).toContain('살아가는 법');
    expect(html).toContain('분류');
    expect(html).toContain('무궁화속 → 아욱과');
    expect(html).toContain('Streptophyta');
    expect(html).toContain('Equisetopsida');
    expect(html).toContain('Magnoliidae');
    expect(html).toContain('Malvales');
    expect(html).toContain('Malvaceae');
    expect(html).toContain('https://www.rhs.org.uk/plants/40530/hibiscus-syriacus/details');
    expect(html).toContain('https://powo.science.kew.org/taxon/560890-1');
    expect(html).toContain('RHS 재배 조건에서의 성숙 높이');
    expect(html).toContain('2.5~4m');
    expect(html).toContain('10~20년');
    expect(html).toContain('다음에 관찰하기');
    expect(html).toContain('꽃이 보이던 자리에 가을에는 무엇이 남았나요?');
    expect(html).toContain('이 관찰 질문 저장하기');
    expect(html).toContain('aria-pressed="false"');

    const saved = [
      createSavedPrompt({
        scientificName: 'Hibiscus syriacus',
        koreanName: '무궁화',
        prompt: '꽃이 보이던 자리에 가을에는 무엇이 남았나요?',
      }),
    ];
    const savedHtml = renderToStaticMarkup(
      createElement(DecisionResult, {
        decision,
        savedPrompts: saved,
        onCandidate: () => {},
        onTogglePrompt: () => {},
      }),
    );
    expect(savedHtml).toContain('저장한 관찰 질문에서 빼기');
    expect(savedHtml).toContain('aria-pressed="true"');
  });

  it('never renders interactive buttons in demo mode even when insights and onTogglePrompt are passed', () => {
    for (const decision of Object.values(decisionDemos)) {
      const html = renderToStaticMarkup(
        createElement(DecisionResult, {
          decision,
          demo: true,
          onCandidate: () => {},
          onTogglePrompt: () => {},
        }),
      );
      expect(html).not.toContain('<button');
    }
  });

  it('keeps unsupported species and genus-level candidates free of curated 3-species insights', () => {
    const unsupported = fromGatewayResult({
      state: 'candidates',
      provider: 'plantnet',
      modelVersion: 'test',
      needsHumanReview: true,
      candidates: [{ scientificName: 'Pinus thunbergii', commonName: '곰솔', score: 0.77 }],
    });
    if (unsupported.state !== 'candidates') throw new Error('expected candidates');
    const unsupportedHtml = renderToStaticMarkup(
      createElement(DecisionResult, { decision: unsupported, onCandidate: () => {}, onTogglePrompt: () => {} }),
    );
    expect(unsupportedHtml).toContain('이 후보와 정확히 일치하는 비교 특징 자료가 아직 없어요.');
    expect(unsupportedHtml).not.toContain('식물 더보기');
    expect(unsupportedHtml).not.toContain('초록색 바늘잎이 둘씩 한 묶음으로 자라요.');

    const ancestor = decisionSchema.parse({
      state: 'ancestor',
      needsHumanReview: true,
      provenance: { provider: 'test', modelVersion: 'test', policyVersion: 'test' },
      taxon: {
        scientificName: 'Hibiscus syriacus',
        koreanName: null,
        taxonId: null,
        rank: 'genus',
        score: 0.8,
        scoreMeaning: 'uncalibrated',
      },
    });
    expect(renderToStaticMarkup(createElement(DecisionResult, { decision: ancestor }))).not.toContain(
      '식물 더보기',
    );

    const genusCandidate = {
      ...unsupported,
      candidates: [
        {
          ...unsupported.candidates[0],
          scientificName: 'Hibiscus syriacus',
          koreanName: '무궁화',
          rank: 'genus',
        },
      ],
    } as unknown as typeof unsupported;
    const genusHtml = renderToStaticMarkup(
      createElement(DecisionResult, { decision: genusCandidate }),
    );
    expect(genusHtml).not.toContain('식물 더보기');
    expect(genusHtml).not.toContain('무궁화속 → 아욱과');
  });

  it('renders sourced SpeciesStory without dead unattributed insights summary or buttons and returns empty for genus', () => {
    const hibiscusStory = renderToStaticMarkup(
      createElement(SpeciesStory, { scientificName: 'Hibiscus syriacus', rank: 'species' }),
    );
    expect(hibiscusStory).not.toContain('nl-species-insights-summary');
    expect(hibiscusStory).not.toContain('더 살펴보기 요약');
    expect(hibiscusStory).toContain('특징과 기르는 환경');
    expect(hibiscusStory).toContain('https://powo.science.kew.org/');
    expect(hibiscusStory).not.toContain('<button');

    expect(
      renderToStaticMarkup(createElement(SpeciesStory, { scientificName: 'Hibiscus syriacus', rank: 'genus' })),
    ).toBe('');
  });
});

