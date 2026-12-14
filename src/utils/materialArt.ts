/**
 * Renders the completed puzzle as a "material artwork": the same piece shapes,
 * finished as ceramic tile, stained glass, carved wood, or gold-seam (kintsugi).
 * Everything runs locally on a canvas — no server, no API.
 */

import { isNativeApp, nativeShareBlob } from './native';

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
  /** 'front' = straight-on thick slab, 'tilt' = 3-D rotated slab in perspective */
  view?: SlabView;
}

export type SlabView = 'front' | 'tilt';
export const SLAB_VIEWS: SlabView[] = ['front', 'tilt'];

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

/* ---------------- 3-D slab helpers ---------------- */

type V3 = [number, number, number];

/** Face texture: filtered picture + thin seams + surface finish + bevelled edge (PowerPoint-style "circle" bevel). */
function buildFaceTexture(input: MaterialRenderInput, look: SlabLook, faceW: number, faceH: number): HTMLCanvasElement {
  const { style, source, boardW, boardH, pieces } = input;
  const st = style as Exclude<MaterialStyle, 'original' | 'jigsaw'>;
  const c = document.createElement('canvas');
  c.width = faceW;
  c.height = faceH;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.save();
  ctx.filter = look.imageFilter;
  ctx.drawImage(source, 0, 0, faceW, faceH);
  ctx.restore();
  ctx.save();
  ctx.scale(faceW / boardW, faceH / boardH);
  drawThinSeams(ctx, pieces, look.seamLight, look.seamDark);
  ctx.restore();
  drawSurface(ctx, st, 0, 0, faceW, faceH);

  // Gold: a thick gilded frame band around the picture
  if (st === 'gold') {
    const fb = Math.max(4, Math.round(Math.min(faceW, faceH) * 0.06));
    const gg = ctx.createLinearGradient(0, 0, faceW, faceH);
    gg.addColorStop(0, '#fff1b8');
    gg.addColorStop(0.2, '#d9a52c');
    gg.addColorStop(0.45, '#f7dc86');
    gg.addColorStop(0.7, '#a8740f');
    gg.addColorStop(1, '#f0cc6a');
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, faceW, faceH);
    ctx.rect(fb, fb, faceW - fb * 2, faceH - fb * 2);
    ctx.fillStyle = gg;
    ctx.fill('evenodd');
    // inner lip shading so the frame looks raised above the picture
    ctx.strokeStyle = 'rgba(90,60,5,0.75)';
    ctx.lineWidth = Math.max(1, fb * 0.12);
    ctx.strokeRect(fb, fb, faceW - fb * 2, faceH - fb * 2);
    ctx.strokeStyle = 'rgba(255,245,200,0.8)';
    ctx.lineWidth = Math.max(1, fb * 0.06);
    ctx.strokeRect(fb * 0.5, fb * 0.5, faceW - fb, faceH - fb);
    ctx.restore();
  }

  // Bevel: four mitred bands, lit from the top-left.
  const b = Math.max(3, Math.round(Math.min(faceW, faceH) * 0.035));
  const band = (pts: number[], x0: number, y0: number, x1: number, y1: number, color: string, alpha: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, color.replace('A', String(alpha)));
    g.addColorStop(0.55, color.replace('A', String(alpha * 0.35)));
    g.addColorStop(1, color.replace('A', '0'));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
    ctx.fill();
  };
  const W = faceW, H = faceH;
  band([0, 0, W, 0, W - b, b, b, b], 0, 0, 0, b, 'rgba(255,255,255,A)', 0.75);
  band([0, 0, b, b, b, H - b, 0, H], 0, 0, b, 0, 'rgba(255,255,255,A)', 0.5);
  band([W, 0, W, H, W - b, H - b, W - b, b], W, 0, W - b, 0, 'rgba(0,0,0,A)', 0.4);
  band([0, H, W, H, W - b, H - b, b, H - b], 0, H, 0, H - b, 'rgba(0,0,0,A)', 0.5);
  // crisp outer highlight + inner ridge line
  ctx.strokeStyle = look.rimLight;
  ctx.lineWidth = Math.max(1, b * 0.12);
  ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, W - ctx.lineWidth, H - ctx.lineWidth);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = Math.max(1, b * 0.08);
  ctx.strokeRect(b, b, W - 2 * b, H - 2 * b);
  return c;
}

function solveAffine(s: number[][], d: number[]): [number, number, number] {
  // Solve [sx sy 1] * [p q r]^T = d for the 3 points (Cramer's rule).
  const [a, b2, c] = s;
  const det = a[0] * (b2[1] - c[1]) - a[1] * (b2[0] - c[0]) + (b2[0] * c[1] - c[0] * b2[1]);
  const p = (d[0] * (b2[1] - c[1]) - a[1] * (d[1] - d[2]) + (d[1] * c[1] - d[2] * b2[1])) / det;
  const q = (a[0] * (d[1] - d[2]) - d[0] * (b2[0] - c[0]) + (b2[0] * d[2] - c[0] * d[1])) / det;
  const r = (a[0] * (b2[1] * d[2] - c[1] * d[1]) - a[1] * (b2[0] * d[2] - c[0] * d[1]) + d[0] * (b2[0] * c[1] - c[0] * b2[1])) / det;
  return [p, q, r];
}

/** Draw one textured triangle (affine), slightly enlarged to hide hairline gaps. */
function drawTexturedTriangle(
  ctx: CanvasRenderingContext2D,
  tex: HTMLCanvasElement,
  src: [number, number][],
  dst: [number, number][]
) {
  const cx = (dst[0][0] + dst[1][0] + dst[2][0]) / 3;
  const cy = (dst[0][1] + dst[1][1] + dst[2][1]) / 3;
  ctx.save();
  ctx.beginPath();
  dst.forEach(([x, y], i) => {
    const dx = x - cx, dy = y - cy;
    const len = Math.hypot(dx, dy) || 1;
    const ex = x + (dx / len) * 0.8, ey = y + (dy / len) * 0.8;
    if (i === 0) ctx.moveTo(ex, ey);
    else ctx.lineTo(ex, ey);
  });
  ctx.closePath();
  ctx.clip();
  const [a, c, e] = solveAffine(src, dst.map((p) => p[0]));
  const [b, d, f] = solveAffine(src, dst.map((p) => p[1]));
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(tex, 0, 0);
  ctx.restore();
}

interface Projector {
  project: (p: V3) => [number, number];
  /** true when a face with this object-space normal faces the camera */
  facing: (n: V3, center: V3) => boolean;
}

function makeProjector(yaw: number, pitch: number, focal: number): Projector {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const rot = ([x, y, z]: V3): V3 => {
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    return [x1, y2, z2];
  };
  return {
    project: (p) => {
      const [x, y, z] = rot(p);
      const s = focal / (focal + z);
      return [x * s, y * s];
    },
    facing: (n, center) => {
      const rn = rot(n);
      const rc = rot(center);
      // camera at (0,0,-focal)
      const vx = -rc[0], vy = -rc[1], vz = -focal - rc[2];
      return rn[0] * vx + rn[1] * vy + rn[2] * vz > 0;
    },
  };
}

/** Renders the slab (no background) into a transparent canvas; returns it with its bottom-edge y for the reflection. */
function renderSlabObject(
  tex: HTMLCanvasElement,
  look: SlabLook,
  view: SlabView,
  depth: number
): { canvas: HTMLCanvasElement; baseY: number } {
  const W = tex.width, H = tex.height;
  // front: straight-on face with an oblique extrusion (thickness down-right, like a thin book)
  // tilt: true perspective 3-D rotation
  const proj: Projector =
    view === 'tilt'
      ? makeProjector(-0.55, 0.34, Math.max(W, H) * 2.0)
      : {
          project: ([x, y, z]) => [x + z * 0.62, y + z * 0.78],
          facing: (n) => n[0] > 0 || n[1] > 0,
        };
  const hw = W / 2, hh = H / 2;
  const P = (x: number, y: number, z: number) => proj.project([x, y, z]);

  // bounds
  const corners: V3[] = [];
  for (const x of [-hw, hw]) for (const y of [-hh, hh]) for (const z of [0, depth]) corners.push([x, y, z]);
  const pts = corners.map((c) => proj.project(c));
  const minX = Math.min(...pts.map((p) => p[0])), maxX = Math.max(...pts.map((p) => p[0]));
  const minY = Math.min(...pts.map((p) => p[1])), maxY = Math.max(...pts.map((p) => p[1]));
  const pad = 4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(maxX - minX + pad * 2);
  canvas.height = Math.ceil(maxY - minY + pad * 2);
  const ctx = canvas.getContext('2d')!;
  ctx.translate(-minX + pad, -minY + pad);
  ctx.imageSmoothingQuality = 'high';

  // side faces
  const sides: Array<{ n: V3; quad: V3[]; shade: number }> = [
    { n: [-1, 0, 0], quad: [[-hw, -hh, 0], [-hw, -hh, depth], [-hw, hh, depth], [-hw, hh, 0]], shade: 0.75 },
    { n: [1, 0, 0], quad: [[hw, -hh, 0], [hw, hh, 0], [hw, hh, depth], [hw, -hh, depth]], shade: 0.45 },
    { n: [0, -1, 0], quad: [[-hw, -hh, 0], [hw, -hh, 0], [hw, -hh, depth], [-hw, -hh, depth]], shade: 1 },
    { n: [0, 1, 0], quad: [[-hw, hh, 0], [-hw, hh, depth], [hw, hh, depth], [hw, hh, 0]], shade: 0.35 },
  ];
  for (const sd of sides) {
    const center: V3 = [
      sd.quad.reduce((a, p) => a + p[0], 0) / 4,
      sd.quad.reduce((a, p) => a + p[1], 0) / 4,
      depth / 2,
    ];
    if (!proj.facing(sd.n, center)) continue;
    const q = sd.quad.map((p) => P(p[0], p[1], p[2]));
    const fr = sd.quad.filter((p) => p[2] === 0);
    const fc = P(center[0], center[1], 0);
    const bc = P(center[0], center[1], depth);
    const g = ctx.createLinearGradient(fc[0], fc[1], bc[0], bc[1]);
    g.addColorStop(0, look.sideTop);
    g.addColorStop(1, look.sideBottom);
    ctx.beginPath();
    q.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.fillStyle = `rgba(0,0,0,${(1 - sd.shade) * 0.45})`;
    ctx.fill();
    // fine "page" lines along the thickness, like the edge of a thin book
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    const lines = Math.max(3, Math.round(depth / 4));
    for (let i = 1; i < lines; i++) {
      const t = i / lines;
      const p0 = P(fr[0][0], fr[0][1], depth * t);
      const p1 = P(fr[1][0], fr[1][1], depth * t);
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.stroke();
    }
    ctx.restore();
    const e0 = P(fr[0][0], fr[0][1], 0), e1 = P(fr[1][0], fr[1][1], 0);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(e0[0], e0[1]);
    ctx.lineTo(e1[0], e1[1]);
    ctx.stroke();
  }

  // front face via textured mesh
  const gx = 18, gy = 14;
  const grid: [number, number][][] = [];
  for (let j = 0; j <= gy; j++) {
    grid.push([]);
    for (let i = 0; i <= gx; i++) grid[j].push(P(-hw + (W * i) / gx, -hh + (H * j) / gy, 0));
  }
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      const s00: [number, number] = [(W * i) / gx, (H * j) / gy];
      const s10: [number, number] = [(W * (i + 1)) / gx, (H * j) / gy];
      const s01: [number, number] = [(W * i) / gx, (H * (j + 1)) / gy];
      const s11: [number, number] = [(W * (i + 1)) / gx, (H * (j + 1)) / gy];
      drawTexturedTriangle(ctx, tex, [s00, s10, s11], [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1]]);
      drawTexturedTriangle(ctx, tex, [s00, s11, s01], [grid[j][i], grid[j + 1][i + 1], grid[j + 1][i]]);
    }
  }
  return { canvas, baseY: maxY - minY + pad };
}

export function renderMaterialArtwork(input: MaterialRenderInput): HTMLCanvasElement {
  const { style, source, boardW, boardH, pieces } = input;
  const view: SlabView = input.view ?? 'front';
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
  // Texture at roughly the final size
  // Fit the long side, so portrait photos don't make very tall images
  const longSide = outWidth * (view === 'tilt' ? 0.76 : 0.8);
  const faceW = Math.round(boardW >= boardH ? longSide : (longSide * boardW) / boardH);
  const faceH = Math.round((faceW * boardH) / boardW);
  const tex = buildFaceTexture(input, look, faceW, faceH);
  const depth = Math.round(Math.max(faceW, faceH) * (view === 'tilt' ? 0.075 : 0.045) * (style === 'gold' ? 1.35 : 1));
  const obj = renderSlabObject(tex, look, view, depth);

  // fit object into the output with an even glow on all four sides
  const margin = outWidth * 0.1;
  const scale = Math.min(1, (outWidth - margin * 2) / obj.canvas.width);
  const ow = obj.canvas.width * scale, oh = obj.canvas.height * scale;
  out.width = outWidth;
  out.height = Math.round(oh + margin * 2);
  const ox = (outWidth - ow) / 2, oy = margin;
  const dark = style === 'gold';

  // studio background
  const bg = ctx.createLinearGradient(0, 0, 0, out.height);
  bg.addColorStop(0, look.background[0]);
  bg.addColorStop(1, look.background[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, out.width, out.height);

  // even glow around all four sides (빛 번짐)
  const glowColor = dark
    ? 'rgba(255,196,70,0.75)'
    : style === 'glass'
      ? 'rgba(120,190,185,0.45)'
      : style === 'wood'
        ? 'rgba(150,100,50,0.35)'
        : 'rgba(40,45,60,0.30)';
  ctx.save();
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = outWidth * (dark ? 0.06 : 0.045);
  ctx.drawImage(obj.canvas, ox, oy, ow, oh);
  if (dark) {
    ctx.shadowBlur = outWidth * 0.025;
    ctx.shadowColor = 'rgba(255,220,130,0.8)';
    ctx.drawImage(obj.canvas, ox, oy, ow, oh);
  }
  ctx.restore();
  ctx.drawImage(obj.canvas, ox, oy, ow, oh);

  return out;
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('이미지를 만들지 못했습니다.'))), type, quality);
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  // 아이폰 앱 안에서는 다운로드 대신 공유 시트(이미지 저장 포함)를 열어요.
  if (isNativeApp()) {
    void nativeShareBlob(blob, filename);
    return;
  }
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
  if (isNativeApp()) {
    const r = await nativeShareBlob(blob, filename, title, text);
    return r === 'failed' ? 'downloaded' : r;
  }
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
