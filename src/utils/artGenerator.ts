/**
 * Infinite procedural artwork generator (no network, no API key).
 * Every seed (0, 1, 2, ...) deterministically produces a different painting,
 * so the gallery never runs out of puzzles.
 */

export type ArtStyleId =
  | 'sunset_mountains'
  | 'ocean_waves'
  | 'bauhaus'
  | 'flower_field'
  | 'starry_swirl'
  | 'low_poly'
  | 'misty_forest'
  | 'night_city'
  | 'paint_flow'
  | 'hot_air_balloons';

export const ART_STYLE_IDS: ArtStyleId[] = [
  'sunset_mountains',
  'ocean_waves',
  'bauhaus',
  'flower_field',
  'starry_swirl',
  'low_poly',
  'misty_forest',
  'night_city',
  'paint_flow',
  'hot_air_balloons',
];

export const ART_STYLE_NAMES_KO: Record<ArtStyleId, string> = {
  sunset_mountains: '노을 산맥',
  ocean_waves: '파도의 노래',
  bauhaus: '기하학 추상',
  flower_field: '꽃밭',
  starry_swirl: '소용돌이 밤하늘',
  low_poly: '로우폴리 풍경',
  misty_forest: '안개 숲',
  night_city: '밤의 도시',
  paint_flow: '물감의 흐름',
  hot_air_balloons: '열기구 하늘',
};

type Ctx = CanvasRenderingContext2D;
type Rng = () => number;

function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(n: number): number {
  let h = (n ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

const rr = (rng: Rng, a: number, b: number) => a + rng() * (b - a);
const ri = (rng: Rng, a: number, b: number) => Math.floor(rr(rng, a, b + 1));
const pick = <T,>(rng: Rng, arr: T[]): T => arr[Math.floor(rng() * arr.length)];
const hsl = (h: number, s: number, l: number, a = 1) =>
  `hsla(${((h % 360) + 360) % 360}, ${s}%, ${l}%, ${a})`;

function makePalette(rng: Rng): number[] {
  const base = rng() * 360;
  const scheme = ri(rng, 0, 3);
  if (scheme === 0) return [base, base + 30, base + 60, base + 180, base + 210];
  if (scheme === 1) return [base, base + 120, base + 240, base + 20, base + 140];
  if (scheme === 2) return [base, base + 150, base + 210, base + 15, base - 15];
  return [base, base + 15, base + 30, base + 45, base + 200];
}

export function styleForSeed(seed: number): ArtStyleId {
  // Every block of 10 consecutive seeds contains each style once (in shuffled order),
  // so a gallery page never shows the same kind of painting twice in a row.
  const n = ART_STYLE_IDS.length;
  const block = Math.floor(seed / n);
  const order = ART_STYLE_IDS.map((_, i) => i);
  const rng = mulberry32(hashSeed(block + 12345));
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return ART_STYLE_IDS[order[seed % n]];
}

export function artTitleForSeed(seed: number): string {
  return `${ART_STYLE_NAMES_KO[styleForSeed(seed)]} #${seed + 1}`;
}

/** Fine film grain + soft vignette so every region has texture for puzzle solving. */
function finishTexture(ctx: Ctx, w: number, h: number, rng: Rng) {
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const s = w / 1600;
  const dots = Math.floor((w * h) / 260);
  for (let i = 0; i < dots; i++) {
    const light = rng() > 0.5;
    ctx.fillStyle = light ? `rgba(255,255,255,${rr(rng, 0.02, 0.07)})` : `rgba(0,0,0,${rr(rng, 0.02, 0.08)})`;
    const d = rr(rng, 0.8, 2.2) * s;
    ctx.fillRect(rng() * w, rng() * h, d, d);
  }
}

function skyGradient(ctx: Ctx, w: number, h: number, stops: string[]) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function ridge(ctx: Ctx, w: number, h: number, rng: Rng, baseY: number, amp: number, fill: string | CanvasGradient, jag = 1) {
  ctx.beginPath();
  ctx.moveTo(0, h);
  const f1 = rr(rng, 1, 3), f2 = rr(rng, 3, 7), f3 = rr(rng, 8, 18);
  const p1 = rng() * 10, p2 = rng() * 10, p3 = rng() * 10;
  for (let x = 0; x <= w; x += w / 240) {
    const t = x / w;
    const y =
      baseY -
      amp * (0.55 * Math.sin(t * Math.PI * f1 + p1) + 0.3 * Math.sin(t * Math.PI * f2 + p2) + 0.15 * jag * Math.sin(t * Math.PI * f3 + p3));
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawStars(ctx: Ctx, w: number, h: number, rng: Rng, n: number, maxY = 1) {
  const s = w / 1600;
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = `rgba(255,255,240,${rr(rng, 0.3, 1)})`;
    ctx.beginPath();
    ctx.arc(rng() * w, rng() * h * maxY, rr(rng, 0.6, 2.4) * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ---------------- Styles ---------------- */

function sunsetMountains(ctx: Ctx, w: number, h: number, rng: Rng) {
  const hue = rr(rng, 0, 360);
  skyGradient(ctx, w, h, [hsl(hue + 220, 55, 22), hsl(hue + 280, 50, 45), hsl(hue + 10, 85, 62), hsl(hue + 40, 95, 72)]);
  drawStars(ctx, w, h, rng, 220, 0.35);
  const sx = rr(rng, 0.2, 0.8) * w, sy = h * rr(rng, 0.42, 0.55), sr = Math.min(w, h) * rr(rng, 0.07, 0.12);
  const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr * 5);
  glow.addColorStop(0, hsl(hue + 45, 100, 85, 0.9));
  glow.addColorStop(1, hsl(hue + 45, 100, 70, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = hsl(hue + 50, 100, 88);
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fill();
  const layers = ri(rng, 5, 7);
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    ridge(ctx, w, h, rng, h * (0.5 + t * 0.42), h * rr(rng, 0.08, 0.18) * (1 - t * 0.4), hsl(hue + 250 + t * 40, 35 + t * 10, 55 - t * 45), 1.5);
  }
  // birds
  ctx.strokeStyle = 'rgba(20,20,30,0.7)';
  ctx.lineWidth = 2 * (w / 1600);
  for (let i = 0; i < ri(rng, 4, 10); i++) {
    const bx = rng() * w, by = rr(rng, 0.15, 0.4) * h, bs = rr(rng, 8, 18) * (w / 1600);
    ctx.beginPath();
    ctx.moveTo(bx - bs, by);
    ctx.quadraticCurveTo(bx - bs / 2, by - bs / 2, bx, by);
    ctx.quadraticCurveTo(bx + bs / 2, by - bs / 2, bx + bs, by);
    ctx.stroke();
  }
}

function oceanWaves(ctx: Ctx, w: number, h: number, rng: Rng) {
  const hue = rr(rng, 170, 230);
  const warm = rr(rng, 0, 50);
  skyGradient(ctx, w, h * 0.45, [hsl(hue + 10, 60, 35), hsl(warm, 80, 75)]);
  const mx = rr(rng, 0.15, 0.85) * w, my = h * rr(rng, 0.15, 0.3);
  ctx.fillStyle = hsl(warm + 40, 90, 92);
  ctx.beginPath();
  ctx.arc(mx, my, Math.min(w, h) * 0.07, 0, Math.PI * 2);
  ctx.fill();
  // clouds
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = `rgba(255,255,255,${rr(rng, 0.08, 0.25)})`;
    ctx.beginPath();
    ctx.ellipse(rng() * w, rr(rng, 0.05, 0.38) * h, rr(rng, 60, 220) * (w / 1600), rr(rng, 10, 30) * (w / 1600), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const waves = 26;
  for (let i = 0; i < waves; i++) {
    const t = i / (waves - 1);
    const y0 = h * (0.42 + t * 0.6);
    const amp = h * (0.008 + t * 0.03);
    const freq = rr(rng, 4, 9) / (1 + t);
    const ph = rng() * 10;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += w / 200) {
      const y = y0 + amp * Math.sin((x / w) * Math.PI * 2 * freq + ph) + amp * 0.4 * Math.sin((x / w) * Math.PI * 9 * freq + ph * 2);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = hsl(hue + t * 15, 60 + t * 10, 48 - t * 28);
    ctx.fill();
    // foam crest
    ctx.strokeStyle = `rgba(255,255,255,${0.12 + 0.25 * (1 - t)})`;
    ctx.lineWidth = (1 + t * 3) * (w / 1600);
    ctx.stroke();
  }
}

function bauhaus(ctx: Ctx, w: number, h: number, rng: Rng) {
  const pal = makePalette(rng);
  ctx.fillStyle = hsl(pal[0] + 30, 25, 90);
  ctx.fillRect(0, 0, w, h);
  const cols = ri(rng, 4, 6), rows = ri(rng, 3, 5);
  const cw = w / cols, ch = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cw, y = r * ch;
      ctx.fillStyle = hsl(pick(rng, pal), rr(rng, 45, 80), rr(rng, 35, 70));
      ctx.fillRect(x, y, cw, ch);
      const kind = ri(rng, 0, 4);
      ctx.fillStyle = hsl(pick(rng, pal), rr(rng, 50, 85), rr(rng, 25, 80));
      ctx.beginPath();
      if (kind === 0) ctx.arc(x + cw / 2, y + ch / 2, Math.min(cw, ch) * rr(rng, 0.25, 0.45), 0, Math.PI * 2);
      else if (kind === 1) {
        const q = ri(rng, 0, 3);
        const cx = x + (q % 2) * cw, cy = y + Math.floor(q / 2) * ch;
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, Math.min(cw, ch), (q * Math.PI) / 2, (q * Math.PI) / 2 + Math.PI / 2);
      } else if (kind === 2) {
        ctx.moveTo(x, y + ch);
        ctx.lineTo(x + cw / 2, y);
        ctx.lineTo(x + cw, y + ch);
      } else if (kind === 3) {
        for (let k = 0; k < 4; k++) ctx.rect(x, y + (k * ch) / 4, cw, ch / 8);
      } else {
        ctx.arc(x + cw / 2, y + ch, Math.min(cw, ch) / 2, Math.PI, 0);
      }
      ctx.fill();
      // small accent dots
      ctx.fillStyle = hsl(pick(rng, pal), 70, rr(rng, 15, 90));
      for (let k = 0; k < ri(rng, 0, 6); k++) {
        ctx.beginPath();
        ctx.arc(x + rng() * cw, y + rng() * ch, Math.min(cw, ch) * rr(rng, 0.02, 0.06), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // thin lines overlay
  ctx.strokeStyle = 'rgba(20,20,20,0.75)';
  ctx.lineWidth = 3 * (w / 1600);
  for (let i = 0; i < ri(rng, 3, 7); i++) {
    ctx.beginPath();
    ctx.moveTo(rng() * w, 0);
    ctx.lineTo(rng() * w, h);
    ctx.stroke();
  }
}

function flowerField(ctx: Ctx, w: number, h: number, rng: Rng) {
  const pal = makePalette(rng);
  skyGradient(ctx, w, h * 0.4, [hsl(205, 70, 70), hsl(195, 60, 88)]);
  ridge(ctx, w, h, rng, h * 0.4, h * 0.05, hsl(130, 30, 55), 0.5);
  const grass = ctx.createLinearGradient(0, h * 0.38, 0, h);
  grass.addColorStop(0, hsl(110, 45, 45));
  grass.addColorStop(1, hsl(120, 50, 22));
  ctx.fillStyle = grass;
  ctx.fillRect(0, h * 0.42, w, h);
  const n = 1400;
  for (let i = 0; i < n; i++) {
    const t = Math.pow(rng(), 0.7);
    const y = h * (0.42 + t * 0.6);
    const x = rng() * w;
    const size = (2 + t * 26) * (w / 1600);
    // stem
    ctx.strokeStyle = hsl(120, 45, 25 + rng() * 15, 0.8);
    ctx.lineWidth = Math.max(1, size * 0.12);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rr(rng, -3, 3), y + size * 2.5);
    ctx.stroke();
    const petals = ri(rng, 5, 8);
    const ph = pick(rng, pal);
    ctx.fillStyle = hsl(ph, rr(rng, 60, 90), rr(rng, 50, 75));
    for (let p = 0; p < petals; p++) {
      const a = (p / petals) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * size * 0.5, y + Math.sin(a) * size * 0.5, size * 0.45, size * 0.25, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = hsl(45, 95, 55);
    ctx.beginPath();
    ctx.arc(x, y, size * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
}

function starrySwirl(ctx: Ctx, w: number, h: number, rng: Rng) {
  const hue = rr(rng, 200, 250);
  skyGradient(ctx, w, h, [hsl(hue, 60, 18), hsl(hue + 10, 55, 32)]);
  const s = w / 1600;
  const centers = Array.from({ length: ri(rng, 2, 4) }, () => ({ x: rng() * w, y: rr(rng, 0.1, 0.6) * h, r: rr(rng, 120, 320) * s, dir: rng() > 0.5 ? 1 : -1 }));
  // brush strokes following swirl field
  for (let i = 0; i < 9000; i++) {
    let x = rng() * w, y = rng() * h * 0.75;
    let ax = 0, ay = 0;
    for (const c of centers) {
      const dx = x - c.x, dy = y - c.y;
      const d = Math.hypot(dx, dy) + 1;
      const f = Math.exp(-d / (c.r * 1.6));
      ax += (-dy / d) * f * c.dir;
      ay += (dx / d) * f * c.dir;
    }
    ax += 1;
    ay += 0.15 * Math.sin(x * 0.01);
    const m = Math.hypot(ax, ay) || 1;
    const len = rr(rng, 10, 26) * s;
    ctx.strokeStyle = hsl(hue + rr(rng, -25, 25), rr(rng, 50, 80), rr(rng, 30, 70), 0.75);
    ctx.lineWidth = rr(rng, 2, 5) * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    x += (ax / m) * len;
    y += (ay / m) * len;
    ctx.lineTo(x, y);
    ctx.stroke();
  }
  // glowing stars
  for (let i = 0; i < ri(rng, 8, 14); i++) {
    const x = rng() * w, y = rr(rng, 0.03, 0.6) * h, r = rr(rng, 12, 40) * s;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.5);
    g.addColorStop(0, 'rgba(255,250,200,1)');
    g.addColorStop(0.35, 'rgba(255,230,120,0.7)');
    g.addColorStop(1, 'rgba(255,230,120,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // village hills
  ridge(ctx, w, h, rng, h * 0.85, h * 0.07, hsl(hue + 20, 40, 14), 1);
  for (let i = 0; i < 40; i++) {
    const bx = rng() * w, by = h * rr(rng, 0.86, 0.97), bw = rr(rng, 16, 40) * s;
    ctx.fillStyle = hsl(hue + 30, 25, 20);
    ctx.fillRect(bx, by - bw, bw, bw);
    ctx.fillStyle = 'rgba(255,220,120,0.85)';
    ctx.fillRect(bx + bw * 0.35, by - bw * 0.65, bw * 0.3, bw * 0.3);
  }
}

function lowPoly(ctx: Ctx, w: number, h: number, rng: Rng) {
  const pal = makePalette(rng);
  const cols = 22, rows = 16;
  const pts: Array<Array<[number, number]>> = [];
  for (let r = 0; r <= rows; r++) {
    pts.push([]);
    for (let c = 0; c <= cols; c++) {
      const jx = c === 0 || c === cols ? 0 : rr(rng, -0.4, 0.4);
      const jy = r === 0 || r === rows ? 0 : rr(rng, -0.4, 0.4);
      pts[r].push([((c + jx) / cols) * w, ((r + jy) / rows) * h]);
    }
  }
  const lx = rng() * w, ly = rng() * h;
  const color = (x: number, y: number) => {
    const t = y / h;
    const hue = pal[0] + (pal[2] - pal[0]) * t + 20 * Math.sin(x / w * 4);
    const light = 30 + 40 * (1 - Math.hypot(x - lx, y - ly) / Math.hypot(w, h)) + rr(rng, -6, 6);
    return hsl(hue, 60, light);
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = pts[r][c], b = pts[r][c + 1], d = pts[r + 1][c], e = pts[r + 1][c + 1];
      const tris = rng() > 0.5 ? [[a, b, e], [a, e, d]] : [[a, b, d], [b, e, d]];
      for (const tri of tris) {
        const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
        ctx.fillStyle = color(cx, cy);
        ctx.beginPath();
        ctx.moveTo(tri[0][0], tri[0][1]);
        ctx.lineTo(tri[1][0], tri[1][1]);
        ctx.lineTo(tri[2][0], tri[2][1]);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }
}

function mistyForest(ctx: Ctx, w: number, h: number, rng: Rng) {
  const hue = rr(rng, 0, 360);
  skyGradient(ctx, w, h, [hsl(hue, 35, 82), hsl(hue + 20, 30, 62)]);
  const s = w / 1600;
  const layers = 6;
  for (let l = 0; l < layers; l++) {
    const t = l / (layers - 1);
    const color = hsl(hue + 140 + t * 20, 25 + t * 20, 70 - t * 55);
    const baseY = h * (0.45 + t * 0.45);
    ridge(ctx, w, h, rng, baseY + h * 0.05, h * 0.03, color, 0.5);
    const trees = Math.floor(18 + t * 30);
    for (let i = 0; i < trees; i++) {
      const x = rng() * w;
      const th = rr(rng, 80, 200) * s * (0.5 + t);
      const tw = th * rr(rng, 0.28, 0.4);
      const y = baseY + rr(rng, -10, 30) * s;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const yy = y - th * (k / 4);
        const ww = tw * (1 - k / 5);
        ctx.moveTo(x - ww / 2, yy);
        ctx.lineTo(x, yy - th * 0.42);
        ctx.lineTo(x + ww / 2, yy);
      }
      ctx.fill();
      ctx.fillRect(x - tw * 0.05, y, tw * 0.1, th * 0.15);
    }
    // fog
    const fog = ctx.createLinearGradient(0, baseY - h * 0.1, 0, baseY + h * 0.06);
    fog.addColorStop(0, hsl(hue, 30, 90, 0));
    fog.addColorStop(1, hsl(hue, 30, 90, 0.35 * (1 - t)));
    ctx.fillStyle = fog;
    ctx.fillRect(0, baseY - h * 0.1, w, h * 0.16);
  }
}

function nightCity(ctx: Ctx, w: number, h: number, rng: Rng) {
  const hue = rr(rng, 200, 300);
  skyGradient(ctx, w, h, [hsl(hue, 60, 10), hsl(hue + 30, 55, 28), hsl(hue + 80, 70, 45)]);
  drawStars(ctx, w, h, rng, 300, 0.5);
  const s = w / 1600;
  ctx.fillStyle = 'rgba(255,250,230,0.95)';
  ctx.beginPath();
  ctx.arc(rng() * w, h * rr(rng, 0.08, 0.25), 45 * s, 0, Math.PI * 2);
  ctx.fill();
  for (let layer = 0; layer < 3; layer++) {
    const t = layer / 2;
    let x = -20 * s;
    while (x < w) {
      const bw = rr(rng, 50, 140) * s;
      const bh = h * rr(rng, 0.2, 0.55) * (0.6 + t * 0.5);
      const top = h - bh;
      ctx.fillStyle = hsl(hue + 10, 30, 8 + (2 - layer) * 7);
      ctx.fillRect(x, top, bw, bh);
      const winW = 7 * s, winH = 10 * s, gap = 7 * s;
      for (let wy = top + gap; wy < h - winH; wy += winH + gap) {
        for (let wx = x + gap; wx < x + bw - winW; wx += winW + gap) {
          if (rng() < 0.45) {
            ctx.fillStyle = rng() < 0.8 ? hsl(rr(rng, 35, 55), 95, rr(rng, 55, 80), 0.6 + t * 0.4) : hsl(rr(rng, 170, 320), 90, 65);
            ctx.fillRect(wx, wy, winW, winH);
          }
        }
      }
      x += bw + rr(rng, 0, 10) * s;
    }
  }
  // water reflection band
  const g = ctx.createLinearGradient(0, h * 0.9, 0, h);
  g.addColorStop(0, hsl(hue, 50, 15, 0.2));
  g.addColorStop(1, hsl(hue, 50, 10, 0.8));
  ctx.fillStyle = g;
  ctx.fillRect(0, h * 0.9, w, h * 0.1);
}

function paintFlow(ctx: Ctx, w: number, h: number, rng: Rng) {
  const pal = makePalette(rng);
  ctx.fillStyle = hsl(pal[0], 30, 15);
  ctx.fillRect(0, 0, w, h);
  const s = w / 1600;
  const fx = rr(rng, 0.002, 0.005), fy = rr(rng, 0.002, 0.005), p1 = rng() * 10, p2 = rng() * 10;
  const angle = (x: number, y: number) =>
    Math.sin(x * fx + p1) * 2.2 + Math.cos(y * fy + p2) * 2.2 + Math.sin((x + y) * fx * 0.5) * 1.2;
  for (let i = 0; i < 2600; i++) {
    let x = rng() * w, y = rng() * h;
    const ph = pick(rng, pal);
    ctx.strokeStyle = hsl(ph, rr(rng, 55, 90), rr(rng, 35, 75), 0.8);
    ctx.lineWidth = rr(rng, 2, 9) * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    const steps = ri(rng, 10, 40);
    for (let k = 0; k < steps; k++) {
      const a = angle(x, y);
      x += Math.cos(a) * 6 * s;
      y += Math.sin(a) * 6 * s;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function hotAirBalloons(ctx: Ctx, w: number, h: number, rng: Rng) {
  const pal = makePalette(rng);
  skyGradient(ctx, w, h, [hsl(200, 70, 62), hsl(30, 80, 82)]);
  const s = w / 1600;
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = `rgba(255,255,255,${rr(rng, 0.25, 0.6)})`;
    const cx = rng() * w, cy = rng() * h * 0.7;
    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      ctx.arc(cx + rr(rng, -60, 60) * s, cy + rr(rng, -15, 15) * s, rr(rng, 20, 50) * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ridge(ctx, w, h, rng, h * 0.85, h * 0.06, hsl(100, 30, 40), 1);
  ridge(ctx, w, h, rng, h * 0.95, h * 0.04, hsl(110, 35, 28), 1);
  const n = ri(rng, 10, 20);
  const balloons = Array.from({ length: n }, () => ({ x: rng() * w, y: rr(rng, 0.08, 0.75) * h, r: rr(rng, 25, 90) * s }));
  balloons.sort((a, b) => a.r - b.r);
  for (const b of balloons) {
    const stripes = ri(rng, 5, 9);
    const c1 = pick(rng, pal), c2 = pick(rng, pal);
    for (let k = 0; k < stripes; k++) {
      ctx.fillStyle = hsl(k % 2 ? c1 : c2, 75, k % 2 ? 55 : 70);
      ctx.beginPath();
      const a0 = Math.PI + (k / stripes) * Math.PI, a1 = Math.PI + ((k + 1) / stripes) * Math.PI;
      ctx.moveTo(b.x, b.y + b.r * 1.35);
      ctx.lineTo(b.x + Math.cos(a0) * b.r, b.y);
      ctx.arc(b.x, b.y, b.r, a0, a1);
      ctx.lineTo(b.x, b.y + b.r * 1.35);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(60,40,20,0.8)';
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.moveTo(b.x - b.r * 0.3, b.y + b.r * 1.15);
    ctx.lineTo(b.x - b.r * 0.15, b.y + b.r * 1.55);
    ctx.moveTo(b.x + b.r * 0.3, b.y + b.r * 1.15);
    ctx.lineTo(b.x + b.r * 0.15, b.y + b.r * 1.55);
    ctx.stroke();
    ctx.fillStyle = hsl(30, 45, 35);
    ctx.fillRect(b.x - b.r * 0.17, b.y + b.r * 1.55, b.r * 0.34, b.r * 0.25);
  }
}

const RENDERERS: Record<ArtStyleId, (ctx: Ctx, w: number, h: number, rng: Rng) => void> = {
  sunset_mountains: sunsetMountains,
  ocean_waves: oceanWaves,
  bauhaus,
  flower_field: flowerField,
  starry_swirl: starrySwirl,
  low_poly: lowPoly,
  misty_forest: mistyForest,
  night_city: nightCity,
  paint_flow: paintFlow,
  hot_air_balloons: hotAirBalloons,
};

/** Draw artwork #seed. Smaller sizes are proportionally scaled versions of the same painting. */
export function renderArtwork(seed: number, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  // Always draw in a 1600x1200 coordinate space so thumbnail === full image.
  ctx.scale(width / 1600, height / 1200);
  const rng = mulberry32(hashSeed(seed));
  RENDERERS[styleForSeed(seed)](ctx, 1600, 1200, rng);
  finishTexture(ctx, 1600, 1200, mulberry32(hashSeed(seed + 99991)));
  return canvas;
}

const thumbCache = new Map<number, string>();

export function getArtworkThumb(seed: number): string {
  const hit = thumbCache.get(seed);
  if (hit) return hit;
  const url = renderArtwork(seed, 480, 360).toDataURL('image/jpeg', 0.82);
  if (thumbCache.size > 200) thumbCache.clear();
  thumbCache.set(seed, url);
  return url;
}

export function getArtworkFull(seed: number): string {
  return renderArtwork(seed, 1600, 1200).toDataURL('image/jpeg', 0.92);
}

/** Free photo source (Lorem Picsum): no API key, needs internet. */
export function getPhotoUrl(seed: number, w = 1600, h = 1200): string {
  return `https://picsum.photos/seed/atelier-${seed}/${w}/${h}`;
}
