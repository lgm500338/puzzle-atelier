import type { EdgeProfile, PuzzlePieceState } from '../types/puzzle';

export interface PieceSprite {
  canvas: HTMLCanvasElement;
  path: Path2D;
  /** Offset from piece center to sprite top-left in logical world units */
  offsetX: number;
  offsetY: number;
  /** Logical width/height of the sprite (including tab padding) */
  logicalW: number;
  logicalH: number;
  /** Cell dimensions in logical world units */
  cellW: number;
  cellH: number;
}

/**
 * Compute grid dimensions matching image orientation so pieces stay balanced.
 */
export function resolveGridForImage(
  baseCols: number,
  baseRows: number,
  imgW: number,
  imgH: number
): { cols: number; rows: number; boardW: number; boardH: number; cellW: number; cellH: number } {
  const isPortrait = imgH > imgW;
  const cols = isPortrait && baseCols > baseRows ? baseRows : !isPortrait && baseRows > baseCols ? baseRows : baseCols;
  const rows = isPortrait && baseCols > baseRows ? baseCols : !isPortrait && baseRows > baseCols ? baseCols : baseRows;

  const targetLongSide = 1440;
  const aspect = imgW / imgH;
  const boardW = aspect >= 1 ? targetLongSide : Math.round(targetLongSide * aspect);
  const boardH = aspect >= 1 ? Math.round(targetLongSide / aspect) : targetLongSide;

  return {
    cols,
    rows,
    boardW,
    boardH,
    cellW: boardW / cols,
    cellH: boardH / rows,
  };
}

/**
 * Generates mathematically interlocking jigsaw edges across the entire grid.
 */
export function generateEdgesGrid(cols: number, rows: number, seed = 1337): EdgeProfile[][] {
  let s = seed >>> 0;
  const nextRand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const grid: EdgeProfile[][] = [];
  for (let r = 0; r < rows; r++) {
    const rowArr: EdgeProfile[] = [];
    for (let c = 0; c < cols; c++) {
      const top: -1 | 0 | 1 = r === 0 ? 0 : ((-grid[r - 1][c].bottom) as -1 | 1);
      const left: -1 | 0 | 1 = c === 0 ? 0 : ((-rowArr[c - 1].right) as -1 | 1);
      const right: -1 | 0 | 1 = c === cols - 1 ? 0 : nextRand() > 0.5 ? 1 : -1;
      const bottom: -1 | 0 | 1 = r === rows - 1 ? 0 : nextRand() > 0.5 ? 1 : -1;
      rowArr.push({ top, right, bottom, left });
    }
    grid.push(rowArr);
  }
  return grid;
}

/**
 * Traces one edge from (x1, y1) to (x2, y2) with symmetric cubic Bézier tab/slot.
 * Outward normal in screen coordinates (y-down, clockwise) is (uy, -ux).
 */
function traceSymmetricEdge(
  path: Path2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  dir: -1 | 0 | 1,
  tabDepth: number
) {
  if (dir === 0) {
    path.lineTo(x2, y2);
    return;
  }

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = uy * dir;
  const ny = -ux * dir;

  const pt = (t: number, nFactor: number): [number, number] => [
    x1 + dx * t + nx * tabDepth * nFactor,
    y1 + dy * t + ny * tabDepth * nFactor,
  ];

  // Strictly symmetric around t = 0.5 so mating pieces have 0 gap
  const c1 = pt(0.18, 0.0);
  const c2 = pt(0.34, -0.06);
  const p1 = pt(0.38, 0.16);
  path.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p1[0], p1[1]);

  const c3 = pt(0.42, 0.36);
  const c4 = pt(0.29, 1.0);
  const p2 = pt(0.5, 1.0);
  path.bezierCurveTo(c3[0], c3[1], c4[0], c4[1], p2[0], p2[1]);

  const c5 = pt(0.71, 1.0);
  const c6 = pt(0.58, 0.36);
  const p3 = pt(0.62, 0.16);
  path.bezierCurveTo(c5[0], c5[1], c6[0], c6[1], p3[0], p3[1]);

  const c7 = pt(0.66, -0.06);
  const c8 = pt(0.82, 0.0);
  path.bezierCurveTo(c7[0], c7[1], c8[0], c8[1], x2, y2);
}

/**
 * Builds a Path2D centered around (0, 0) for a piece of size (cellW, cellH).
 */
export function buildPiecePathCentered(
  edges: EdgeProfile,
  cellW: number,
  cellH: number
): Path2D {
  const hw = cellW / 2;
  const hh = cellH / 2;
  const tabDepth = Math.min(cellW, cellH) * 0.23;

  const path = new Path2D();
  path.moveTo(-hw, -hh);
  traceSymmetricEdge(path, -hw, -hh, hw, -hh, edges.top, tabDepth);
  traceSymmetricEdge(path, hw, -hh, hw, hh, edges.right, tabDepth);
  traceSymmetricEdge(path, hw, hh, -hw, hh, edges.bottom, tabDepth);
  traceSymmetricEdge(path, -hw, hh, -hw, -hh, edges.left, tabDepth);
  path.closePath();
  return path;
}

function rgbToHsl(r: number, g: number, b: number): { hue: number; sat: number; light: number } {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return { hue: h * 360, sat: s * 100, light: l * 100 };
}

export function getZoneIndex(row: number, col: number, rows: number, cols: number, divisions: 2 | 3): number {
  const zr = Math.min(divisions - 1, Math.floor((row / rows) * divisions));
  const zc = Math.min(divisions - 1, Math.floor((col / cols) * divisions));
  return zr * divisions + zc;
}

/**
 * Generates initial PuzzlePieceState array and renders crisp offscreen piece sprites.
 */
export async function buildPuzzleAssets(params: {
  img: HTMLImageElement;
  cols: number;
  rows: number;
  boardW: number;
  boardH: number;
  rotationEnabled: boolean;
  existingPieces?: Array<{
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
  onProgress?: (pct: number) => void;
}): Promise<{
  pieces: PuzzlePieceState[];
  sprites: Map<number, PieceSprite>;
  sourceCanvas: HTMLCanvasElement;
}> {
  const { img, cols, rows, boardW, boardH, rotationEnabled, existingPieces, onProgress } = params;
  const cellW = boardW / cols;
  const cellH = boardH / rows;
  const total = cols * rows;

  // Prepare crisp normalized source canvas matching board aspect ratio
  const sourceScale = total > 600 ? 1.5 : 1.3;
  const srcW = Math.round(boardW * sourceScale);
  const srcH = Math.round(boardH * sourceScale);
  const sourceCanvas = document.createElement('canvas');
  sourceCanvas.width = srcW;
  sourceCanvas.height = srcH;
  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true })!;
  srcCtx.drawImage(img, 0, 0, srcW, srcH);

  // Sample average pixel color per cell in one fast read
  const imgData = srcCtx.getImageData(0, 0, srcW, srcH).data;

  const edgesGrid = existingPieces ? null : generateEdgesGrid(cols, rows, cols * 7919 + rows * 104729);
  const padLogical = Math.ceil(Math.min(cellW, cellH) * 0.28);
  const logicalW = cellW + padLogical * 2;
  const logicalH = cellH + padLogical * 2;

  // Cap sprite resolution so 1,200 pieces stay ultra fast & memory-light on mobile
  const spritePxScale = total >= 1000 ? 1.65 : total >= 400 ? 1.5 : total >= 100 ? 1.35 : 1.25;
  const spritePxW = Math.max(48, Math.ceil(logicalW * spritePxScale));
  const spritePxH = Math.max(48, Math.ceil(logicalH * spritePxScale));
  const scaleX = spritePxW / logicalW;
  const scaleY = spritePxH / logicalH;

  const pieces: PuzzlePieceState[] = [];
  const sprites = new Map<number, PieceSprite>();

  const chunkSize = total >= 400 ? 150 : total;

  for (let i = 0; i < total; i++) {
    const saved = existingPieces ? existingPieces[i] : null;
    const row = saved ? saved.row : Math.floor(i / cols);
    const col = saved ? saved.col : i % cols;
    const id = saved ? saved.id : i;
    const edges = saved ? saved.edges : edgesGrid![row][col];

    const targetX = (col + 0.5) * cellW;
    const targetY = (row + 0.5) * cellH;

    // Sample average RGB across 5 points in the cell for Color Sort
    let hue = saved?.hue ?? 0;
    let sat = saved?.sat ?? 0;
    let light = saved?.light ?? 50;
    if (!saved) {
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      const samples = [
        [0.5, 0.5],
        [0.3, 0.3],
        [0.7, 0.3],
        [0.3, 0.7],
        [0.7, 0.7],
      ];
      for (const [sxRatio, syRatio] of samples) {
        const px = Math.min(srcW - 1, Math.max(0, Math.floor(((col + sxRatio) / cols) * srcW)));
        const py = Math.min(srcH - 1, Math.max(0, Math.floor(((row + syRatio) / rows) * srcH)));
        const offset = (py * srcW + px) * 4;
        rSum += imgData[offset];
        gSum += imgData[offset + 1];
        bSum += imgData[offset + 2];
      }
      const hsl = rgbToHsl(rSum / samples.length, gSum / samples.length, bSum / samples.length);
      hue = hsl.hue;
      sat = hsl.sat;
      light = hsl.light;
    }

    const rotation: 0 | 1 | 2 | 3 = saved
      ? saved.rotation
      : rotationEnabled
        ? ((Math.floor(Math.random() * 4) as 0 | 1 | 2 | 3))
        : 0;

    pieces.push({
      id,
      row,
      col,
      edges,
      isEdge: row === 0 || row === rows - 1 || col === 0 || col === cols - 1,
      zone4Index: getZoneIndex(row, col, rows, cols, 2),
      zone9Index: getZoneIndex(row, col, rows, cols, 3),
      hue,
      sat,
      light,
      location: saved ? saved.location : 'tray',
      x: saved ? saved.x : targetX,
      y: saved ? saved.y : targetY,
      targetX,
      targetY,
      rotation,
      placed: saved ? saved.placed : false,
      clusterId: saved ? saved.clusterId : id,
    });

    // Build offscreen sprite canvas for this piece
    const centeredPath = buildPiecePathCentered(edges, cellW, cellH);
    const pieceCanvas = document.createElement('canvas');
    pieceCanvas.width = spritePxW;
    pieceCanvas.height = spritePxH;
    const pCtx = pieceCanvas.getContext('2d')!;

    pCtx.save();
    pCtx.scale(scaleX, scaleY);
    pCtx.translate(logicalW / 2, logicalH / 2);
    pCtx.clip(centeredPath);

    // Draw exact slice from sourceCanvas
    const sx = (col * cellW - padLogical) * sourceScale;
    const sy = (row * cellH - padLogical) * sourceScale;
    const sw = logicalW * sourceScale;
    const sh = logicalH * sourceScale;

    // Clamp source rect cleanly when edge pieces have padding outside image bounds
    const clampedSx = Math.max(0, sx);
    const clampedSy = Math.max(0, sy);
    const clampedEx = Math.min(srcW, sx + sw);
    const clampedEy = Math.min(srcH, sy + sh);
    const dxOffset = (clampedSx - sx) / sourceScale;
    const dyOffset = (clampedSy - sy) / sourceScale;
    const dw = (clampedEx - clampedSx) / sourceScale;
    const dh = (clampedEy - clampedSy) / sourceScale;

    if (dw > 0 && dh > 0) {
      pCtx.drawImage(
        sourceCanvas,
        clampedSx,
        clampedSy,
        clampedEx - clampedSx,
        clampedEy - clampedSy,
        -logicalW / 2 + dxOffset,
        -logicalH / 2 + dyOffset,
        dw,
        dh
      );
    }

    // Subtle tactile inner bevel & edge definition
    pCtx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    pCtx.lineWidth = Math.max(1.2, cellW * 0.03);
    pCtx.stroke(centeredPath);
    pCtx.restore();

    // Crisp outer hairline stroke outside clip
    pCtx.save();
    pCtx.scale(scaleX, scaleY);
    pCtx.translate(logicalW / 2, logicalH / 2);
    pCtx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    pCtx.lineWidth = Math.max(0.8, cellW * 0.018);
    pCtx.stroke(centeredPath);
    pCtx.restore();

    sprites.set(id, {
      canvas: pieceCanvas,
      path: centeredPath,
      offsetX: -logicalW / 2,
      offsetY: -logicalH / 2,
      logicalW,
      logicalH,
      cellW,
      cellH,
    });

    if (i > 0 && i % chunkSize === 0) {
      if (onProgress) onProgress(Math.round((i / total) * 100));
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  if (onProgress) onProgress(100);

  return { pieces, sprites, sourceCanvas };
}

/**
 * Sorts tray piece IDs by color similarity (hue buckets + luminance for neutrals).
 */
export function sortPieceIdsByColor(pieces: PuzzlePieceState[], pieceIds: number[]): number[] {
  const byId = new Map<number, PuzzlePieceState>();
  for (const p of pieces) byId.set(p.id, p);

  return [...pieceIds].sort((aId, bId) => {
    const a = byId.get(aId);
    const b = byId.get(bId);
    if (!a || !b) return 0;

    // Separate low-saturation neutrals (whites/grays/blacks) at the end sorted by brightness
    const aNeutral = a.sat < 14;
    const bNeutral = b.sat < 14;
    if (aNeutral !== bNeutral) return aNeutral ? 1 : -1;
    if (aNeutral && bNeutral) return b.light - a.light;

    // Bucket hue into 18-degree bands so nearby colors cluster cleanly
    const aBucket = Math.floor(a.hue / 18);
    const bBucket = Math.floor(b.hue / 18);
    if (aBucket !== bBucket) return aBucket - bBucket;
    return b.light - a.light;
  });
}

export function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
