import santoriniImg from '../assets/images/landmark_santorini_1795931147156.jpg';
import colosseumImg from '../assets/images/landmark_colosseum_1795931148196.jpg';
import alpsImg from '../assets/images/landscape_alps_lake_1795931148769.jpg';
import auroraImg from '../assets/images/landscape_aurora_iceland_1795931148263.jpg';
import coralReefImg from '../assets/images/ocean_coral_reef_1795931149838.jpg';
import nebulaImg from '../assets/images/space_cosmic_nebula_1795931149418.jpg';
import puppyImg from '../assets/images/photo_puppy_meadow_1795937054193.jpg';
import saharaImg from '../assets/images/photo_sahara_desert_1795937051870.jpg';
import tulipsImg from '../assets/images/photo_flower_tulips_1795937054301.jpg';
import veniceImg from '../assets/images/photo_venice_canal_1795937056130.jpg';
import kyotoImg from '../assets/images/photo_kyoto_autumn_1795937056385.jpg';
import artworkImg from '../assets/images/photo_classic_artwork_1795937057764.jpg';
import saturnImg from '../assets/images/space_saturn_rings_1795939819804.jpg';
import amalfiImg from '../assets/images/ocean_amalfi_coast_1795939849004.jpg';
import parisImg from '../assets/images/landmark_paris_eiffel_1795939851301.jpg';
import yosemiteImg from '../assets/images/nature_yosemite_falls_1795939851637.jpg';
import kittenImg from '../assets/images/photo_kitten_window_1795939851859.jpg';
import type { DifficultyPreset, PuzzlePhoto } from '../types/puzzle';

export const DIFFICULTY_PRESETS: DifficultyPreset[] = [
  {
    id: 'p24',
    label: '24',
    tierLabel: '입문',
    cols: 6,
    rows: 4,
    pieceCount: 24,
    rotationAllowed: false,
    defaultZoneMode: 'full',
  },
  {
    id: 'p48',
    label: '48',
    tierLabel: '쉬움',
    cols: 8,
    rows: 6,
    pieceCount: 48,
    rotationAllowed: false,
    defaultZoneMode: 'full',
  },
  {
    id: 'p108',
    label: '108',
    tierLabel: '보통',
    cols: 12,
    rows: 9,
    pieceCount: 108,
    rotationAllowed: true,
    defaultZoneMode: 'full',
  },
  {
    id: 'p240',
    label: '240',
    tierLabel: '도전',
    cols: 20,
    rows: 12,
    pieceCount: 240,
    rotationAllowed: true,
    defaultZoneMode: 'full',
  },
  {
    id: 'p500',
    label: '500',
    tierLabel: '고급',
    cols: 25,
    rows: 20,
    pieceCount: 500,
    rotationAllowed: true,
    defaultZoneMode: 'zone4',
  },
  {
    id: 'p1008',
    label: '1,008',
    tierLabel: '마스터',
    cols: 36,
    rows: 28,
    pieceCount: 1008,
    rotationAllowed: true,
    defaultZoneMode: 'zone4',
  },
  {
    id: 'p1200',
    label: '1,200',
    tierLabel: '그랜드 마스터',
    cols: 40,
    rows: 30,
    pieceCount: 1200,
    rotationAllowed: true,
    defaultZoneMode: 'zone9',
  },
];

export const BUILTIN_PUZZLES: PuzzlePhoto[] = [
  {
    id: 'builtin-santorini',
    title: '그리스 산토리니',
    subtitle: '',
    location: '그리스 산토리니',
    category: 'landmarks',
    imageUrl: santoriniImg,
  },
  {
    id: 'builtin-paris',
    title: '프랑스 파리 에펠탑',
    subtitle: '',
    location: '프랑스 파리 에펠탑',
    category: 'landmarks',
    imageUrl: parisImg,
  },
  {
    id: 'builtin-puppy',
    title: '골든 리트리버',
    subtitle: '',
    location: '골든 리트리버',
    category: 'life_art',
    imageUrl: puppyImg,
  },
  {
    id: 'builtin-alps',
    title: '스위스 알프스',
    subtitle: '',
    location: '스위스 알프스',
    category: 'nature',
    imageUrl: alpsImg,
  },
  {
    id: 'builtin-saturn',
    title: '토성과 얼음 고리',
    subtitle: '',
    location: '토성과 얼음 고리',
    category: 'space_ocean',
    imageUrl: saturnImg,
  },
  {
    id: 'builtin-colosseum',
    title: '이탈리아 로마',
    subtitle: '',
    location: '이탈리아 로마',
    category: 'landmarks',
    imageUrl: colosseumImg,
  },
  {
    id: 'builtin-yosemite',
    title: '미국 요세미티 계곡',
    subtitle: '',
    location: '미국 요세미티 계곡',
    category: 'nature',
    imageUrl: yosemiteImg,
  },
  {
    id: 'builtin-kitten',
    title: '창가의 랙돌 고양이',
    subtitle: '',
    location: '창가의 랙돌 고양이',
    category: 'life_art',
    imageUrl: kittenImg,
  },
  {
    id: 'builtin-amalfi',
    title: '이탈리아 아말피 해안',
    subtitle: '',
    location: '이탈리아 아말피 해안',
    category: 'space_ocean',
    imageUrl: amalfiImg,
  },
  {
    id: 'builtin-sahara',
    title: '모로코 사하라 사막',
    subtitle: '',
    location: '모로코 사하라 사막',
    category: 'nature',
    imageUrl: saharaImg,
  },
  {
    id: 'builtin-tulips',
    title: '네덜란드 튤립 들판',
    subtitle: '',
    location: '네덜란드 튤립 들판',
    category: 'life_art',
    imageUrl: tulipsImg,
  },
  {
    id: 'builtin-venice',
    title: '이탈리아 베네치아',
    subtitle: '',
    location: '이탈리아 베네치아',
    category: 'landmarks',
    imageUrl: veniceImg,
  },
  {
    id: 'builtin-aurora',
    title: '아이슬란드 키르큐펠',
    subtitle: '',
    location: '아이슬란드 키르큐펠',
    category: 'nature',
    imageUrl: auroraImg,
  },
  {
    id: 'builtin-kyoto',
    title: '일본 교토 단풍',
    subtitle: '',
    location: '일본 교토 단풍',
    category: 'landmarks',
    imageUrl: kyotoImg,
  },
  {
    id: 'builtin-coral',
    title: '태평양 산호초',
    subtitle: '',
    location: '태평양 산호초',
    category: 'space_ocean',
    imageUrl: coralReefImg,
  },
  {
    id: 'builtin-nebula',
    title: '심우주 성운',
    subtitle: '',
    location: '심우주 성운',
    category: 'space_ocean',
    imageUrl: nebulaImg,
  },
  {
    id: 'builtin-artwork',
    title: '인상파 수련 정원',
    subtitle: '',
    location: '인상파 수련 정원',
    category: 'life_art',
    imageUrl: artworkImg,
  },
];

/**
 * Natural silent daily puzzle selection based on local calendar date (zero API calls).
 */
export function getDailyPuzzle(date = new Date()): {
  puzzle: PuzzlePhoto;
  recommendedPreset: DifficultyPreset;
} {
  const startOfYear = new Date(date.getFullYear(), 0, 1);
  const dayOfYear = Math.floor((date.getTime() - startOfYear.getTime()) / (1000 * 60 * 60 * 24));
  const index = Math.abs(dayOfYear) % BUILTIN_PUZZLES.length;
  const puzzle = BUILTIN_PUZZLES[index];
  const presetIndex = [2, 1, 3, 2, 4, 5, 6][date.getDay()];
  const recommendedPreset = DIFFICULTY_PRESETS[presetIndex] || DIFFICULTY_PRESETS[2];
  return { puzzle, recommendedPreset };
}

/**
 * Strictly locked pagination slice based on actual number of photos in the pool.
 * Never advances past totalPages and displays up to 5 page numbers per window.
 */
export function getLockedPageSlice(pool: PuzzlePhoto[], page: number, pageSize = 4): {
  items: PuzzlePhoto[];
  totalPages: number;
  safePage: number;
  pageNumbers: number[];
} {
  const totalPages = Math.max(1, Math.ceil(pool.length / pageSize));
  const safePage = Math.min(totalPages, Math.max(1, page));
  const start = (safePage - 1) * pageSize;
  const items = pool.slice(start, start + pageSize);

  const windowStart = Math.floor((safePage - 1) / 5) * 5 + 1;
  const windowEnd = Math.min(totalPages, windowStart + 4);
  const pageNumbers: number[] = [];
  for (let p = windowStart; p <= windowEnd; p++) {
    pageNumbers.push(p);
  }

  return { items, totalPages, safePage, pageNumbers };
}
