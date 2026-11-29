/**
 * Renders the completed puzzle as a "material artwork": the same piece shapes,
 * finished as ceramic tile, stained glass, carved wood, or gold-seam (kintsugi).
 * Everything runs locally on a canvas — no server, no API.
 */

export type MaterialStyle = 'original' | 'jigsaw' | 'tile' | 'glass' | 'wood' | 'gold';

export const MATERIAL_STYLES: MaterialStyle[] = ['original', 'jigsaw', 'tile', 'glass', 'wood', 'gold'];

export interface MaterialPiece {
  path: Path2D;
  /** Piece center in logical board coordinates */
  x: number;
  y: number;
  cellW: number;
  cellH: number;
}

export interface MaterialRenderInput {
  style: MaterialStyle;
  source: HTMLCanvasElement;
  boardW: number;
  boardH: number;
  pieces: MaterialPiece[];
  /** Output width in pixels (height follows the board aspect + frame) */
  outWidth: number;
}

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeWoodGrain(size: number, base: [number, number, number], seed = 7): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  const rng = seeded(seed);
  g.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 70; i++) {
    const y0 = rng() * size;
    const amp = 2 + rng() * 6;
    const freq = 1 + Math.floor(rng() * 3);
    const dark = rng() > 0.4;
    g.strokeStyle = dark ? `rgba(60,30,10,${0.08 + rng() * 0.22})` : `rgba(255,220,170,${0.05 + rng() * 0.12})`;
    g.lineWidth = 0.6 + rng() * 2.2;
    g.beginPath();
    for (let x = 0; x <= size; x += 4) {
      const y = y0 + amp * Math.sin((x / size) * Math.PI * 2 * freq + i);
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  return c;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

interface SlabLook {
  /** corner radius as a fraction of the short side */
  radius: number;
  /** visible slab thickness as a fraction of the width */
  depth: number;
  background: [string, string];
  sideTop: string;
  sideBottom: string;
  rimLight: string;
  rimDark: string;
  imageFilter: string;
  seamLight: string;
  seamDark: string;
}

const LOOKS: Record<Exclude<MaterialStyle, 'original' | 'jigsaw'>, SlabLook> = {
  glass: {
    radius: 0.025,
    depth: 0.014,
    background: ['#eef3f6', '#d9e2e8'],
    sideTop: 'rgba(170,210,205,0.95)',
    sideBottom: 'rgba(90,140,135,0.95)',
    rimLight: 'rgba(255,255,255,0.95)',
    rimDark: 'rgba(40,80,80,0.55)',
    imageFilter: 'saturate(1.12) contrast(1.05) brightness(1.03)',
    seamLight: 'rgba(255,255,255,0.34)',
    seamDark: 'rgba(15,23,42,0.5)',
  },
  tile: {
    radius: 0.035,
    depth: 0.02,
    background: ['#f4efe7', '#e3dccf'],
    sideTop: '#efe9df',
    sideBottom: '#b9b0a2',
    rimLight: 'rgba(255,255,255,0.9)',
    rimDark: 'rgba(90,75,60,0.5)',
    imageFilter: 'saturate(1.08) contrast(1.03)',
    seamLight: 'rgba(255,255,255,0.34)',
    seamDark: 'rgba(15,23,42,0.5)',
  },
  wood: {
    radius: 0.012,
    depth: 0.022,
    background: ['#f1ebe2', '#ded3c4'],
    sideTop: '#a06a3c',
    sideBottom: '#5a3418',
    rimLight: 'rgba(255,230,190,0.85)',
    rimDark: 'rgba(50,25,8,0.7)',
    imageFilter: 'sepia(0.12) saturate(1.05)',
    seamLight: 'rgba(255,240,215,0.32)',
    seamDark: 'rgba(60,30,10,0.55)',
  },
  gold: {
    radius: 0.008,
    depth: 0.012,
    background: ['#2a2622', '#141210'],
    sideTop: '#e9c766',
    sideBottom: '#8a6416',
    rimLight: 'rgba(255,244,200,0.95)',
    rimDark: 'rgba(110,75,10,0.8)',
    imageFilter: 'contrast(1.04)',
    seamLight: 'rgba(255,236,170,0.55)',
    seamDark: 'rgba(170,120,25,0.75)',
  },
};

/** Thin jigsaw seams, identical thickness to the normal completed view. */
function drawThinSeams(
  ctx: CanvasRenderingContext2D,
  pieces: MaterialPiece[],
  light: string,
  dark: string
) {
  const n = pieces.length;
  const baseLine = n >= 800 ? 0.9 : n >= 300 ? 1.25 : 1.8;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const p of pieces) {
    ctx.save();
    ctx.translate(p.x - 0.65, p.y - 0.65);
    ctx.strokeStyle = light;
    ctx.lineWidth = baseLine;
    ctx.stroke(p.path);
    ctx.restore();
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.strokeStyle = dark;
    ctx.lineWidth = baseLine * 0.95;
    ctx.stroke(p.path);
    ctx.restore();
  }
}

/** Surface finish over the whole picture (no per-piece effects, so the photo stays clear). */
function drawSurface(
  ctx: CanvasRenderingContext2D,
  style: Exclude<MaterialStyle, 'original' | 'jigsaw'>,
  x: number,
  y: number,
  w: number,
  h: number
) {
  if (style === 'glass') {
    // broad diagonal reflection
    const g = ctx.createLinearGradient(x, y, x + w * 0.75, y + h);
    g.addColorStop(0, 'rgba(255,255,255,0.34)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.08)');
    g.addColorStop(0.3, 'rgba(255,255,255,0.0)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.0)');
    g.addColorStop(0.66, 'rgba(255,255,255,0.12)');
    g.addColorStop(0.72, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    // light caught along the top edge + depth tint near the edges
    const top = ctx.createLinearGradient(0, y, 0, y + h * 0.18);
    top.addColorStop(0, 'rgba(255,255,255,0.28)');
    top.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = top;
    ctx.fillRect(x, y, w, h * 0.18);
    const edge = ctx.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.45, x + w / 2, y + h / 2, Math.max(w, h) * 0.75);
    edge.addColorStop(0, 'rgba(120,180,175,0)');
    edge.addColorStop(1, 'rgba(70,130,125,0.22)');
    ctx.fillStyle = edge;
    ctx.fillRect(x, y, w, h);
  } else if (style === 'tile') {
    // glazed ceramic: soft highlight pool, satin falloff
    const g = ctx.createRadialGradient(x + w * 0.25, y + h * 0.18, 0, x + w * 0.25, y + h * 0.18, Math.max(w, h) * 0.7);
    g.addColorStop(0, 'rgba(255,255,255,0.32)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.06)');
    g.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    const rng = seeded(21);
    const dots = Math.floor((w * h) / 140);
    for (let i = 0; i < dots; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(x + rng() * w, y + rng() * h, 1.4, 1.4);
    }
  } else if (style === 'wood') {
    const grain = makeWoodGrain(512, [200, 150, 100], 5);
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = ctx.createPattern(grain, 'repeat')!;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, 'rgba(255,240,220,0.14)');
    g.addColorStop(1, 'rgba(60,30,10,0.14)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  } else if (style === 'gold') {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, 'rgba(255,230,160,0.14)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    g.addColorStop(1, 'rgba(120,80,10,0.12)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }
}

export function renderMaterialArtwork(input: MaterialRenderInput): HTMLCanvasElement {
  const { style, source, boardW, boardH, pieces } = input;
  const outWidth = Math.max(64, Math.round(input.outWidth));
  const out = document.createElement('canvas');
  const ctx = out.getContext('2d')!;

  if (style === 'original' || style === 'jigsaw') {
    out.width = outWidth;
    out.height = Math.round((outWidth * boardH) / boardW);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, out.width, out.height);
    if (style === 'jigsaw') {
      ctx.save();
      ctx.scale(out.width / boardW, out.height / boardH);
      drawThinSeams(ctx, pieces, 'rgba(255,255,255,0.34)', 'rgba(15,23,42,0.56)');
      ctx.restore();
    }
    return out;
  }

  const look = LOOKS[style];
  // Layout: margin for the shadow, the slab face, and its visible thickness (down-right).
  const margin = Math.round(outWidth * 0.05);
  const depth = Math.max(2, Math.round(outWidth * look.depth));
  const faceW = outWidth - margin * 2 - depth;
  const faceH = Math.round((faceW * boardH) / boardW);
  out.width = outWidth;
  out.height = faceH + margin * 2 + depth;
  const fx = margin;
  const fy = margin;
  const radius = Math.min(faceW, faceH) * look.radius;
  ctx.imageSmoothingQuality = 'high';

  // background
  const bg = ctx.createLinearGradient(0, 0, 0, out.height);
  bg.addColorStop(0, look.background[0]);
  bg.addColorStop(1, look.background[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, out.width, out.height);

  // soft shadow on the table
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.38)';
  ctx.shadowBlur = margin * 0.7;
  ctx.shadowOffsetX = depth * 0.8;
  ctx.shadowOffsetY = depth * 1.4;
  ctx.fillStyle = look.sideBottom;
  roundRectPath(ctx, fx + depth, fy + depth, faceW, faceH, radius);
  ctx.fill();
  ctx.restore();

  // slab thickness (extruded side)
  for (let i = depth; i >= 1; i--) {
    const t = i / depth;
    ctx.fillStyle = t > 0.5 ? look.sideBottom : look.sideTop;
    ctx.globalAlpha = 1;
    roundRectPath(ctx, fx + i, fy + i, faceW, faceH, radius);
    ctx.fill();
  }
  const side = ctx.createLinearGradient(fx, fy, fx + faceW + depth, fy + faceH + depth);
  side.addColorStop(0, look.sideTop);
  side.addColorStop(1, look.sideBottom);
  ctx.fillStyle = side;
  roundRectPath(ctx, fx + depth * 0.5, fy + depth * 0.5, faceW, faceH, radius);
  ctx.fill();

  // top face: picture + surface finish + thin seams
  ctx.save();
  roundRectPath(ctx, fx, fy, faceW, faceH, radius);
  ctx.clip();
  ctx.save();
  ctx.filter = look.imageFilter;
  ctx.drawImage(source, fx, fy, faceW, faceH);
  ctx.restore();
  ctx.save();
  ctx.translate(fx, fy);
  ctx.scale(faceW / boardW, faceH / boardH);
  drawThinSeams(ctx, pieces, look.seamLight, look.seamDark);
  ctx.restore();
  drawSurface(ctx, style, fx, fy, faceW, faceH);
  ctx.restore();

  // thin raised rim (light top-left, dark bottom-right), like the edge of a box lid
  const rimW = Math.max(1.5, outWidth * 0.0045);
  const rim = ctx.createLinearGradient(fx, fy, fx + faceW, fy + faceH);
  rim.addColorStop(0, look.rimLight);
  rim.addColorStop(0.35, look.rimLight);
  rim.addColorStop(0.65, look.rimDark);
  rim.addColorStop(1, look.rimDark);
  ctx.strokeStyle = rim;
  ctx.lineWidth = rimW;
  roundRectPath(ctx, fx + rimW / 2, fy + rimW / 2, faceW - rimW, faceH - rimW, Math.max(0, radius - rimW / 2));
  ctx.stroke();
  // inner hairline to sell the bevel
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = Math.max(1, rimW * 0.4);
  roundRectPath(ctx, fx + rimW * 1.6, fy + rimW * 1.6, faceW - rimW * 3.2, faceH - rimW * 3.2, Math.max(0, radius - rimW * 1.6));
  ctx.stroke();

  return out;
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('이미지를 만들지 못했습니다.'))), type, quality);
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Share an image via the phone's native share sheet (KakaoTalk, Instagram, etc.).
 * No API key needed. Falls back to downloading when the browser can't share files.
 * Returns 'shared' | 'cancelled' | 'downloaded'.
 */
export async function shareImageBlob(
  blob: Blob,
  filename: string,
  title: string,
  text: string
): Promise<'shared' | 'cancelled' | 'downloaded'> {
  const file = new File([blob], filename, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title, text });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
      // permission / iframe restrictions fall through to download
    }
  }
  downloadBlob(blob, filename);
  return 'downloaded';
}
