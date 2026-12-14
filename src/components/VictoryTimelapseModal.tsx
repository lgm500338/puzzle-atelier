import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download, Loader2, Pause, Play, RotateCcw, Share2, Trophy, Volume2, VolumeX, X } from 'lucide-react';
import type { UIStrings } from '../i18n/translations';
import type { SolveStep } from '../types/puzzle';
import type { PieceSprite } from '../utils/jigsawEngine';
import { soundEngine } from '../utils/sound';
import {
  MATERIAL_STYLES,
  SLAB_VIEWS,
  type SlabView,
  type MaterialPiece,
  type MaterialStyle,
  canvasToBlob,
  downloadBlob,
  renderMaterialArtwork,
  shareImageBlob,
} from '../utils/materialArt';
import { isNativeApp } from '../utils/native';

interface VictoryTimelapseModalProps {
  puzzleTitle: string;
  pieceCount: number;
  elapsedSeconds: number;
  boardW: number;
  boardH: number;
  sourceCanvas: HTMLCanvasElement;
  sprites: Map<number, PieceSprite>;
  pieceTargets: Map<number, { x: number; y: number }>;
  solveHistory: SolveStep[];
  isMuted: boolean;
  isLightBoard?: boolean;
  t: UIStrings;
  onToggleMute: () => void;
  onReplayPuzzle: () => void;
  onBackToGallery: () => void;
}

function formatDuration(totalSec: number): string {
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const VictoryTimelapseModal: React.FC<VictoryTimelapseModalProps> = ({
  puzzleTitle,
  pieceCount,
  elapsedSeconds,
  boardW,
  boardH,
  sourceCanvas,
  sprites,
  pieceTargets,
  solveHistory,
  isMuted,
  isLightBoard = false,
  t,
  onToggleMute,
  onReplayPuzzle,
  onBackToGallery,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isPlayingTimelapse, setIsPlayingTimelapse] = useState(true);
  const [timelapseProgress, setTimelapseProgress] = useState(0);
  const rafRef = useRef<number | null>(null);

  // Automatically play Beethoven's Für Elise when completed
  useEffect(() => {
    if (!isMuted) {
      soundEngine.playFurElise();
    }
    return () => {
      soundEngine.stopMusic();
    };
  }, [isMuted]);

  const orderedIds = React.useMemo(() => {
    if (solveHistory.length > 0) {
      const seen = new Set<number>();
      const list: number[] = [];
      for (const s of solveHistory) {
        if (!seen.has(s.pieceId)) {
          seen.add(s.pieceId);
          list.push(s.pieceId);
        }
      }
      for (const id of pieceTargets.keys()) {
        if (!seen.has(id)) list.push(id);
      }
      return list;
    }
    return Array.from(pieceTargets.keys());
  }, [solveHistory, pieceTargets]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const previewW = 720;
    const previewH = Math.round((previewW * boardH) / boardW);
    canvas.width = previewW;
    canvas.height = previewH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scale = previewW / boardW;
    const total = orderedIds.length;
    const durationMs = Math.min(8200, Math.max(4000, total * 6));
    let startTs: number | null = null;

    const renderFrame = (fraction: number) => {
      ctx.clearRect(0, 0, previewW, previewH);
      ctx.save();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, previewW, previewH);
      ctx.globalAlpha = 0.14;
      ctx.filter = 'grayscale(100%)';
      ctx.drawImage(sourceCanvas, 0, 0, previewW, previewH);
      ctx.restore();

      const countToShow = Math.min(total, Math.max(1, Math.floor(fraction * total)));
      ctx.save();
      ctx.scale(scale, scale);
      for (let i = 0; i < countToShow; i++) {
        const id = orderedIds[i];
        const sprite = sprites.get(id);
        const target = pieceTargets.get(id);
        if (!sprite || !target) continue;
        ctx.drawImage(
          sprite.canvas,
          target.x + sprite.offsetX,
          target.y + sprite.offsetY,
          sprite.logicalW,
          sprite.logicalH
        );
      }
      ctx.restore();
    };

    if (!isPlayingTimelapse) {
      renderFrame(timelapseProgress || 1);
      return;
    }

    const step = (ts: number) => {
      if (startTs === null) startTs = ts;
      const elapsed = ts - startTs;
      const frac = Math.min(1, elapsed / durationMs);
      setTimelapseProgress(frac);
      renderFrame(frac);

      if (frac < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        setIsPlayingTimelapse(false);
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlayingTimelapse, orderedIds, boardW, boardH, sourceCanvas, sprites, pieceTargets]);

  const handleRestartTimelapse = () => {
    setTimelapseProgress(0);
    setIsPlayingTimelapse(true);
  };

  const [sheetOpen, setSheetOpen] = useState(false);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-3 sm:p-6 overflow-y-auto">
      <div
        className={`w-full max-w-2xl rounded-3xl border shadow-2xl overflow-hidden my-auto ${
          isLightBoard
            ? 'bg-white border-slate-200 text-slate-900'
            : 'bg-[#131926] border-slate-800 text-slate-100'
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 pt-5 pb-3 flex items-start justify-between gap-4 border-b ${
            isLightBoard ? 'border-slate-200' : 'border-slate-800'
          }`}
        >
          <div>
            <div
              className={`flex items-center gap-2 text-xs font-semibold ${
                isLightBoard ? 'text-amber-600' : 'text-amber-400'
              }`}
            >
              <Trophy className="w-4 h-4 shrink-0" />
              <span>{t.victoryTitle}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {pieceCount.toLocaleString()} {t.piecesUnit}
              </span>
            </div>
            <p
              className={`mt-1.5 text-sm font-semibold tabular-nums ${
                isLightBoard ? 'text-slate-800' : 'text-slate-200'
              }`}
            >
              {t.elapsedTime} {formatDuration(elapsedSeconds)}
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition shrink-0 ${
              isLightBoard
                ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
            aria-label={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>
        </div>

        {/* Timelapse Canvas */}
        <div className={`p-4 sm:p-5 ${isLightBoard ? 'bg-slate-50' : 'bg-slate-950/60'}`}>
          {/* Glass-tile slab: thin raised rim + visible thickness + glossy surface */}
          <div
            className="relative w-fit max-w-full mx-auto rounded-2xl overflow-hidden bg-slate-950 mb-1.5"
            style={{
              boxShadow:
                '1px 1px 0 #b7d2ce, 2px 2px 0 #a3c4bf, 3px 3px 0 #8fb5b0, 4px 4px 0 #7ba6a1, 5px 5px 0 #6a9893, 10px 16px 26px rgba(0,0,0,0.35)',
            }}
          >
            <canvas ref={canvasRef} className="block max-w-full max-h-[44vh] w-auto h-auto" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-2xl"
              style={{
                background:
                  'linear-gradient(125deg, rgba(255,255,255,0.32) 0%, rgba(255,255,255,0.08) 26%, rgba(255,255,255,0) 30%, rgba(255,255,255,0) 62%, rgba(255,255,255,0.12) 66%, rgba(255,255,255,0) 72%), linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 16%)',
                boxShadow:
                  'inset 2px 2px 0 rgba(255,255,255,0.85), inset -2px -2px 0 rgba(30,70,70,0.45), inset 0 0 0 3px rgba(255,255,255,0.18), inset 0 0 40px rgba(70,130,125,0.25)',
              }}
            />
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                if (timelapseProgress >= 0.999) {
                  handleRestartTimelapse();
                } else {
                  setIsPlayingTimelapse((v) => !v);
                }
              }}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                isLightBoard
                  ? 'bg-slate-200 hover:bg-slate-300 text-slate-900'
                  : 'bg-slate-800 hover:bg-slate-700 text-white'
              }`}
            >
              {isPlayingTimelapse ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>
                {timelapseProgress >= 0.999
                  ? t.timelapseReplay
                  : isPlayingTimelapse
                    ? t.pause
                    : t.play}
              </span>
            </button>

            <span className={`text-xs tabular-nums ${isLightBoard ? 'text-slate-600' : 'text-slate-400'}`}>
              {t.progress} {Math.round(timelapseProgress * 100)}%
            </span>
          </div>
        </div>

        {/* Footer Actions */}
        <div
          className={`px-5 py-4 border-t flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 ${
            isLightBoard
              ? 'bg-white border-slate-200'
              : 'bg-[#131926] border-slate-800'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                isLightBoard
                  ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800'
                  : 'border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-amber-300'
              }`}
            >
              <Download className="w-4 h-4" />
              <span>{t.saveJigsawImage}</span>
            </button>
            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                isLightBoard
                  ? 'border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800'
                  : 'border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-sky-300'
              }`}
            >
              <Share2 className="w-4 h-4" />
              <span>{t.shareImage}</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onReplayPuzzle}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                isLightBoard
                  ? 'border-slate-200 text-slate-700 hover:bg-slate-100'
                  : 'border-slate-700 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t.playAgain}</span>
            </button>
            <button
              type="button"
              onClick={onBackToGallery}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-bold transition whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t.toGallery}</span>
            </button>
          </div>
        </div>
      </div>

      {sheetOpen && (
        <SaveShareSheet
          puzzleTitle={puzzleTitle}
          pieceCount={pieceCount}
          boardW={boardW}
          boardH={boardH}
          sourceCanvas={sourceCanvas}
          sprites={sprites}
          pieceTargets={pieceTargets}
          isLightBoard={isLightBoard}
          t={t}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </div>
  );
};

interface SaveShareSheetProps {
  puzzleTitle: string;
  pieceCount: number;
  boardW: number;
  boardH: number;
  sourceCanvas: HTMLCanvasElement;
  sprites: Map<number, PieceSprite>;
  pieceTargets: Map<number, { x: number; y: number }>;
  isLightBoard: boolean;
  t: UIStrings;
  onClose: () => void;
}

const SaveShareSheet: React.FC<SaveShareSheetProps> = ({
  puzzleTitle,
  pieceCount,
  boardW,
  boardH,
  sourceCanvas,
  sprites,
  pieceTargets,
  isLightBoard,
  t,
  onClose,
}) => {
  const [style, setStyle] = useState<MaterialStyle>('glass');
  const [view, setView] = useState<SlabView>('front');
  const [thumbs, setThumbs] = useState<Partial<Record<MaterialStyle, string>>>({});
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'share' | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const pieces: MaterialPiece[] = React.useMemo(() => {
    const list: MaterialPiece[] = [];
    for (const [id, sprite] of sprites.entries()) {
      const target = pieceTargets.get(id);
      if (!target) continue;
      list.push({ path: sprite.path, x: target.x, y: target.y, cellW: sprite.cellW, cellH: sprite.cellH });
    }
    return list;
  }, [sprites, pieceTargets]);

  const styleLabel: Record<MaterialStyle, string> = {
    original: t.styleOriginal,
    jigsaw: t.styleJigsaw,
    tile: t.styleTile,
    glass: t.styleGlass,
    wood: t.styleWood,
    gold: t.styleGold,
  };

  const render = React.useCallback(
    (st: MaterialStyle, outWidth: number) =>
      renderMaterialArtwork({ style: st, view, source: sourceCanvas, boardW, boardH, pieces, outWidth }),
    [sourceCanvas, boardW, boardH, pieces, view]
  );

  // Small thumbnails for every style (rendered one per frame so the UI stays responsive)
  useEffect(() => {
    let cancelled = false;
    let i = 0;
    setThumbs((prev) => ({ original: prev.original, jigsaw: prev.jigsaw }));
    const next = () => {
      if (cancelled || i >= MATERIAL_STYLES.length) return;
      const st = MATERIAL_STYLES[i++];
      const url = render(st, 220).toDataURL('image/jpeg', 0.8);
      setThumbs((prev) => ({ ...prev, [st]: url }));
      requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
    return () => {
      cancelled = true;
    };
  }, [render]);

  // Larger preview of the selected style
  useEffect(() => {
    setPreview(null);
    const id = window.setTimeout(() => {
      setPreview(render(style, 900).toDataURL('image/jpeg', 0.88));
    }, 30);
    return () => window.clearTimeout(id);
  }, [style, render]);

  // Full-size files are prepared ahead of the tap, because phones only allow the
  // share sheet to open within a few seconds of the user's tap.
  const blobCache = useRef(new Map<string, Promise<Blob>>());
  const makeFullBlob = React.useCallback(
    (st: MaterialStyle) => {
      const key = `${st}-${view}`;
      const hit = blobCache.current.get(key);
      if (hit) return hit;
      const width = Math.min(2800, Math.max(1800, sourceCanvas.width));
      const canvas = render(st, st === 'original' ? sourceCanvas.width : width);
      const p =
        st === 'original' || st === 'jigsaw'
          ? canvasToBlob(canvas, 'image/png')
          : canvasToBlob(canvas, 'image/jpeg', 0.93);
      blobCache.current.set(key, p);
      p.catch(() => blobCache.current.delete(key));
      return p;
    },
    [render, sourceCanvas, view]
  );

  useEffect(() => {
    if (!preview) return;
    const id = window.setTimeout(() => {
      makeFullBlob(style);
    }, 150);
    return () => window.clearTimeout(id);
  }, [preview, style, makeFullBlob]);

  const fileName = (blob: Blob) =>
    `puzzle-atelier_${pieceCount}_${style}-${view}_${Date.now().toString(36)}.${blob.type === 'image/png' ? 'png' : 'jpg'}`;

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4200);
  };

  const handleSave = async () => {
    setBusy('save');
    await new Promise((r) => setTimeout(r, 30));
    try {
      const blob = await makeFullBlob(style);
      downloadBlob(blob, fileName(blob));
      // 아이폰 앱에서는 공유 시트가 열려서 "이미지 저장"으로 저장해요 (저장 완료 안내는 생략)
      if (!isNativeApp()) showToast(t.savedToast);
    } finally {
      setBusy(null);
    }
  };

  const handleShare = async () => {
    setBusy('share');
    try {
      const blob = await makeFullBlob(style);
      const result = await shareImageBlob(blob, fileName(blob), t.appName, t.shareText);
      if (result === 'downloaded') showToast(t.shareFallbackToast);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm">
      <div
        className={`w-full max-w-2xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border shadow-2xl ${
          isLightBoard ? 'bg-white border-slate-200 text-slate-900' : 'bg-[#131926] border-slate-800 text-slate-100'
        }`}
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h3 className="text-base font-bold">{t.saveSheetTitle}</h3>
          <button
            type="button"
            onClick={onClose}
            className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl ${
              isLightBoard ? 'hover:bg-slate-100' : 'hover:bg-slate-800'
            }`}
            aria-label={t.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5">
          <div
            className={`relative rounded-2xl overflow-hidden border flex items-center justify-center min-h-[180px] ${
              isLightBoard ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800'
            }`}
          >
            {preview ? (
              <img src={preview} alt={styleLabel[style]} className="w-full max-h-[42vh] object-contain block" />
            ) : (
              <div className="flex items-center gap-2 text-sm text-slate-400 py-16">
                <Loader2 className="w-4 h-4 animate-spin" />
                {t.rendering}
              </div>
            )}
          </div>
        </div>

        {style !== 'original' && style !== 'jigsaw' && (
          <div className="px-5 pt-4">
            <div
              className={`grid grid-cols-2 p-1 rounded-xl border ${
                isLightBoard ? 'bg-slate-100 border-slate-200' : 'bg-slate-900 border-slate-800'
              }`}
            >
              {SLAB_VIEWS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setView(v)}
                  className={`min-h-[38px] rounded-lg text-sm font-semibold transition ${
                    view === v
                      ? 'bg-amber-500 text-slate-950'
                      : isLightBoard
                        ? 'text-slate-600'
                        : 'text-slate-300'
                  }`}
                >
                  {v === 'front' ? t.viewFront : t.viewTilt}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="px-5 pt-4 grid grid-cols-3 gap-2.5">
          {MATERIAL_STYLES.map((st) => {
            const active = st === style;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStyle(st)}
                className={`rounded-xl overflow-hidden border-2 text-left transition ${
                  active
                    ? 'border-amber-500 ring-2 ring-amber-400/40'
                    : isLightBoard
                      ? 'border-slate-200 hover:border-amber-300'
                      : 'border-slate-800 hover:border-amber-400/40'
                }`}
              >
                <div className={`aspect-[4/3] ${isLightBoard ? 'bg-slate-100' : 'bg-slate-900'}`}>
                  {thumbs[st] && <img src={thumbs[st]} alt="" className="w-full h-full object-cover" />}
                </div>
                <div
                  className={`px-2 py-1.5 text-[11px] sm:text-xs font-semibold truncate ${
                    active ? 'text-amber-600' : isLightBoard ? 'text-slate-700' : 'text-slate-300'
                  }`}
                >
                  {styleLabel[st]}
                </div>
              </button>
            );
          })}
        </div>

        {toast && (
          <div
            className={`mx-5 mt-3 rounded-xl px-3 py-2 text-xs ${
              isLightBoard ? 'bg-emerald-50 text-emerald-800' : 'bg-emerald-500/15 text-emerald-300'
            }`}
          >
            {toast}
          </div>
        )}

        <div className="px-5 py-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleSave}
            className={`inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl border text-sm font-bold transition disabled:opacity-60 ${
              isLightBoard
                ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800'
                : 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-amber-300'
            }`}
          >
            {busy === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {t.saveAction}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleShare}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold transition disabled:opacity-60"
          >
            {busy === 'share' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
            {t.shareAction}
          </button>
        </div>
      </div>
    </div>
  );
};
