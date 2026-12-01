import {
  containsForbiddenClaim,
  savedPromptSchema,
  type Observation,
  type SavedObservationPrompt,
} from './domain';
import { readLibrary, saveObservation } from './storage';

type InsightSourceId = 'ncsu' | 'rhs' | 'kew' | 'bris';

type SpeciesInsightField =
  | 'type'
  | 'matureHeight'
  | 'timeToMaturity'
  | 'leaf'
  | 'fruit'
  | 'reproductiveStructure'
  | 'flowerVisitors'
  | 'light'
  | 'hardiness'
  | 'propagation'
  | 'classification';

type RangeInsightValue = {
  min: number;
  max: number;
  unit: 'm' | 'year';
};

type SpeciesInsightFact = {
  field: SpeciesInsightField;
  value: string | RangeInsightValue | readonly string[];
  scope: string;
  sourceId: InsightSourceId;
};

export type SpeciesInsight = {
  scientificName: string;
  koreanName: string;
  rank: 'species';
  firstClue: string;
  nextObservation: string;
  facts: readonly SpeciesInsightFact[];
  sources: Partial<Record<InsightSourceId, string>>;
};

type InsightCategoryKey = 'appearance' | 'ecology' | 'taxonomy';

type GroupedInsightItem = {
  field: SpeciesInsightField;
  label: string;
  displayValue: string;
  scope: string;
  sourceId: InsightSourceId;
  sourceName: string;
  sourceUrl: string;
};

type TaxonomyStep = {
  rankLabel: '종' | '속' | '과' | '목' | '아강' | '강' | '문';
  taxon: string;
  note: string;
};

type GroupedTaxonomy = {
  summary: string;
  description: string;
  scope: string;
  sourceId: InsightSourceId;
  sourceName: string;
  sourceUrl: string;
  steps: readonly TaxonomyStep[];
};

export type GroupedInsightCategory = {
  key: InsightCategoryKey;
  title: '생김새' | '살아가는 법' | '분류';
  lead: string;
  items: readonly GroupedInsightItem[];
  taxonomy?: GroupedTaxonomy;
};

const SOURCE_NAMES: Record<InsightSourceId, string> = {
  ncsu: 'NC State Extension',
  rhs: 'RHS',
  kew: 'Kew POWO',
  bris: '국립생물자원관(BRIS)',
};

const FIELD_LABELS: Record<SpeciesInsightField, string> = {
  type: '생육 형태',
  matureHeight: '성숙 높이',
  leaf: '잎',
  fruit: '열매',
  reproductiveStructure: '번식 기관',
  timeToMaturity: '성숙 기간',
  flowerVisitors: '찾아오는 생물',
  light: '햇빛',
  hardiness: '내한성',
  propagation: '번식',
  classification: '분류',
};

const APPEARANCE_FIELDS = new Set<SpeciesInsightField>([
  'type',
  'matureHeight',
  'leaf',
  'fruit',
  'reproductiveStructure',
]);

const ECOLOGY_FIELDS = new Set<SpeciesInsightField>([
  'timeToMaturity',
  'flowerVisitors',
  'light',
  'hardiness',
  'propagation',
]);

const TAXONOMY_NOTES: readonly { rankLabel: TaxonomyStep['rankLabel']; note: string }[] = [
  { rankLabel: '문', note: '가장 큰 식물 무리를 묶어요.' },
  { rankLabel: '강', note: '같은 문 안에서 주요 갈래를 묶어요.' },
  { rankLabel: '아강', note: '강 아래의 세부 무리를 묶어요.' },
  { rankLabel: '목', note: '공통 특징을 지닌 과들을 묶어요.' },
  { rankLabel: '과', note: '가까운 속들을 하나로 묶어요.' },
  { rankLabel: '속', note: '서로 닮은 가까운 종들을 묶어요.' },
  { rankLabel: '종', note: '지금 대조 중인 기본 생물 단위예요.' },
];

const TAXONOMY_SUMMARIES: Record<string, string> = {
  'Hibiscus syriacus': '무궁화속 → 아욱과',
};

export const speciesInsights: readonly SpeciesInsight[] = [
  {
    scientificName: 'Hibiscus syriacus',
    koreanName: '무궁화',
    rank: 'species',
    firstClue: '잎은 흔히 세 갈래이고 가장자리에 톱니가 있어요.',
    nextObservation: '꽃이 보이던 자리에 가을에는 무엇이 남았나요?',
    facts: [
      {
        field: 'type',
        value: '낙엽성 관목',
        scope: '종',
        sourceId: 'rhs',
      },
      {
        field: 'matureHeight',
        value: { min: 2.5, max: 4, unit: 'm' },
        scope: 'RHS 재배 조건에서의 성숙 높이',
        sourceId: 'rhs',
      },
      {
        field: 'timeToMaturity',
        value: { min: 10, max: 20, unit: 'year' },
        scope: '영국 원예 자료의 성숙 소요 기간',
        sourceId: 'rhs',
      },
      {
        field: 'leaf',
        value: '봄·여름 잎은 녹색이며 흔히 세 갈래로 갈라짐',
        scope: '종',
        sourceId: 'ncsu',
      },
      {
        field: 'fruit',
        value: '익으면 다섯 조각으로 벌어지는 삭과',
        scope: '종',
        sourceId: 'ncsu',
      },
      {
        field: 'flowerVisitors',
        value: '벌·나비가 꽃을 찾을 수 있음',
        scope: '종 자료. 해당 관찰지의 실제 방문은 별도 관찰',
        sourceId: 'ncsu',
      },
      {
        field: 'light',
        value: '햇빛이 잘 드는 곳 또는 부분 그늘',
        scope: '재배 환경',
        sourceId: 'ncsu',
      },
      {
        field: 'hardiness',
        value: 'H5',
        scope: 'RHS 영국 재배 조건',
        sourceId: 'rhs',
      },
      {
        field: 'propagation',
        value: '일부 목질화된 가지의 삽목 가능',
        scope: '재배 개체',
        sourceId: 'rhs',
      },
      {
        field: 'classification',
        value: [
          'Streptophyta',
          'Equisetopsida',
          'Magnoliidae',
          'Malvales',
          'Malvaceae',
          'Hibiscus',
          'Hibiscus syriacus',
        ],
        scope: 'Kew 문·강·아강·목·과·속·종',
        sourceId: 'kew',
      },
    ],
    sources: {
      ncsu: 'https://plants.ces.ncsu.edu/plants/hibiscus-syriacus/',
      rhs: 'https://www.rhs.org.uk/plants/40530/hibiscus-syriacus/details',
      kew: 'https://powo.science.kew.org/taxon/560890-1',
    },
  },
  {
    scientificName: 'Acer palmatum',
    koreanName: '단풍나무',
    rank: 'species',
    firstClue: '마주 난 잎이 손바닥처럼 갈라져요.',
    nextObservation: '같은 가지에서 잎과 날개 달린 열매가 함께 보이나요?',
    facts: [
      {
        field: 'type',
        value: '낙엽성 작은 나무',
        scope: '종',
        sourceId: 'ncsu',
      },
      {
        field: 'leaf',
        value: '손 모양으로 갈라지고 마주나는 잎',
        scope: '종',
        sourceId: 'ncsu',
      },
      {
        field: 'fruit',
        value: '날개 달린 열매',
        scope: '종',
        sourceId: 'ncsu',
      },
      {
        field: 'propagation',
        value: '접붙이기가 권장 방법으로 제시됨',
        scope: '다른 방법의 불가능을 뜻하지 않음',
        sourceId: 'ncsu',
      },
    ],
    sources: {
      ncsu: 'https://plants.ces.ncsu.edu/plants/acer-palmatum/',
    },
  },
  {
    scientificName: 'Pinus densiflora',
    koreanName: '소나무',
    rank: 'species',
    firstClue: '초록색 바늘잎이 둘씩 한 묶음으로 자라요.',
    nextObservation: '같은 가지의 솔방울이 다시 왔을 때 어떻게 달라졌나요?',
    facts: [
      {
        field: 'type',
        value: '상록 침엽 교목',
        scope: '종',
        sourceId: 'bris',
      },
      {
        field: 'leaf',
        value: '바늘잎이 둘씩 모여 남',
        scope: '종',
        sourceId: 'bris',
      },
      {
        field: 'reproductiveStructure',
        value: '솔방울(구과)',
        scope: '겉씨식물',
        sourceId: 'ncsu',
      },
      {
        field: 'light',
        value: '햇빛이 충분하고 배수가 좋은 곳',
        scope: '재배 환경',
        sourceId: 'ncsu',
      },
    ],
    sources: {
      ncsu: 'https://plants.ces.ncsu.edu/plants/pinus-densiflora/',
      bris: 'https://www.bris.go.kr/portal/book/childIlustbkDetailPopup.do?ilustbkNo=1165&menuId=114',
    },
  },
];

function normalizeScientificName(scientificName: string): string {
  return scientificName.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Exact species-only lookup. Never infers from a genus or related species. */
export function getSpeciesInsight(scientificName: string, rank: string): SpeciesInsight | undefined {
  if (rank !== 'species') return undefined;
  const key = normalizeScientificName(scientificName);
  if (!key) return undefined;
  return speciesInsights.find((entry) => normalizeScientificName(entry.scientificName) === key);
}

function formatFactValue(value: SpeciesInsightFact['value']): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.join(' → ');
  const range = value as RangeInsightValue;
  const unitLabel = range.unit === 'year' ? '년' : range.unit;
  return `${range.min}~${range.max}${unitLabel}`;
}

function toGroupedItem(insight: SpeciesInsight, fact: SpeciesInsightFact): GroupedInsightItem {
  return {
    field: fact.field,
    label: FIELD_LABELS[fact.field],
    displayValue: formatFactValue(fact.value),
    scope: fact.scope,
    sourceId: fact.sourceId,
    sourceName: SOURCE_NAMES[fact.sourceId],
    sourceUrl: insight.sources[fact.sourceId] ?? '',
  };
}

function buildTaxonomy(insight: SpeciesInsight, fact: SpeciesInsightFact): GroupedTaxonomy | undefined {
  if (!Array.isArray(fact.value) || fact.value.length !== TAXONOMY_NOTES.length) return undefined;
  const steps: TaxonomyStep[] = fact.value
    .map((taxon, index) => ({
      rankLabel: TAXONOMY_NOTES[index].rankLabel,
      taxon,
      note: TAXONOMY_NOTES[index].note,
    }))
    .reverse();
  const genus = fact.value[5];
  const family = fact.value[4];
  return {
    summary: TAXONOMY_SUMMARIES[insight.scientificName] ?? `${genus} → ${family}`,
    description: "'속'은 가까운 종을 묶고, '과'는 가까운 속을 묶어요.",
    scope: fact.scope,
    sourceId: fact.sourceId,
    sourceName: SOURCE_NAMES[fact.sourceId],
    sourceUrl: insight.sources[fact.sourceId] ?? '',
    steps,
  };
}

export function groupInsightFacts(insight: SpeciesInsight): GroupedInsightCategory[] {
  const appearanceItems: GroupedInsightItem[] = [];
  const ecologyItems: GroupedInsightItem[] = [];
  let taxonomy: GroupedTaxonomy | undefined;

  for (const fact of insight.facts) {
    if (APPEARANCE_FIELDS.has(fact.field)) {
      appearanceItems.push(toGroupedItem(insight, fact));
    } else if (ECOLOGY_FIELDS.has(fact.field)) {
      ecologyItems.push(toGroupedItem(insight, fact));
    } else if (fact.field === 'classification') {
      taxonomy = buildTaxonomy(insight, fact);
    }
  }

  const categories: GroupedInsightCategory[] = [];
  if (appearanceItems.length > 0) {
    categories.push({
      key: 'appearance',
      title: '생김새',
      lead: `${appearanceItems[0].label}: ${appearanceItems[0].displayValue}`,
      items: appearanceItems,
    });
  }
  if (ecologyItems.length > 0) {
    categories.push({
      key: 'ecology',
      title: '살아가는 법',
      lead: `${ecologyItems[0].label}: ${ecologyItems[0].displayValue}`,
      items: ecologyItems,
    });
  }
  if (taxonomy) {
    categories.push({
      key: 'taxonomy',
      title: '분류',
      lead: taxonomy.summary,
      items: [],
      taxonomy,
    });
  }
  return categories;
}

export type ObservationPromptInput = {
  scientificName: string;
  koreanName?: string;
  prompt: string;
};

type InheritedObservationPrompt = SavedObservationPrompt & {
  observationId: string;
  observationDate: string;
  observationTitle: string;
};

function promptKey(scientificName: string, prompt: string): string {
  return `${normalizeScientificName(scientificName)}\0${prompt.trim().replace(/\s+/g, ' ')}`;
}

export function createSavedPrompt(
  input: ObservationPromptInput,
  now = new Date(),
): SavedObservationPrompt {
  const scientificName = input.scientificName.trim().replace(/\s+/g, ' ');
  const koreanName = input.koreanName?.trim();
  const prompt = input.prompt.trim();
  if (containsForbiddenClaim([scientificName, koreanName ?? '', prompt].join(' '))) {
    throw new Error('식용·약용·효능 표현은 관찰 질문으로 저장할 수 없어요.');
  }
  return savedPromptSchema.parse({
    id: crypto.randomUUID(),
    scientificName,
    ...(koreanName ? { koreanName } : {}),
    prompt,
    savedAt: now.toISOString(),
  });
}

export function hasSavedPrompt(
  existing: readonly SavedObservationPrompt[] | undefined,
  input: Pick<ObservationPromptInput, 'scientificName' | 'prompt'>,
): boolean {
  if (!existing?.length) return false;
  const target = promptKey(input.scientificName, input.prompt);
  return existing.some((item) => promptKey(item.scientificName, item.prompt) === target);
}

export function toggleSavedPrompt(
  existing: readonly SavedObservationPrompt[] | undefined,
  input: ObservationPromptInput,
  now = new Date(),
): SavedObservationPrompt[] {
  const list = existing ? [...existing] : [];
  const target = promptKey(input.scientificName, input.prompt);
  const exists = list.some((item) => promptKey(item.scientificName, item.prompt) === target);
  if (exists) {
    return list.filter((item) => promptKey(item.scientificName, item.prompt) !== target);
  }
  if (list.length >= 20) {
    throw new Error('관찰 질문은 한 기록에 최대 20개까지 저장할 수 있어요.');
  }
  return [...list, createSavedPrompt(input, now)];
}

/** Toggles an observation prompt, persists to IndexedDB unless draft, and returns the latest record. */
export async function persistToggledPrompt(
  record: Observation,
  input: ObservationPromptInput,
  options?: { draft?: boolean },
): Promise<{
  record: Observation;
  added: boolean;
  statusMessage: string;
}> {
  const nextPrompts = toggleSavedPrompt(record.savedPrompts, input);
  const added = nextPrompts.length > (record.savedPrompts?.length ?? 0);
  const updated: Observation = { ...record };
  if (nextPrompts.length > 0) updated.savedPrompts = nextPrompts;
  else delete updated.savedPrompts;
  const statusMessage = added
    ? '다음 산책 관찰 질문을 저장했어요.'
    : '저장한 관찰 질문에서 뺐어요.';
  if (options?.draft) {
    return { record: updated, added, statusMessage };
  }
  const stored = await saveObservation(updated, record.updatedAt);
  const latest = (await readLibrary())?.observations.find((item) => item.id === record.id) ?? stored;
  return { record: latest, added, statusMessage };
}

/** Collects prior prompts from the same Individual Specimen only (never merges by species alone). */
export function collectSpecimenPrompts(
  records: readonly Observation[],
  current: Observation,
): {
  currentPrompts: SavedObservationPrompt[];
  inheritedPrompts: InheritedObservationPrompt[];
} {
  const currentPrompts = current.savedPrompts ? [...current.savedPrompts] : [];
  const seen = new Set(currentPrompts.map((item) => promptKey(item.scientificName, item.prompt)));
  const specimenId = current.specimenId || current.id;
  const inheritedPrompts: InheritedObservationPrompt[] = [];

  const linked = records
    .filter((item) => item.id !== current.id && (item.specimenId || item.id) === specimenId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));

  for (const item of linked) {
    for (const saved of item.savedPrompts ?? []) {
      const key = promptKey(saved.scientificName, saved.prompt);
      if (seen.has(key)) continue;
      seen.add(key);
      inheritedPrompts.push({
        ...saved,
        observationId: item.id,
        observationDate: item.date,
        observationTitle: item.title,
      });
    }
  }

  return { currentPrompts, inheritedPrompts };
}

