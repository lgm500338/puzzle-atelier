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

function boundsOfCell(p: MaterialPiece) {
  const pad = Math.max(p.cellW, p.cellH) * 0.35;
  return {
    x: -p.cellW / 2 - pad,
    y: -p.cellH / 2 - pad,
    w: p.cellW + pad * 2,
    h: p.cellH + pad * 2,
  };
}

/** Inner bevel: light from top-left, shade at bottom-right, clipped inside the piece. */
function bevel(
  ctx: CanvasRenderingContext2D,
  p: MaterialPiece,
  depth: number,
  light: string,
  shade: string,
  blurPx: number
) {
  const o = depth * 0.6;
  if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
  ctx.lineWidth = depth * 1.6;
  ctx.save();
  ctx.translate(o, o);
  ctx.strokeStyle = light;
  ctx.stroke(p.path);
  ctx.restore();
  ctx.save();
  ctx.translate(-o, -o);
  ctx.strokeStyle = shade;
  ctx.stroke(p.path);
  ctx.restore();
  if (blurPx > 0) ctx.filter = 'none';
}

export function renderMaterialArtwork(input: MaterialRenderInput): HTMLCanvasElement {
  const { style, source, boardW, boardH, pieces } = input;
  const outWidth = Math.max(64, Math.round(input.outWidth));
  const out = document.createElement('canvas');

  if (style === 'original') {
    out.width = outWidth;
    out.height = Math.round((outWidth * source.height) / source.width);
    const c = out.getContext('2d')!;
    c.imageSmoothingQuality = 'high';
    c.drawImage(source, 0, 0, out.width, out.height);
    return out;
  }

  const framed = style !== 'jigsaw';
  const padFrac = framed ? 0.045 : 0;
  const imgW = Math.round(outWidth / (1 + padFrac * 2));
  const pad = Math.round((outWidth - imgW) / 2);
  const imgH = Math.round((imgW * boardH) / boardW);
  out.width = imgW + pad * 2;
  out.height = imgH + pad * 2;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';

  const k = imgW / boardW;
  const cell = pieces.length ? Math.min(pieces[0].cellW, pieces[0].cellH) : boardW / 10;
  const cellPx = cell * k;
  const many = pieces.length > 400;
  const blur = (f: number) => (many || cellPx < 30 ? 0 : Math.max(0.5, cellPx * f));

  // ---------- Frame / background ----------
  if (style === 'tile') {
    ctx.fillStyle = '#d8d2c6';
    ctx.fillRect(0, 0, out.width, out.height);
    const rng = seeded(11);
    for (let i = 0; i < (out.width * out.height) / 90; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(80,70,60,0.12)';
      ctx.fillRect(rng() * out.width, rng() * out.height, 1.5, 1.5);
    }
  } else if (style === 'glass') {
    const g = ctx.createLinearGradient(0, 0, out.width, out.height);
    g.addColorStop(0, '#2b2824');
    g.addColorStop(0.5, '#45403a');
    g.addColorStop(1, '#1d1b18');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, out.width, out.height);
  } else if (style === 'wood') {
    const frameGrain = makeWoodGrain(512, [92, 56, 30], 3);
    ctx.fillStyle = ctx.createPattern(frameGrain, 'repeat')!;
    ctx.fillRect(0, 0, out.width, out.height);
  } else if (style === 'gold') {
    ctx.fillStyle = '#141210';
    ctx.fillRect(0, 0, out.width, out.height);
  }

  // Drop shadow of the board onto the frame
  if (framed) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = pad * 0.5;
    ctx.shadowOffsetY = pad * 0.15;
    ctx.fillStyle = '#000';
    ctx.fillRect(pad, pad, imgW, imgH);
    ctx.restore();
  }

  // ---------- Base image with material tint ----------
  ctx.save();
  if (style === 'glass') ctx.filter = 'saturate(1.55) brightness(1.08) contrast(1.12)';
  else if (style === 'wood') ctx.filter = 'sepia(0.3) saturate(1.1) brightness(1.08)';
  else if (style === 'tile') ctx.filter = 'saturate(1.12) contrast(1.04)';
  else if (style === 'gold') ctx.filter = 'contrast(1.08) brightness(0.95)';
  ctx.drawImage(source, pad, pad, imgW, imgH);
  ctx.restore();

  // ---------- Per-piece material ----------
  ctx.save();
  ctx.translate(pad, pad);
  ctx.beginPath();
  ctx.rect(0, 0, imgW, imgH);
  ctx.clip();
  ctx.scale(k, k);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const woodGrain = style === 'wood' ? makeWoodGrain(256, [190, 140, 90], 5) : null;
  const woodPattern = woodGrain ? ctx.createPattern(woodGrain, 'repeat') : null;
  const rng = seeded(pieces.length * 31 + 1);

  for (const p of pieces) {
    const b = boundsOfCell(p);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.clip(p.path);

    if (style === 'tile') {
      bevel(ctx, p, cell * 0.07, 'rgba(255,255,255,0.55)', 'rgba(0,0,0,0.45)', blur(0.03));
      const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w * 0.7, b.y + b.h * 0.7);
      g.addColorStop(0, 'rgba(255,255,255,0.38)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.06)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(b.x, b.y, b.w, b.h);
    } else if (style === 'glass') {
      const rg = ctx.createRadialGradient(-p.cellW * 0.2, -p.cellH * 0.25, 0, 0, 0, Math.max(p.cellW, p.cellH) * 0.8);
      rg.addColorStop(0, 'rgba(255,255,255,0.42)');
      rg.addColorStop(0.5, 'rgba(255,255,255,0.05)');
      rg.addColorStop(1, 'rgba(0,0,0,0.25)');
      ctx.fillStyle = rg;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      // diagonal light streak
      ctx.save();
      ctx.rotate(-0.7 + rng() * 0.3);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(b.x, -cell * (0.05 + rng() * 0.2), b.w, cell * 0.08);
      ctx.restore();
      bevel(ctx, p, cell * 0.05, 'rgba(255,255,255,0.35)', 'rgba(0,0,0,0.35)', blur(0.02));
    } else if (style === 'wood' && woodPattern) {
      ctx.save();
      ctx.rotate((rng() - 0.5) * 0.6 + (rng() > 0.5 ? Math.PI / 2 : 0));
      ctx.scale(1 / k, 1 / k);
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.7;
      ctx.translate(rng() * 256, rng() * 256);
      ctx.fillStyle = woodPattern;
      const R = Math.max(b.w, b.h) * k * 1.5;
      ctx.fillRect(-R - 256, -R - 256, R * 2 + 512, R * 2 + 512);
      ctx.restore();
      bevel(ctx, p, cell * 0.08, 'rgba(255,225,180,0.45)', 'rgba(40,18,5,0.6)', blur(0.035));
    } else if (style === 'jigsaw') {
      bevel(ctx, p, cell * 0.02, 'rgba(255,255,255,0.35)', 'rgba(0,0,0,0.3)', 0);
    } else if (style === 'gold') {
      bevel(ctx, p, cell * 0.04, 'rgba(255,255,255,0.18)', 'rgba(0,0,0,0.35)', blur(0.02));
    }
    ctx.restore();
  }

  // ---------- Seams ----------
  const seamWidth: Record<MaterialStyle, number> = {
    original: 0,
    jigsaw: cell * 0.022,
    tile: cell * 0.06,
    glass: cell * 0.085,
    wood: cell * 0.03,
    gold: cell * 0.045,
  };
  let goldGrad: CanvasGradient | null = null;
  if (style === 'gold') {
    goldGrad = ctx.createLinearGradient(0, 0, boardW, boardH);
    goldGrad.addColorStop(0, '#f9e29c');
    goldGrad.addColorStop(0.25, '#c8951e');
    goldGrad.addColorStop(0.5, '#fff1b8');
    goldGrad.addColorStop(0.75, '#b07d12');
    goldGrad.addColorStop(1, '#f3d27a');
  }
  if (style === 'gold') {
    ctx.shadowColor = 'rgba(255,200,80,0.55)';
    ctx.shadowBlur = many ? 0 : Math.max(2, cellPx * 0.06);
  }
  for (const p of pieces) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.lineWidth = seamWidth[style];
    ctx.strokeStyle =
      style === 'tile' ? '#d8d2c6'
      : style === 'glass' ? '#26231f'
      : style === 'wood' ? 'rgba(45,22,8,0.85)'
      : style === 'gold' ? goldGrad!
      : 'rgba(15,23,42,0.6)';
    ctx.stroke(p.path);
    if (style === 'glass') {
      ctx.translate(-cell * 0.012, -cell * 0.012);
      ctx.lineWidth = cell * 0.018;
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.stroke(p.path);
    }
    ctx.restore();
  }
  ctx.restore();

  // ---------- Frame inner accents ----------
  if (style === 'gold') {
    ctx.strokeStyle = '#d4a83a';
    ctx.lineWidth = Math.max(2, pad * 0.12);
    ctx.strokeRect(pad * 0.55, pad * 0.55, out.width - pad * 1.1, out.height - pad * 1.1);
  } else if (style === 'wood') {
    ctx.strokeStyle = 'rgba(30,14,4,0.7)';
    ctx.lineWidth = Math.max(2, pad * 0.1);
    ctx.strokeRect(pad - ctx.lineWidth / 2, pad - ctx.lineWidth / 2, imgW + ctx.lineWidth, imgH + ctx.lineWidth);
  } else if (style === 'glass') {
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = Math.max(1, pad * 0.06);
    ctx.strokeRect(pad * 0.4, pad * 0.4, out.width - pad * 0.8, out.height - pad * 0.8);
  }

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
