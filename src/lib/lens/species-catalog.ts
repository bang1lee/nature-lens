export type SpeciesFieldTag = '해안·갯벌' | '산림·숲길' | '들풀·길가' | '실내 화분';

export type CuratedSpeciesGuide = {
  scientificName: string;
  aliases?: readonly string[];
  koreanName: string;
  familyKorean: string;
  tagline: string;
  keyFeatures: readonly string[];
  similarSpecies: readonly {
    name: string;
    scientificName?: string;
    difference: string;
  }[];
  seasonStory: string;
  growingBasics: {
    habitatType: 'outdoor' | 'indoor_pot' | 'both';
    light: string;
    water: string;
    soilAndTemp: string;
  };
  suggestedQuestions: readonly string[];
  source: 'curated-catalog';
  safetyNotice: string;
  imagePath?: string;
  fieldTags: readonly SpeciesFieldTag[];
};

const SAFETY_NOTICE =
  '안전 안내: 사진만으로 식물의 먹기 가능 여부나 약성·독성을 판단할 수 없어요. 야외 관찰은 눈으로만 즐겨 주세요.';

export const CURATED_SPECIES_CATALOG: readonly CuratedSpeciesGuide[] = [
  {
    scientificName: 'Acer palmatum',
    aliases: ['Acer amoenum'],
    koreanName: '단풍나무',
    familyKorean: '무환자나무과',
    tagline: '손바닥을 펼친 듯 5~7갈래 잎이 마주 나며 가을 숲을 붉게 물들이는 나무',
    keyFeatures: [
      '두 장의 잎이 줄기 양쪽에 정확히 마주보며 달립니다(대생).',
      '잎이 5~7개의 뾰족한 갈래로 깊게 갈라지고 가장자리에 겹톱니가 있습니다.',
      '열매에 2개의 얇은 날개가 둔각으로 붙어 바람을 타고 빙글빙글 날아갑니다.',
    ],
    similarSpecies: [
      {
        name: '당단풍나무',
        scientificName: 'Acer pseudosieboldianum',
        difference: '잎 갈래가 9~11개로 더 많고 잎자루에 보드라운 솜털이 돋아 있어요.',
      },
      {
        name: '신나무',
        scientificName: 'Acer tataricum',
        difference: '잎이 3갈래 정도로 얕게 갈라지며 중앙 갈래만 유독 길게 뻗습니다.',
      },
    ],
    seasonStory:
      '봄에 붉은빛이 도는 연한 새순과 작은 암적색 꽃이 먼저 얼굴을 내밉니다. 여름 동안 진한 초록빛으로 그늘을 만들고, 가을 밤 기온이 내려가면 엽록소가 물러나며 선명한 붉은빛으로 물듭니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '햇빛이 적당히 들며 한낮 직사광선이 너무 강하지 않은 반그늘',
      water: '물 빠짐이 좋은 토양에서 겉흙이 마를 때 넉넉히',
      soilAndTemp: '약산성~중성의 비옥한 사질양토 · 추위에 강한 편',
    },
    suggestedQuestions: [
      '단풍나무와 당단풍나무를 사진으로 어떻게 구별하나요?',
      '날개 달린 열매는 어느 계절에 볼 수 있나요?',
      '가을에 잎 색이 유독 진해지는 조건은 무엇인가요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    imagePath: '/lens-plants/maple.jpg',
    fieldTags: ['산림·숲길'],
  },
  {
    scientificName: 'Pinus densiflora',
    koreanName: '소나무',
    familyKorean: '소나무과',
    tagline: '붉은빛 도는 나무껍질과 두 가닥 바늘잎이 어우러진 한국의 대표 상록수',
    keyFeatures: [
      '가는 바늘잎이 항상 2개씩 한 잎집에 묶여 자랍니다.',
      '줄기 윗부분 나무껍질이 적갈색으로 얇게 벗겨져 따뜻해 보입니다.',
      '솔방울은 달걀 모양이며 꽃이 핀 다음 해 가을에 갈색으로 익습니다.',
    ],
    similarSpecies: [
      {
        name: '곰솔 (해송)',
        scientificName: 'Pinus thunbergii',
        difference: '나무껍질이 검은빛을 띠고 바늘잎이 소나무보다 더 굵고 뻣뻣하며 겨울눈이 희어요.',
      },
      {
        name: '잣나무',
        scientificName: 'Pinus koraiensis',
        difference: '바늘잎이 2가닥이 아니라 5가닥씩 한 묶음으로 달립니다.',
      },
    ],
    seasonStory:
      '사계절 내내 푸른 잎을 지키며, 4~5월에는 가지 끝에 노란 수꽃이 피어 바람을 타고 꽃가루를 날립니다. 같은 가지 안에서 작년 솔방울과 올해 막 맺힌 작은 솔방울을 나란히 관찰할 수 있습니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '하루 종일 햇빛이 잘 드는 탁 트인 양지',
      water: '건조함에 잘 견디며 물이 고이지 않는 건조~보통 수분',
      soilAndTemp: '배수가 잘되는 모래질 토양 · 추위와 바람에 강함',
    },
    suggestedQuestions: [
      '바늘잎 개수로 소나무와 잣나무를 구별할 수 있나요?',
      '바닷가 곰솔과는 어떤 점이 다른가요?',
      '소나무 솔방울은 익기까지 얼마나 걸리나요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    imagePath: '/lens-plants/pine.jpg',
    fieldTags: ['산림·숲길'],
  },
  {
    scientificName: 'Hibiscus syriacus',
    koreanName: '무궁화',
    familyKorean: '아욱과',
    tagline: '여름부터 초가을까지 매일 아침 새 꽃을 피워 올리는 낙엽 관목',
    keyFeatures: [
      '잎은 어긋나며 가장자리에 뭉뚝한 톱니가 있고 윗부분이 세 갈래로 갈라집니다.',
      '다섯 장의 꽃잎 중심에 진한 붉은빛(단심)이 있고 수술대 기둥이 길게 솟습니다.',
      '꽃 한 송이는 하루 만에 지지만 가지마다 꽃봉오리가 이어져 오래 핍니다.',
    ],
    similarSpecies: [
      {
        name: '부용',
        scientificName: 'Hibiscus mutabilis',
        difference: '잎이 손바닥처럼 훨씬 크고 넓으며 꽃도 무궁화보다 크고 잎에 털이 많아요.',
      },
      {
        name: '접시꽃',
        scientificName: 'Alcea rosea',
        difference: '나무가 아니라 줄기가 곧게 선 한해살이·여러해살이 풀이에요.',
      },
    ],
    seasonStory:
      '7월부터 10월 사이 뜨거운 여름 햇살 아래에서 100일 넘게 매일 새로운 꽃을 피웁니다. 가을에는 달걀 모양의 삭과 열매가 다섯 조각으로 벌어지며 솜털 달린 씨앗이 보입니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '햇빛이 오래 드는 양지 또는 가벼운 반그늘',
      water: '생육기에는 겉흙이 마르면 듬뿍 주고 배수를 유지',
      soilAndTemp: '물 빠짐 좋은 일반 정원토 · 추위에 잘 견디는 편',
    },
    suggestedQuestions: [
      '무궁화 꽃은 왜 하루 만에 오므라드나요?',
      '잎이 세 갈래로 갈라지는 모양을 사진에서 어디서 보나요?',
      '꽃이 진 뒤 남는 열매는 어떻게 생겼나요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['들풀·길가'],
  },
  {
    scientificName: 'Taraxacum officinale',
    aliases: ['Taraxacum sect. Taraxacum', 'Taraxacum platycarpum'],
    koreanName: '민들레',
    familyKorean: '국화과',
    tagline: '땅바닥에 둥글게 퍼진 잎과 밝은 노란 꽃, 하얀 갓털 씨앗으로 친숙한 들꽃',
    keyFeatures: [
      '꽃받침처럼 꽃을 감싼 바깥쪽 총포 조각이 아래로 젖혀지면 서양민들레 계열, 곧게 붙으면 토종 민들레인 경우가 많습니다.',
      '잎 가장자리가 사자 이빨처럼 뾰족하게 파여 땅에 낮게 깔려 자랍니다.',
      '속이 빈 꽃대 하나에 가지치기 없이 꽃 한 송이만 피어납니다.',
    ],
    similarSpecies: [
      {
        name: '토종 민들레',
        scientificName: 'Taraxacum platycarpum',
        difference: '꽃 밑을 감싼 총포가 뒤집어지지 않고 꽃을 단정하게 받치고 있어요.',
      },
      {
        name: '방가지똥',
        scientificName: 'Sonchus oleraceus',
        difference: '키가 훨씬 크고 한 줄기에서 여러 갈래로 나뉘어 여러 꽃이 핍니다.',
      },
    ],
    seasonStory:
      '봄이 오면 길가와 풀밭에서 가장 먼저 노란 꽃을 피우며 벌과 딱정벌레를 부릅니다. 꽃이 지고 나면 수십 개의 하얀 낙하산(관모)이 둥근 공을 이루어 바람을 타고 먼 곳으로 여행합니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '탁 트인 햇빛 아래서 가장 크고 풍성하게 자람',
      water: '자연 강수만으로도 잘 자라며 습지보다 배수 되는 땅 선호',
      soilAndTemp: '길가·잔디밭 등 적응력이 매우 넓음',
    },
    suggestedQuestions: [
      '토종 민들레와 서양민들레를 꽃 뒤쪽만 보고 구별할 수 있나요?',
      '민들레 꽃은 밤이나 비 오는 날 왜 오므라드나요?',
      '꽃대 하나에 꽃이 여러 개 피면 다른 식물인가요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    imagePath: '/lens-plants/dandelion.jpg',
    fieldTags: ['들풀·길가'],
  },
  {
    scientificName: 'Prunus × yedoensis',
    aliases: ['Prunus yedoensis', 'Prunus serrulata'],
    koreanName: '왕벚나무',
    familyKorean: '장미과',
    tagline: '잎보다 먼저 연분홍빛 꽃구름이 가지를 뒤덮는 봄의 전령사',
    keyFeatures: [
      '꽃잎 끝이 살짝 안쪽으로 파여 V자 모양 홈이 있습니다.',
      '어린 꽃자루와 꽃받침통 표면에 짧은 털이 보입니다.',
      '잎이 나올 때 잎자루 윗부분에 붉은 작은 샘돌기(밀선) 두 개가 보입니다.',
    ],
    similarSpecies: [
      {
        name: '산벚나무',
        scientificName: 'Prunus sargentii',
        difference: '꽃과 잎이 거의 같은 시기에 피어나며 꽃자루에 털이 거의 없어요.',
      },
      {
        name: '매화나무',
        scientificName: 'Prunus mume',
        difference: '꽃잎 끝이 둥글고 홈이 없으며, 꽃자루가 거의 없어 가지에 딱 붙어 핍니다.',
      },
    ],
    seasonStory:
      '3월 말에서 4월 초, 아직 잎이 트기 전 나뭇가지마다 3~5송이씩 산형으로 꽃이 만발합니다. 꽃비가 내린 뒤 초록 잎이 자라고 여름에는 작고 까만 버찌 열매가 맺혀 새들의 잔치가 열립니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '햇빛이 풍부한 양지',
      water: '뿌리가 얕아 여름 가뭄 시 적절한 수분 필요',
      soilAndTemp: '배수가 좋고 비옥한 양토 · 전국 도심·산기슭 식재 가능',
    },
    suggestedQuestions: [
      '벚꽃, 매화, 살구꽃을 한눈에 구별하는 방법이 있나요?',
      '잎자루에 있는 작은 붉은 점(밀선)은 무슨 역할을 하나요?',
      '산벚나무와 공원 왕벚나무는 어떻게 다른가요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    imagePath: '/lens-plants/cherry.jpg',
    fieldTags: ['산림·숲길', '들풀·길가'],
  },
  {
    scientificName: 'Ginkgo biloba',
    koreanName: '은행나무',
    familyKorean: '은행나무과',
    tagline: '부채 모양의 잎이 가을마다 선명한 황금빛으로 변하는 살아 있는 화석 나무',
    keyFeatures: [
      '잎맥이 그물 모양이 아니라 부채꼴로 곧게 뻗어 나란히 퍼집니다(차상맥).',
      '잎 한가운데가 깊게 갈라져 두 갈래 나비 날개처럼 보이기도 합니다.',
      '암나무와 수나무가 따로 있으며 가을 노란 열매의 겉껍질에서 특유의 냄새가 납니다.',
    ],
    similarSpecies: [
      {
        name: '튜울립나무 (백합나무)',
        scientificName: 'Liriodendron tulipifera',
        difference: '잎 모양이 옷소매처럼 네 귀퉁이가 뾰족하고 그물맥을 가져요.',
      },
    ],
    seasonStory:
      '중생대부터 거의 모습 그대로 살아남은 독특한 나무입니다. 봄의 연두색 작은 부채 잎이 가을 서리가 내릴 때쯤 황금색 융단으로 변해 거리를 밝힙니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '햇빛을 좋아하며 대기오염·병충해에 매우 강함',
      water: '뿌리가 깊어 비교적 건조함도 잘 견딤',
      soilAndTemp: '깊고 배수 좋은 토양 · 전국 가로수 적합',
    },
    suggestedQuestions: [
      '은행나무 수나무와 암나무를 구별할 수 있나요?',
      '잎맥이 부채처럼 일자로 뻗는 이유가 뭔가요?',
      '은행나무는 왜 살아 있는 화석이라고 불리나요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['산림·숲길', '들풀·길가'],
  },
  {
    scientificName: 'Forsythia koreana',
    aliases: ['Forsythia viridissima'],
    koreanName: '개나리',
    familyKorean: '물푸레나무과',
    tagline: '회색 겨울 가지 끝에 노란 별 모양 꽃을 한가득 매다는 한국 특산 관목',
    keyFeatures: [
      '가지 끝은 땅을 향해 유연하게 활처럼 휘어지며 속이 비어 있거나 계단 모양 칸막이가 있습니다.',
      '꽃잎은 아랫부분이 통으로 이어지고 끝이 4갈래로 깊이 갈라집니다.',
      '한 마디에서 잎이 마주 나며 잎 윗부분에만 톱니가 보입니다.',
    ],
    similarSpecies: [
      {
        name: '영춘화',
        scientificName: 'Jasminum nudiflorum',
        difference: '꽃잎 갈래가 4개가 아니라 6개이고, 줄기 단면이 뚜렷한 사각형을 띱니다.',
      },
      {
        name: '산수유',
        scientificName: 'Cornus officinalis',
        difference: '작은 노란 꽃들이 우산 모양 다발로 뭉쳐 피고 키 큰 나무로 자랍니다.',
      },
    ],
    seasonStory:
      '3월 중순 잎보다 먼저 줄기 마디마다 선명한 노란 꽃이 터져 나오며 봄이 왔음을 알립니다. 가늘고 긴 가지는 흙에 닿으면 마디에서 뿌리가 돋아 자연스럽게 덤불을 이룹니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '햇빛을 받을수록 꽃이 풍성하며 반그늘도 견딤',
      water: '보통 수분으로 튼튼하게 생장',
      soilAndTemp: '척박한 경사면에서도 잘 자람 · 내한성 우수',
    },
    suggestedQuestions: [
      '개나리와 영춘화는 꽃잎 수만으로 구별되나요?',
      '개나리 줄기 속이 비어 있는지 확인하는 특징은 무엇인가요?',
      '꽃이 진 뒤에는 어떤 모습으로 변하나요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['들풀·길가', '산림·숲길'],
  },
  {
    scientificName: 'Rhododendron mucronulatum',
    aliases: ['Rhododendron indicum', 'Rhododendron schlippenbachii'],
    koreanName: '진달래',
    familyKorean: '진달래과',
    tagline: '잎이 나기 전 산등성이를 연보랏빛 분홍으로 물들이는 산의 봄꽃',
    keyFeatures: [
      '꽃받침과 꽃자루에 끈적이는 선모(털)가 없어 손으로 만져도 끈적이지 않습니다.',
      '꽃이 먼저 활짝 핀 뒤에야 비로소 어린 잎이 돋아납니다.',
      '어긋난 잎 양면에 미세한 비늘털이 있고 잎맥이 도드라집니다.',
    ],
    similarSpecies: [
      {
        name: '철쭉 / 산철쭉',
        scientificName: 'Rhododendron schlippenbachii',
        difference: '꽃과 잎이 함께 피어나며 꽃받침이 끈적끈적하고 꽃잎 안쪽에 짙은 반점이 더 뚜렷해요.',
      },
    ],
    seasonStory:
      '산의 돌밭이나 양지바른 능선에서 3~4월에 가장 먼저 분홍 꽃을 틔워 산을 물들입니다. 여름에는 진한 초록 잎이 자라 다음 해 봄을 위한 꽃눈을 붉게 키웁니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '아침 햇살이 잘 드는 산지 능선·반양지',
      water: '습기를 좋아하지만 물이 고이지 않는 환경',
      soilAndTemp: '약산성의 배수 좋은 부엽토 · 추위에 강함',
    },
    suggestedQuestions: [
      '진달래와 철쭉을 사진으로 확실히 구별하는 팁이 있나요?',
      '꽃과 잎이 동시에 보이면 철쭉일 가능성이 높나요?',
      '산에서 진달래가 주로 자라는 위치는 어디인가요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['산림·숲길'],
  },
  {
    scientificName: 'Trifolium repens',
    koreanName: '토끼풀',
    familyKorean: '콩과',
    tagline: '둥근 3장 작은 잎에 하얀 V자 무늬와 동글동글 흰 꽃이 피는 잔디 친구',
    keyFeatures: [
      '잎자루 끝에 보통 3개의 둥근 작은 잎이 달리고, 잎 표면에 옅은 초승달·V자 무늬가 보입니다.',
      '하얀 작은 꽃 수십 송이가 둥글게 모여 한 송이처럼 보입니다(두상화서).',
      '줄기가 땅 위를 기어가며 마디마다 뿌리를 내립니다.',
    ],
    similarSpecies: [
      {
        name: '괭이밥',
        scientificName: 'Oxalis corniculata',
        difference: '잎 3장이 하트 모양으로 깊이 파여 있고 꽃이 흰색이 아니라 작은 노란색이에요.',
      },
      {
        name: '붉은토끼풀',
        scientificName: 'Trifolium pratense',
        difference: '꽃 색이 자주빛·분홍빛이며 키가 더 솟아올라 자랍니다.',
      },
    ],
    seasonStory:
      '봄부터 가을까지 공원 풀밭을 덮으며 꿀벌에게 소중한 꿀을 내어 줍니다. 밤이 되면 세 장의 잎이 서로 마주 접히며 잠을 자는 수면 운동을 관찰할 수 있습니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '햇빛이 잘 드는 풀밭·양지',
      water: '건조에 비교적 강하나 여름에는 촉촉한 풀밭 선호',
      soilAndTemp: '다양한 토양에서 뿌리혹박테리아와 공생하며 생장',
    },
    suggestedQuestions: [
      '토끼풀과 하트 잎 괭이밥은 어떻게 다른가요?',
      '밤에 토끼풀 잎이 오므라드는 모습이 진짜 있나요?',
      '네잎 클로버는 왜 가끔 나타나는 건가요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['들풀·길가'],
  },
  {
    scientificName: 'Setaria viridis',
    koreanName: '강아지풀',
    familyKorean: '벼과',
    tagline: '보슬보슬한 원통형 이삭이 바람 따라 흔들리는 길가의 여름·가을 풀',
    keyFeatures: [
      '이삭 주위에 긴 초록빛 또는 보랏빛 센털이 빽빽하게 솟아 강아지 꼬리처럼 부드러워 보입니다.',
      '잎은 길쭉한 선 모양이며 잎몸과 줄기 사이 잎집 경계에 털 줄이 있습니다.',
      '줄기 아랫부분 마디가 땅에 닿아 꺾이며 가지를 치는 경우가 많습니다.',
    ],
    similarSpecies: [
      {
        name: '수크령',
        scientificName: 'Pennisetum alopecuroides',
        difference: '전체 크기와 이삭이 훨씬 크고 길며 짙은 자줏빛 털을 띠는 경우가 많아요.',
      },
      {
        name: '금강아지풀',
        scientificName: 'Setaria pumila',
        difference: '센털이 연한 초록색이 아니라 황금빛·주황빛을 띠고 이삭이 더 굵고 짧아요.',
      },
    ],
    seasonStory:
      '초여름부터 자라 7~9월 사이 길가와 빈터마다 복슬복슬한 꽃차례를 올립니다. 가을 햇살 아래 이삭이 점차 연한 황금색으로 익으면 작은 새들이 씨앗을 찾으러 날아옵니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '햇빛이 강한 길가와 빈터',
      water: '건조함과 비를 모두 잘 견디는 강인한 한해살이풀',
      soilAndTemp: '모래땅·자갈길 틈새 등 토양을 가리지 않음',
    },
    suggestedQuestions: [
      '강아지풀과 금강아지풀은 털 색깔로 구별하나요?',
      '강아지풀 이삭의 털은 실제로 만지면 부드러운가요?',
      '비슷하게 생긴 수크령과는 크기 차이가 많이 나나요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['들풀·길가'],
  },
  {
    scientificName: 'Artemisia indica',
    aliases: ['Artemisia princeps'],
    koreanName: '쑥',
    familyKorean: '국화과',
    tagline: '잎 뒷면의 보송보송한 흰 솜털과 짙은 풀향기로 친숙한 여러해살이풀',
    keyFeatures: [
      '잎 앞면은 짙은 초록이지만 뒤집어 보면 하얗고 보드라운 거미줄 솜털이 빽빽합니다.',
      '잎이 깃털 모양으로 깊이 3~5갈래 갈라집니다.',
      '줄기 꼭대기에 작고 수수한 꽃들이 모여 8~9월경 핍니다.',
    ],
    similarSpecies: [
      {
        name: '돼지풀',
        scientificName: 'Ambrosia artemisiifolia',
        difference: '돼지풀은 잎 뒷면이 하얀 솜털 없이 앞뒷면 모두 연한 녹색이고 향이 거의 없어요.',
      },
    ],
    seasonStory:
      '봄에는 땅속줄기에서 어린 잎이 올라와 군락을 이루고, 여름을 거쳐 키가 60~100cm까지 자랍니다. 초가을에는 잎겨드랑이마다 아주 작은 원추형 꽃이 무수히 달려 바람을 타고 꽃가루를 날립니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '햇빛이 잘 드는 들판과 둔치',
      water: '일반적인 토양 습도에서 땅속줄기로 활발히 번식',
      soilAndTemp: '배수 좋은 사질양토 · 추위에 매우 강함',
    },
    suggestedQuestions: [
      '쑥과 외래식물 돼지풀은 잎 뒷면만 보면 구별할 수 있나요?',
      '쑥의 꽃은 어떤 모습으로 언제 피나요?',
      '어린 잎과 여름 다 자란 잎은 모양이 달라지나요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['들풀·길가'],
  },
  {
    scientificName: 'Rosa multiflora',
    koreanName: '찔레꽃',
    familyKorean: '장미과',
    tagline: '초여름 산기슭에 은은한 향기와 하얀 다섯 잎 꽃을 가득 피우는 덩굴 관목',
    keyFeatures: [
      '가지에 뾰족한 가시가 군데군데 돋아 있고 잎자루 양쪽 턱잎 가장자리에 빗살 같은 털이 있습니다.',
      '작은 잎 5~9장이 깃털 모양으로 마주 붙어 한 잎을 이룹니다.',
      '5~6월 가지 끝에 순백색(드물게 연분홍) 5장 꽃잎이 무리 지어 핍니다.',
    ],
    similarSpecies: [
      {
        name: '해당화',
        scientificName: 'Rosa rugosa',
        difference: '주로 바닷가 모래밭에 자라며 꽃이 훨씬 크고 진한 자줏빛 분홍색이며 가시가 빽빽해요.',
      },
    ],
    seasonStory:
      '5월 아까시나무 꽃이 필 무렵 맑고 달콤한 향기로 산책길을 채웁니다. 가을에는 콩알만 한 열매가 윤기 나는 빨간빛으로 익어 겨울까지 가지에 남아 야생 새들의 귀한 양식이 됩니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '산기슭·개울가의 햇빛이 잘 드는 곳',
      water: '너무 마르지 않는 자연 토양',
      soilAndTemp: '배수 좋은 사질양토 · 추위에 강함',
    },
    suggestedQuestions: [
      '찔레꽃과 장미 잎의 빗살 턱잎은 어떻게 확인하나요?',
      '가을에 빨갛게 익는 찔레 열매는 언제까지 붙어 있나요?',
      '야생 장미류인 해당화와 어떤 차이가 있나요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['산림·숲길', '들풀·길가'],
  },
  {
    scientificName: 'Cosmos bipinnatus',
    koreanName: '코스모스',
    familyKorean: '국화과',
    tagline: '실처럼 가는 잎과 하늘하늘한 여덟 장 꽃잎으로 가을 들판을 채우는 꽃',
    keyFeatures: [
      '가느다란 줄기에서 마주 난 잎이 다시 실처럼 가늘게 두 번 갈라집니다.',
      '분홍·흰색·자주색 혀꽃잎이 보통 8장이고 끝이 얕게 물결처럼 3갈래 패여 있습니다.',
      '꽃잎 중심 노란 원반에는 수많은 작은 통꽃이 모여 있습니다.',
    ],
    similarSpecies: [
      {
        name: '노랑코스모스 (황화코스모스)',
        scientificName: 'Cosmos sulphureus',
        difference: '꽃이 선명한 주황·노란빛이며 잎이 실처럼 가늘지 않고 훨씬 넓게 갈라집니다.',
      },
      {
        name: '금계국',
        scientificName: 'Coreopsis drummondii',
        difference: '꽃이 짙은 노란색이고 키가 더 작으며 초여름부터 일찍 피어납니다.',
      },
    ],
    seasonStory:
      '낮의 길이가 짧아지는 가을을 느끼고 일제히 꽃을 피우는 단일식물입니다. 한 송이처럼 보이는 코스모스 꽃은 사실 수십 개의 작은 꽃이 모인 꽃다발(두상화서)로, 나비와 벌이 쉴 새 없이 찾아옵니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '직사광선이 잘 드는 양지',
      water: '건조에도 잘 버티며 과습만 피하면 튼튼함',
      soilAndTemp: '거름이 너무 많으면 줄기만 웃자라므로 일반 흙이 적합',
    },
    suggestedQuestions: [
      '코스모스와 황화코스모스는 잎 모양도 완전히 다른가요?',
      '코스모스가 가을에만 많이 피는 이유는 무엇인가요?',
      '꽃잎 가운데 노란 부분은 꽃인가요 씨앗인가요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['들풀·길가'],
  },
  {
    scientificName: 'Monstera deliciosa',
    koreanName: '몬스테라',
    familyKorean: '천남성과',
    tagline: '빛을 아래쪽 잎까지 나누어 주려 구멍과 갈래를 만든 열대 관엽 식물',
    keyFeatures: [
      '어린 잎은 둥근 하트 모양이지만 자랄수록 잎 가장자리가 깊게 갈라지고 안쪽에 타원형 구멍(천공)이 생깁니다.',
      '줄기 마디마다 굵고 단단한 공기뿌리(기근)가 밖으로 뻗어 나옵니다.',
      '잎 표면이 넓고 도톰하며 광택 있는 진초록빛입니다.',
    ],
    similarSpecies: [
      {
        name: '셀렘 (필로덴드론 셀로우)',
        scientificName: 'Thaumatophyllum bipinnatifidum',
        difference: '잎에 뚫린 동그란 구멍 없이 가장자리만 물결처럼 깊게 갈라져요.',
      },
      {
        name: '몬스테라 아단소니',
        scientificName: 'Monstera adansonii',
        difference: '잎 가장자리가 뚫리지 않고 잎 안쪽에만 창문 같은 구멍들이 모여 있어요.',
      },
    ],
    seasonStory:
      '원래 열대 우림의 큰 나무 아래서 자라던 덩굴 식물로, 위쪽 큰 잎에 구멍을 내어 비바람을 흘려보내고 아래쪽 잎에도 햇빛이 닿게 진화했습니다. 새 잎은 둥글게 말린 채 솟아올라 며칠에 걸쳐 천천히 펼쳐집니다.',
    growingBasics: {
      habitatType: 'indoor_pot',
      light: '커튼을 거친 밝은 간접광 (한여름 직사광선은 잎이 탈 수 있음)',
      water: '겉흙이 2~3cm 정도 말랐을 때 화분 밑으로 물이 빠질 만큼 흠뻑',
      soilAndTemp: '배수 좋은 펄라이트·바크 혼합 흙 · 실내 적정 온도 18~27°C',
    },
    suggestedQuestions: [
      '몬스테라 잎에 왜 구멍이 뚫리는지 생태적 이유가 궁금해요.',
      '줄기에서 나온 긴 공기뿌리는 어떻게 관리하나요?',
      '어린 잎에 구멍이 안 보이는 이유는 무엇인가요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    imagePath: '/lens-plants/monstera.jpg',
    fieldTags: ['실내 화분'],
  },
  {
    scientificName: 'Epipremnum aureum',
    koreanName: '스킨답서스',
    familyKorean: '천남성과',
    tagline: '빛의 양에 따라 잎 무늬가 달라지며 실내에서도 강인하게 자라는 덩굴 식물',
    keyFeatures: [
      '매끈하고 두꺼운 하트 모양 잎에 노란색이나 연두색 불규칙한 마블링 무늬가 들어갑니다.',
      '줄기 마디마다 작은 갈색 뿌리 돌기가 있어 흙에서도, 물에서도 새 뿌리를 잘 내립니다.',
      '기둥이나 지지대를 타고 올라갈수록 잎 크기가 커지는 특성이 있습니다.',
    ],
    similarSpecies: [
      {
        name: '하트호야 / 필로덴드론 옥시카르디움',
        scientificName: 'Philodendron hederaceum',
        difference: '새 잎이 나올 때 붉은빛 보호막(턱잎)을 남기고 잎이 좀 더 얇고 뾰족해요.',
      },
    ],
    seasonStory:
      '빛이 적은 실내에서도 천천히 자라지만, 밝은 창가에 두면 잎의 노란빛·하얀빛 무늬가 훨씬 선명해집니다. 어두운 곳에 오래 두면 광합성을 늘리기 위해 무늬가 사라지고 온통 짙은 녹색 잎이 나옵니다.',
    growingBasics: {
      habitatType: 'indoor_pot',
      light: '실내 밝은 간접광 (낮은 광량에서도 잘 견딤)',
      water: '겉흙이 마르면 충분히 주되 화분 받침 물은 비워 과습 예방',
      soilAndTemp: '배수 좋은 일반 관엽 분갈이흙 · 15~26°C (겨울 10°C 이하 주의)',
    },
    suggestedQuestions: [
      '빛이 부족하면 잎의 무늬가 사라진다는 게 사실인가요?',
      '줄기 마디를 물에 꽂으면 정말 뿌리가 자라나요?',
      '닮은 필로덴드론 옥시카르디움과 어떻게 구분하나요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['실내 화분'],
  },
  {
    scientificName: 'Suaeda japonica',
    koreanName: '칠면초',
    familyKorean: '명아주과',
    tagline: '갯벌의 염분을 견디며 계절 따라 초록에서 진한 자줏빛으로 색이 변하는 염생식물',
    keyFeatures: [
      '작은 곤봉 모양의 도톰한 다육질 잎이 줄기에 빽빽이 어긋납니다.',
      '봄과 여름에는 싱그러운 초록빛을 띠다가 가을이 되면 붉은빛과 진한 자줏빛으로 물듭니다.',
      '잎이 끝으로 갈수록 넓어지는 주걱형 원통 모양을 보입니다.',
    ],
    similarSpecies: [
      {
        name: '해홍나물',
        scientificName: 'Suaeda maritima',
        difference: '잎이 끝으로 갈수록 가늘고 뾰족한 실 모양에 가까우며 키가 조금 더 크게 자라요.',
      },
      {
        name: '퉁퉁마디',
        scientificName: 'Salicornia europaea',
        difference: '잎이 겉으로 드러나지 않고 줄기가 마디마다 굵어져 선인장처럼 보입니다.',
      },
    ],
    seasonStory:
      '서해안 갯벌 바깥쪽 펄 위에 붉은 융단을 깐 듯 넓은 군락을 이룹니다. 칠면조처럼 계절에 따라 잎 색이 일곱 번 변한다는 뜻에서 이름 붙었으며, 갯벌의 염분과 밀물 변화를 이겨내는 대표적인 염생식물입니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '햇빛이 온종일 내리쬐는 탁 트인 해안 갯벌',
      water: '바닷물 만조 때 물이 들락날락하는 염습지 환경',
      soilAndTemp: '미세한 진흙질(펄) 염분 토양 · 바닷바람 적응 우수',
    },
    suggestedQuestions: [
      '칠면초 잎은 가을에 왜 진한 붉은빛으로 변하나요?',
      '비슷하게 갯벌에 사는 해홍나물과는 잎 모양이 어떻게 다른가요?',
      '칠면초는 짜디짠 바닷물 속에서 어떻게 물기를 지키나요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['해안·갯벌'],
  },
  {
    scientificName: 'Suaeda maritima',
    koreanName: '해홍나물',
    familyKorean: '명아주과',
    tagline: '바닷가 갯벌 가장자리에서 뾰족한 다육질 잎을 뻗어 올리는 붉은 염생식물',
    keyFeatures: [
      '줄기가 곧게 서거나 비스듬히 자라며 가늘고 끝이 뾰족한 반원기둥 모양 잎을 달고 있습니다.',
      '여름에는 청록빛을 띠다 가을로 접어들면 잎과 줄기가 함께 붉게 물들어 갯벌 풍경을 수놓습니다.',
      '잎겨드랑이마다 3~5송이의 아주 작은 녹색 꽃이 여름 후반부터 핍니다.',
    ],
    similarSpecies: [
      {
        name: '칠면초',
        scientificName: 'Suaeda japonica',
        difference: '칠면초는 잎 끝이 뭉툭한 곤봉 모양이지만 해홍나물은 잎 끝이 가늘게 뾰족해요.',
      },
    ],
    seasonStory:
      '당진 왜목마을과 서천 갯벌처럼 조수 간만의 차가 큰 서해안 염습지에서 칠면초 곁에 나란히 자랍니다. 두 식물의 잎 끝 모양과 가지 뻗음을 사진으로 확대해 비교하면 현장에서 쉽게 구별할 수 있어요.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '맑은 해안 햇빛이 잘 드는 염습지 양지',
      water: '밀물과 썰물이 닿는 바닷가 축축한 갯벌',
      soilAndTemp: '염분이 있는 모래혼합 펄 땅 · 서해안 해안 적응',
    },
    suggestedQuestions: [
      '칠면초와 해홍나물 잎 끝의 결정적 차이는 무엇인가요?',
      '해홍나물의 작은 꽃은 줄기 어느 부분에서 피나요?',
      '갯벌 식물들이 통통한 다육질 잎을 가진 이유는 무엇인가요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['해안·갯벌'],
  },
  {
    scientificName: 'Rosa rugosa',
    koreanName: '해당화',
    familyKorean: '장미과',
    tagline: '바닷가 모래언덕에 선명한 붉은 자줏빛 꽃을 피우고 거친 해풍을 막아주는 야생 장미',
    keyFeatures: [
      '잎 앞면에 깊은 주름이 뚜렷하게 잡혀 있고 뒷면에는 보드라운 털이 빽빽합니다.',
      '줄기 전체에 크고 작은 가시와 잔털이 촘촘히 돋아 모래바람을 견딥니다.',
      '5~7월 지름 6~9cm의 크고 진한 자줏빛 분홍 꽃이 피고, 뒤이어 둥글납작한 붉은 열매가 맺힙니다.',
    ],
    similarSpecies: [
      {
        name: '찔레꽃',
        scientificName: 'Rosa multiflora',
        difference: '찔레꽃은 꽃이 훨씬 작고 하얀색이며 내륙 산기슭과 냇가에서 주로 자라요.',
      },
      {
        name: '돌가시나무',
        scientificName: 'Rosa luciae',
        difference: '바위나 땅바닥을 낮게 기어가며 자라고 꽃 색깔이 흰색이에요.',
      },
    ],
    seasonStory:
      '굴업도 해변 사구와 서해안 모래언덕의 든든한 지킴이입니다. 뿌리가 모래 속 깊이 넓게 퍼져 모래언덕이 바람과 파도에 쓸려 내려가지 않도록 잡아주며, 늦봄마다 향기로운 꽃으로 벌들을 부릅니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '바닷가 모래밭의 강한 직사광선',
      water: '모래 물 빠짐이 좋지만 뿌리를 깊게 내려 수분을 유지',
      soilAndTemp: '바닷가 모래땅과 염분·강풍에 매우 강함',
    },
    suggestedQuestions: [
      '해당화 잎 표면에 주름이 유독 많은 이유는 무엇인가요?',
      '찔레꽃과 해당화는 꽃 색과 자라는 곳 말고 또 어떤 차이가 있나요?',
      '바닷가 모래언덕에서 해당화가 하는 생태적 역할은 무엇인가요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['해안·갯벌'],
  },
  {
    scientificName: 'Calystegia soldanella',
    koreanName: '갯메꽃',
    familyKorean: '메꽃과',
    tagline: '뜨거운 바닷가 모래 위를 뻗으며 동글동글 윤기 나는 잎과 연분홍 나팔꽃을 피우는 풀',
    keyFeatures: [
      '잎이 두껍고 매끄러운 윤기가 흐르는 콩팥 모양으로 수분 증발을 막아줍니다.',
      '땅속줄기가 모래 아래로 길게 기어가며 모래 언덕을 그물처럼 붙잡아 줍니다.',
      '5~6월 사이 지름 4~5cm의 연분홍 나팔 모양 꽃이 아침 햇살을 받아 활짝 핍니다.',
    ],
    similarSpecies: [
      {
        name: '메꽃',
        scientificName: 'Calystegia sepium',
        difference: '메꽃은 내륙 길가에서 다른 풀을 감고 오르며 잎이 가늘고 긴 창 모양이에요.',
      },
      {
        name: '애기메꽃',
        scientificName: 'Calystegia hederacea',
        difference: '잎 밑부분 양쪽 귀가 뾰족하게 옆으로 뻗고 꽃 크기가 더 작습니다.',
      },
    ],
    seasonStory:
      '굴업도 목기미 해변처럼 파도와 바람이 모래를 실어 나르는 바닷가 모래밭에서 흔히 만납니다. 다른 나팔꽃·메꽃 가족과 달리 감고 올라갈 나무가 없는 모래땅을 낮게 기어가며 반짝이는 분홍 꽃을 피웁니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '가림막 없는 해안 사구 직사광선',
      water: '모래 속 습기를 긴 땅속줄기로 흡수',
      soilAndTemp: '배수가 빠른 해안 사질토 · 염분과 건조 적응',
    },
    suggestedQuestions: [
      '갯메꽃 잎이 일반 메꽃보다 두껍고 반짝이는 이유는 무엇인가요?',
      '갯메꽃은 왜 덩굴을 감고 올라가지 않고 모래 위를 기어가나요?',
      '메꽃과 갯메꽃의 잎 모양을 사진으로 어떻게 구별하나요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['해안·갯벌'],
  },
  {
    scientificName: 'Morus alba',
    koreanName: '뽕나무',
    familyKorean: '뽕나무과',
    tagline: '한 나무에서도 갈라진 잎과 둥근 잎이 함께 달리고 누에의 보금자리가 되는 숲의 연결 나무',
    keyFeatures: [
      '같은 가지 안에서도 달걀 모양 잎과 3~5갈래 깊게 패인 잎이 나란히 달리기도 합니다.',
      '주로 암꽃과 수꽃이 서로 다른 나무에 피는 암수딴그루 특성을 관찰할 수 있습니다.',
      '초여름 작고 둥근 열매들이 모여 자라 녹색에서 붉은색, 짙은 검은보라색으로 익어갑니다.',
    ],
    similarSpecies: [
      {
        name: '산뽕나무',
        scientificName: 'Morus bombycis',
        difference: '잎 끝이 길고 뾰족하게 꼬리처럼 뻗으며 암꽃의 암술대가 길게 돋아 있어요.',
      },
      {
        name: '닥나무',
        scientificName: 'Broussonetia kazinoki',
        difference: '잎 표면에 거친 털이 많고 겨울 눈과 잎자루 모양, 둥근 공 모양 열매가 달라요.',
      },
    ],
    seasonStory:
      '안성 오흥리 자연캠프에서 가장 오래 사랑받는 숲 해설 나무입니다. 잎에서 누에로, 누에의 고치에서 실로 이어지는 생태의 연결고리를 보여 주며, 봄의 수꽃 이삭과 초여름 오디 색 변화를 가까이 관찰하기 좋습니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '햇빛이 잘 드는 산기슭·농촌 마을 둑길',
      water: '배수가 좋은 땅에서 비와 햇볕으로 튼튼하게 성장',
      soilAndTemp: '양지바른 비옥한 양토 · 전국 야산·시골길 생육',
    },
    suggestedQuestions: [
      '뽕나무 한 그루에서 왜 갈라진 잎과 안 갈라진 잎이 함께 나오나요?',
      '뽕나무 수꽃과 암꽃은 어떻게 생겼고 같은 나무에 피나요?',
      '뽕나무와 산뽕나무 잎 끝 모양은 어떻게 다른가요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['산림·숲길', '들풀·길가'],
  },
  {
    scientificName: 'Quercus variabilis',
    koreanName: '굴참나무',
    familyKorean: '참나무과',
    tagline: '깊이 팬 두꺼운 코르크 나무껍질과 잎 뒷면의 별 모양 하얀 털이 도드라진 참나무',
    keyFeatures: [
      '줄기 나무껍질이 두꺼운 스펀지 같은 코르크층으로 깊게 갈라져 손끝 촉감이 아주 독특합니다.',
      '잎 앞면은 윤기 있는 짙은 녹색이지만 뒤집으면 미세한 털 때문에 회백색으로 보입니다.',
      '길쭉한 잎 가장자리 바늘 모양 돌기(거치) 끝까지 엽록소 없이 가시처럼 뾰족합니다.',
    ],
    similarSpecies: [
      {
        name: '상수리나무',
        scientificName: 'Quercus acutissima',
        difference: '잎 모양은 거의 같지만 잎 뒷면이 회백색이 아닌 연한 녹색이고 껍질 코르크가 얇아요.',
      },
      {
        name: '신갈나무',
        scientificName: 'Quercus mongolica',
        difference: '잎자루가 거의 없고 잎 가장자리에 물결 같은 둥근 톱니가 있어요.',
      },
    ],
    seasonStory:
      '금수원 뒷산과 오흥리 숲길 오감 미션 중 촉각 탐사(나무껍질 만지기)의 단골 주인공입니다. 산불과 추위로부터 줄기를 지키는 두꺼운 코르크 껍질을 가만히 만져 보고, 바닥에 떨어진 도토리 모자(깍정이)도 살펴보세요.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '햇빛이 고르게 드는 낮은 산지 능선과 양지',
      water: '건조한 산능선에서도 깊은 뿌리로 잘 버팀',
      soilAndTemp: '배수가 잘되는 산림 토양 · 전국 양지 산지',
    },
    suggestedQuestions: [
      '굴참나무 껍질이 다른 참나무보다 두껍고 푹신한 이유는 뭔가요?',
      '굴참나무와 상수리나무를 잎 뒷면만 보고 구별할 수 있나요?',
      '도토리를 감싼 털북숭이 모자(깍정이)는 무슨 역할을 하나요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['산림·숲길'],
  },
  {
    scientificName: 'Pinus thunbergii',
    aliases: ['Pinus thunbergii Parl.'],
    koreanName: '곰솔 (해송)',
    familyKorean: '소나무과',
    tagline: '거친 바닷바람과 소금기를 막아주며 검은빛 나무껍질과 하얀 겨울눈을 가진 바닷가 소나무',
    keyFeatures: [
      '바늘잎이 2개씩 묶여 나며 내륙 소나무보다 더 굵고 짙은 초록빛이고 끝이 단단합니다.',
      '줄기 나무껍질이 붉은빛이 아니라 어두운 흑갈색으로 거북 등처럼 갈라집니다.',
      '가지 끝의 겨울눈(동아)이 선명한 회백색·은백색을 띠어 붉은 소나무 겨울눈과 대조됩니다.',
    ],
    similarSpecies: [
      {
        name: '소나무 (적송)',
        scientificName: 'Pinus densiflora',
        difference: '윗줄기 껍질이 붉은빛을 띠고 바늘잎이 더 가늘고 부드러우며 겨울눈이 적갈색이에요.',
      },
    ],
    seasonStory:
      '당진 왜목마을 해안 탐사로와 굴업도 언덕에서 바다 쪽 매서운 바람을 맨몸으로 막아주는 방풍림 나무입니다. 나무껍질 색과 가지 끝 겨울눈의 하얀 모자만 확인해도 내륙 소나무와 단번에 구분할 수 있습니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '해풍이 불어오는 바닷가 양지',
      water: '모래땅과 해안 건조에도 매우 강인함',
      soilAndTemp: '염분·바람에 강한 해안 사질토양',
    },
    suggestedQuestions: [
      '곰솔을 왜 흑송이나 해송이라고도 부르나요?',
      '바닷가 곰솔과 숲속 소나무는 겨울눈 색깔만 봐도 구별되나요?',
      '해안 방풍림이 모래언덕과 들판에 어떤 도움을 주나요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['해안·갯벌', '산림·숲길'],
  },
  {
    scientificName: 'Pueraria montana',
    aliases: ['Pueraria lobata'],
    koreanName: '칡',
    familyKorean: '콩과',
    tagline: '손바닥만 한 세 장 잎이 어우러져 숲 가장자리를 힘차게 감고 오르는 콩과 덩굴 식물',
    keyFeatures: [
      '굵은 덩굴줄기에 갈색 털이 촘촘히 나 있고 잎자루 끝에 커다란 잎 3장이 한 조로 달립니다.',
      '잎 뒷면에 은빛을 띤 부드러운 잔털이 돋아 바람이 불면 반짝입니다.',
      '8월 무렵 잎겨드랑이에서 자주빛 분홍 꽃이 위로 솟은 꽃대에 빽빽이 핍니다.',
    ],
    similarSpecies: [
      {
        name: '돌콩',
        scientificName: 'Glycine soja',
        difference: '잎 크기가 칡보다 몇 배 더 작고 가늘며 줄기도 실처럼 가늘어요.',
      },
      {
        name: '새콩',
        scientificName: 'Amphicarpaea bracteata',
        difference: '줄기 털이 부드럽고 작은 잎이 훨씬 얇으며 그늘진 숲속에서도 잘 자라요.',
      },
    ],
    seasonStory:
      '산과 들의 경계에서 햇빛을 향해 빠르게 자라는 덩굴 식물입니다. 큰 잎 세 장을 넓게 펼쳐 햇살을 모으며, 콩과 식물답게 뿌리혹박테리아와 함께 척박한 비탈길 토양을 기름지게 만듭니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '햇빛이 강한 산가장자리·비탈면 양지',
      water: '깊고 굵은 뿌리로 건조를 잘 견딤',
      soilAndTemp: '산기슭 자갈땅·양토 등 척박지 적응 우수',
    },
    suggestedQuestions: [
      '칡 줄기가 감고 올라가는 방향에 일정한 규칙이 있나요?',
      '비바람에 칡 잎이 뒤집힐 때 은빛으로 보이는 이유는 뭔가요?',
      '콩과 식물인 칡의 열매는 어떤 모양으로 맺히나요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['산림·숲길', '들풀·길가'],
  },
  {
    scientificName: 'Viola mandshurica',
    aliases: ['Viola patrinii'],
    koreanName: '제비꽃',
    familyKorean: '제비꽃과',
    tagline: '제비가 돌아오는 봄에 짙은 보라색 나비 같은 꽃을 땅 가까이 피워 올리는 들꽃',
    keyFeatures: [
      '원줄기 없이 뿌리에서 긴 주걱·피침 모양 잎들이 뭉쳐 나오며 잎자루 윗부분에 좁은 날개가 있습니다.',
      '5장의 보라색 꽃잎 중 맨 아래 꽃잎 뒤쪽에 가느다란 꿀주머니(거)가 쏙 나와 있습니다.',
      '봄이 지난 여름에는 꽃잎을 열지 않고 스스로 씨앗을 맺는 닫힌꽃(폐쇄화)을 피우기도 합니다.',
    ],
    similarSpecies: [
      {
        name: '고깔제비꽃',
        scientificName: 'Viola rossii',
        difference: '어린 잎 양쪽 밑부분이 안쪽으로 말려 고깔처럼 보이고 꽃이 연한 자주·분홍빛이에요.',
      },
      {
        name: '흰제비꽃',
        scientificName: 'Viola patrinii',
        difference: '꽃 색이 순백색에 가까우며 아래 꽃잎에만 연보라 줄무늬가 보여요.',
      },
    ],
    seasonStory:
      '봄볕이 따뜻한 오흥리 풀밭과 산길 틈새에서 나지막하게 고개를 내밉니다. 개미가 좋아하는 달콤한 종자 부속체(엘라이오솜)가 씨앗에 붙어 있어, 개미들이 씨앗을 물고 다니며 먼 곳까지 퍼뜨려 줍니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '봄에는 햇빛이 잘 들고 여름엔 가벼운 반그늘',
      water: '배수가 잘되면서 촉촉한 풀밭 토양',
      soilAndTemp: '부엽토 섞인 양토 · 추위에 강한 여러해살이풀',
    },
    suggestedQuestions: [
      '제비꽃 씨앗은 어떻게 개미의 도움을 받아 퍼지나요?',
      '꽃이 졌는데도 여름에 씨앗이 생기는 닫힌꽃이 뭔가요?',
      '보라색 제비꽃 꽃잎 뒤쪽에 뾰족한 주머니는 무엇인가요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['들풀·길가', '산림·숲길'],
  },
  {
    scientificName: 'Phragmites australis',
    koreanName: '갈대',
    familyKorean: '벼과',
    tagline: '갯벌 물가와 습지에 키 높게 무리 지어 서서 바람 따라 은빛·갈색 꽃이삭을 흔드는 풀',
    keyFeatures: [
      '물가·갯벌 습지에서 키 1.5~3m까지 자라며 줄기 속이 비어 있고 마디가 뚜렷합니다.',
      '가을 꽃차례가 처음에는 자줏빛 갈색이었다가 익으면서 솜털이 돋아 은빛·회백색으로 변합니다.',
      '잎이 줄기를 감싸는 잎혀 자리에 얇은 막 대신 흰 털이 빽빽한 줄이 보입니다.',
    ],
    similarSpecies: [
      {
        name: '억새',
        scientificName: 'Miscanthus sinensis',
        difference: '억새는 물가가 아닌 마른 산비탈·능선에 주로 자라고 잎 가운데 흰 잎맥 줄이 뚜렷해요.',
      },
      {
        name: '달뿌리풀',
        scientificName: 'Phragmites japonica',
        difference: '갈대보다 키가 작고 마디에서 긴 땅 위 기는줄기를 뻗어 돌밭을 기어가요.',
      },
    ],
    seasonStory:
      '오흥리 습지와 서해안 갯벌 바깥쪽을 지키는 물가의 수호자입니다. 빽빽한 갈대밭은 물속 오염물질을 걸러 내고 물새와 작은 물고기·게들의 안전한 쉼터가 되며, 가을 바람소리 미션에서 들려주는 바스락 소리가 일품입니다.',
    growingBasics: {
      habitatType: 'outdoor',
      light: '탁 트인 습지·하천변 양지',
      water: '물기가 많은 습지나 기수역(민물+바닷물)에서도 잘 자람',
      soilAndTemp: '진흙·모래습지 · 한국 전역 물가 자생',
    },
    suggestedQuestions: [
      '갈대와 억새를 사진만 보고 확실하게 구별하는 3가지 기준이 있나요?',
      '갯벌 물가에 갈대밭이 많으면 생태계에 어떤 점이 좋나요?',
      '갈대 줄기 속이 비어 있는 구조가 바람에 어떤 도움이 되나요?',
    ],
    source: 'curated-catalog',
    safetyNotice: SAFETY_NOTICE,
    fieldTags: ['해안·갯벌', '들풀·길가'],
  },
];

function normalizeKey(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function matchExactGuide<T extends { scientificName: string }>(scientificName: string, guide?: T | null): T | null {
  return guide && normalizeKey(scientificName) === normalizeKey(guide.scientificName) ? guide : null;
}

export function findCuratedGuide(scientificName?: string, commonName?: string): CuratedSpeciesGuide | null {
  const sci = scientificName ? normalizeKey(scientificName) : '';
  const com = commonName ? normalizeKey(commonName) : '';

  if (sci) {
    for (const item of CURATED_SPECIES_CATALOG) {
      if (normalizeKey(item.scientificName) === sci) return item;
      if (item.aliases?.some((a) => normalizeKey(a) === sci)) return item;
    }
    const parts = sci.split(' ').slice(0, 2).join(' ');
    for (const item of CURATED_SPECIES_CATALOG) {
      if (normalizeKey(item.scientificName) === parts) return item;
    }
    // Scientific name was specified cleanly but does not match curated catalog: never hijack via commonName substring!
    return null;
  }
  if (com) {
    const exactCom = com.replace(/\s*\([^)]*\)\s*/g, '').trim();
    for (const item of CURATED_SPECIES_CATALOG) {
      const k = normalizeKey(item.koreanName).replace(/\s*\([^)]*\)\s*/g, '').trim();
      if (k === exactCom) return item;
    }
  }
  return null;
}

export const HOME_SPOTLIGHT_SCIENTIFIC_NAMES = [
  'Acer palmatum',
  'Pinus densiflora',
  'Taraxacum officinale',
  'Monstera deliciosa',
] as const;
