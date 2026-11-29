export type PuzzleCategory = 'all' | 'landmarks' | 'nature' | 'life_art' | 'space_ocean' | 'custom';

export type GalleryTab = 'all' | 'daily' | 'infinite' | 'landmarks' | 'nature' | 'life_art' | 'space_ocean';

export type ZoneMode = 'full' | 'zone4' | 'zone9';

export type GuideMode = 'color' | 'reveal' | 'off';

export type BoardTheme = 'light' | 'dark';

export interface DifficultyPreset {
  id: string;
  label: string;
  tierLabel: string;
  cols: number;
  rows: number;
  pieceCount: number;
  rotationAllowed: boolean;
  defaultZoneMode: ZoneMode;
}

export interface PuzzlePhoto {
  id: string;
  title: string;
  subtitle: string;
  location: string;
  category: Exclude<PuzzleCategory, 'all'>;
  imageUrl: string;
  isCustom?: boolean;
  createdAt?: number;
  dailyTag?: string;
}

export interface EdgeProfile {
  top: -1 | 0 | 1;
  right: -1 | 0 | 1;
  bottom: -1 | 0 | 1;
  left: -1 | 0 | 1;
}

export interface PuzzlePieceState {
  id: number;
  row: number;
  col: number;
  edges: EdgeProfile;
  isEdge: boolean;
  zone4Index: number; // 0..3
  zone9Index: number; // 0..8
  /** Average color for color sorting in tray */
  hue: number;
  sat: number;
  light: number;
  /** Location state: 'tray' or 'board' */
  location: 'tray' | 'board';
  /** Current position of piece center in logical board coordinates */
  x: number;
  y: number;
  /** Target true center in logical board coordinates */
  targetX: number;
  targetY: number;
  /** Current rotation in quarter turns (0, 1, 2, 3) */
  rotation: 0 | 1 | 2 | 3;
  /** True once snapped into its master board coordinate */
  placed: boolean;
  /** Cluster ID for loose board pieces merged together */
  clusterId: number;
}

export interface SolveStep {
  pieceId: number;
  order: number;
}

export interface GameConfig {
  puzzleId: string;
  difficultyId: string;
  cols: number;
  rows: number;
  rotationEnabled: boolean;
  zoneMode: ZoneMode;
  guideMode: GuideMode;
}

export interface SavedGameRecord {
  saveKey: string;
  puzzleId: string;
  puzzleTitle: string;
  puzzleImageUrl: string;
  difficultyId: string;
  cols: number;
  rows: number;
  rotationEnabled: boolean;
  zoneMode: ZoneMode;
  guideMode: GuideMode;
  boardWidth: number;
  boardHeight: number;
  cellWidth: number;
  cellHeight: number;
  elapsedSeconds: number;
  placedCount: number;
  totalCount: number;
  completed: boolean;
  updatedAt: number;
  solveHistory: SolveStep[];
  trayOrder: number[];
  pieces: Array<{
    id: number;
    row: number;
    col: number;
    edges: EdgeProfile;
    location: 'tray' | 'board';
    x: number;
    y: number;
    rotation: 0 | 1 | 2 | 3;
    placed: boolean;
    clusterId: number;
    hue: number;
    sat: number;
    light: number;
  }>;
}
