// Independently written summaries of the linked sources. Never infer a profile from a genus.
export type SpeciesProfile = {
  scientificName: string;
  facts: { label: string; value: string }[];
  nativeRange: string;
  care: string;
  sources: { title: string; url: string; attribution: string }[];
};

export const speciesProfiles: readonly SpeciesProfile[] = [
  {
    scientificName: 'Acer palmatum',
    facts: [
      { label: '생육 형태', value: '낙엽성 작은 나무' },
      { label: '잎', value: '마주나며 5~9갈래' },
      { label: '꽃 색', value: '붉은색~자주색' },
    ],
    nativeRange: '한국과 일본에 자생해요.',
    care: '나뭇잎 사이로 햇빛이 드는 곳과 촉촉하고 물 빠짐이 좋은 흙이 좋아요. 강한 햇볕이나 건조한 바람에 잎이 마를 수 있어요.',
    sources: [
      {
        title: '단풍나무의 특징과 재배 환경',
        url: 'https://plants.ces.ncsu.edu/plants/acer-palmatum/',
        attribution: 'North Carolina State University Extension · 원문 출처 참조',
      },
      {
        title: 'Acer palmatum의 자생 범위',
        url: 'https://powo.science.kew.org/taxon/927504-1',
        attribution: 'Royal Botanic Gardens, Kew · 분포 자료 CC BY 3.0',
      },
    ],
  },
  {
    scientificName: 'Pinus densiflora',
    facts: [
      { label: '생육 형태', value: '늘푸른 바늘잎 나무' },
      { label: '잎', value: '바늘잎 두 개가 한 묶음' },
      { label: '번식 기관', value: '솔방울' },
    ],
    nativeRange: '한국과 일본, 중국 동북부와 러시아 극동 일부에 자생해요.',
    care: '햇빛이 충분히 들고 물 빠짐이 좋은 곳에서 기를 수 있어요.',
    sources: [
      {
        title: '소나무의 특징과 재배 환경',
        url: 'https://plants.ces.ncsu.edu/plants/pinus-densiflora/',
        attribution: 'North Carolina State University Extension · 원문 출처 참조',
      },
      {
        title: 'Pinus densiflora의 자생 범위',
        url: 'https://powo.science.kew.org/taxon/urn%3Alsid%3Aipni.org%3Anames%3A262894-1',
        attribution: 'Royal Botanic Gardens, Kew · 분포 자료 CC BY 3.0',
      },
    ],
  },
  {
    scientificName: 'Hibiscus syriacus',
    facts: [
      { label: '생육 형태', value: '낙엽성 관목 또는 작은 나무' },
      { label: '잎', value: '어긋나며 흔히 세 갈래' },
      { label: '꽃 색', value: '흰색·분홍색·보라색 등' },
    ],
    nativeRange: '중국 남부와 타이완에 자생해요.',
    care: '햇빛이 잘 들거나 일부 그늘이 지는 곳에서 자라요. 촉촉하면서 물 빠짐이 좋은 흙이 좋아요.',
    sources: [
      {
        title: '무궁화의 특징과 재배 환경',
        url: 'https://plants.ces.ncsu.edu/plants/hibiscus-syriacus/',
        attribution: 'North Carolina State University Extension · 원문 출처 참조',
      },
      {
        title: 'Hibiscus syriacus의 자생 범위',
        url: 'https://powo.science.kew.org/taxon/560890-1',
        attribution: 'Royal Botanic Gardens, Kew · 분포 자료 CC BY 3.0',
      },
    ],
  },
];

export function getSpeciesProfile(scientificName: string, rank: string): SpeciesProfile | undefined {
  if (rank !== 'species') return undefined;
  const key = scientificName.trim().replace(/\s+/g, ' ').toLowerCase();
  return speciesProfiles.find((profile) => profile.scientificName.toLowerCase() === key);
}
