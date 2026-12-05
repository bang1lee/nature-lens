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
  },
];

function normalizeKey(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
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
