import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Compass,
  Eye,
  EyeOff,
  Grid,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Moon,
  Palette,
  RotateCw,
  Shuffle,
  Sparkles,
  Sun,
  Undo2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { UIStrings } from '../i18n/translations';
import type {
  BoardTheme,
  DifficultyPreset,
  GuideMode,
  PuzzlePhoto,
  PuzzlePieceState,
  SavedGameRecord,
  SolveStep,
  ZoneMode,
} from '../types/puzzle';
import {
  buildPuzzleAssets,
  type PieceSprite,
  resolveGridForImage,
  shuffleArray,
  sortPieceIdsByColor,
} from '../utils/jigsawEngine';
import { soundEngine } from '../utils/sound';
import { buildSaveKey, saveGameProgress } from '../utils/storage';
import { VictoryTimelapseModal } from './VictoryTimelapseModal';

interface PuzzleGameViewProps {
  puzzle: PuzzlePhoto;
  preset: DifficultyPreset;
  initialRotationEnabled: boolean;
  initialZoneMode: ZoneMode;
  initialGuideMode: GuideMode;
  savedRecord?: SavedGameRecord | null;
  boardTheme: BoardTheme;
  onChangeBoardTheme: (theme: BoardTheme) => void;
  t: UIStrings;
  onExit: () => void;
}

interface SnapEffect {
  x: number;
  y: number;
  w: number;
  h: number;
  startTime: number;
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const PuzzleGameView: React.FC<PuzzleGameViewProps> = ({
  puzzle,
  preset,
  initialRotationEnabled,
  initialZoneMode,
  initialGuideMode,
  savedRecord,
  boardTheme,
  onChangeBoardTheme,
  t,
  onExit,
}) => {
  const isLightBoard = boardTheme === 'light';

  // Detect landscape orientation (works on rotated mobile phones as well as tablets/desktops)
  const [isLandscape, setIsLandscape] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false
  );

  // Loading & engine state
  const [loadingPct, setLoadingPct] = useState(0);
  const [isReady, setIsReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Game settings & HUD state
  const [rotationEnabled] = useState(
    savedRecord ? savedRecord.rotationEnabled : initialRotationEnabled
  );
  const [zoneMode, setZoneMode] = useState<ZoneMode>(
    savedRecord ? savedRecord.zoneMode : initialZoneMode
  );
  const [activeZone, setActiveZone] = useState<number | 'all'>(() =>
    (savedRecord ? savedRecord.zoneMode : initialZoneMode) === 'full' ? 'all' : 0
  );
  const [guideMode, setGuideMode] = useState<GuideMode>(
    savedRecord ? savedRecord.guideMode : initialGuideMode
  );
  const [edgeOnly, setEdgeOnly] = useState(false);
  const [isColorSorted, setIsColorSorted] = useState(false);
  const [isMuted, setIsMuted] = useState(() => soundEngine.isMuted());
  const [showOriginalModal, setShowOriginalModal] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(savedRecord?.elapsedSeconds ?? 0);
  const [placedCount, setPlacedCount] = useState(savedRecord?.placedCount ?? 0);
  const [totalCount, setTotalCount] = useState(savedRecord?.totalCount ?? preset.pieceCount);
  const [isCompleted, setIsCompleted] = useState(savedRecord?.completed ?? false);
  const [trayVersion, setTrayVersion] = useState(0);

  // Mutable high-speed refs for 60fps canvas loop
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const piecesRef = useRef<PuzzlePieceState[]>([]);
  const spritesRef = useRef<Map<number, PieceSprite>>(new Map());
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const grayscaleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const placedCacheRef = useRef<HTMLCanvasElement | null>(null);
  const trayOrderRef = useRef<number[]>([]);
  const solveHistoryRef = useRef<SolveStep[]>(savedRecord?.solveHistory ? [...savedRecord.solveHistory] : []);
  const snapEffectsRef = useRef<SnapEffect[]>([]);
  const highlightedPieceIdRef = useRef<number | null>(null);

  const dimsRef = useRef({
    cols: savedRecord?.cols ?? preset.cols,
    rows: savedRecord?.rows ?? preset.rows,
    boardW: savedRecord?.boardWidth ?? 1440,
    boardH: savedRecord?.boardHeight ?? 1080,
    cellW: savedRecord?.cellWidth ?? 1440 / preset.cols,
    cellH: savedRecord?.cellHeight ?? 1080 / preset.rows,
  });

  const camRef = useRef({
    x: 0,
    y: 0,
    scale: 0.4,
  });

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const interactionRef = useRef<{
    mode: 'none' | 'pan' | 'dragPiece' | 'pinch';
    dragClusterIds: Set<number>;
    dragLeadPieceId: number | null;
    startClientX: number;
    startClientY: number;
    lastClientX: number;
    lastClientY: number;
    movedDist: number;
    pinchStartDist: number;
    pinchStartScale: number;
    pinchWorldMidX: number;
    pinchWorldMidY: number;
  }>({
    mode: 'none',
    dragClusterIds: new Set(),
    dragLeadPieceId: null,
    startClientX: 0,
    startClientY: 0,
    lastClientX: 0,
    lastClientY: 0,
    movedDist: 0,
    pinchStartDist: 0,
    pinchStartScale: 1,
    pinchWorldMidX: 0,
    pinchWorldMidY: 0,
  });

  const needsRenderRef = useRef(true);
  const saveTimeoutRef = useRef<number | null>(null);
  const elapsedRef = useRef(elapsedSeconds);
  elapsedRef.current = elapsedSeconds;

  const saveKey = useMemo(() => buildSaveKey(puzzle.id, preset.id), [puzzle.id, preset.id]);

  // Fit board smoothly into available canvas container
  const fitCameraToTarget = useCallback((zoneTarget: number | 'all', mode: ZoneMode) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const { boardW, boardH } = dimsRef.current;
    let targetX = 0;
    let targetY = 0;
    let targetW = boardW;
    let targetH = boardH;

    if (mode !== 'full' && zoneTarget !== 'all') {
      const divs = mode === 'zone4' ? 2 : 3;
      const zr = Math.floor(zoneTarget / divs);
      const zc = zoneTarget % divs;
      targetW = boardW / divs;
      targetH = boardH / divs;
      targetX = zc * targetW;
      targetY = zr * targetH;
    }

    const padding = rect.height < 450 ? 14 : 24;
    const scale = Math.min(
      (rect.width - padding * 2) / targetW,
      (rect.height - padding * 2) / targetH
    );

    camRef.current = {
      scale: Math.max(0.14, Math.min(3.2, scale)),
      x: rect.width / 2 - (targetX + targetW / 2) * scale,
      y: rect.height / 2 - (targetY + targetH / 2) * scale,
    };
    needsRenderRef.current = true;
  }, []);

  // Automatically react to mobile portrait <-> landscape rotation
  useEffect(() => {
    const updateOrientation = () => {
      const nextLandscape = window.innerWidth > window.innerHeight;
      setIsLandscape((prev) => {
        if (prev !== nextLandscape) {
          // Refit camera once layout finishes switching tray side
          window.setTimeout(() => {
            fitCameraToTarget(activeZone, zoneMode);
          }, 80);
        }
        return nextLandscape;
      });
    };

    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, [activeZone, zoneMode, fitCameraToTarget]);

  const persistProgress = useCallback(
    (completedOverride?: boolean) => {
      if (!isReady) return;
      const pieces = piecesRef.current;
      const placed = pieces.filter((p) => p.placed).length;
      const done = completedOverride ?? placed === pieces.length;
      const { cols, rows, boardW, boardH, cellW, cellH } = dimsRef.current;

      const record: SavedGameRecord = {
        saveKey,
        puzzleId: puzzle.id,
        puzzleTitle: puzzle.location || puzzle.title,
        puzzleImageUrl: puzzle.imageUrl,
        difficultyId: preset.id,
        cols,
        rows,
        rotationEnabled,
        zoneMode,
        guideMode,
        boardWidth: boardW,
        boardHeight: boardH,
        cellWidth: cellW,
        cellHeight: cellH,
        elapsedSeconds: elapsedRef.current,
        placedCount: placed,
        totalCount: pieces.length,
        completed: done,
        updatedAt: Date.now(),
        solveHistory: solveHistoryRef.current,
        trayOrder: trayOrderRef.current,
        pieces: pieces.map((p) => ({
          id: p.id,
          row: p.row,
          col: p.col,
          edges: p.edges,
          location: p.location,
          x: p.x,
          y: p.y,
          rotation: p.rotation,
          placed: p.placed,
          clusterId: p.clusterId,
          hue: p.hue,
          sat: p.sat,
          light: p.light,
        })),
      };
      saveGameProgress(record).catch(() => {});
    },
    [guideMode, isReady, preset.id, puzzle.id, puzzle.imageUrl, puzzle.location, puzzle.title, rotationEnabled, saveKey, zoneMode]
  );

  const scheduleSave = useCallback(() => {
    if (saveTimeoutRef.current !== null) window.clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = window.setTimeout(() => {
      persistProgress();
    }, 1200);
  }, [persistProgress]);

  const rebuildPlacedCache = useCallback(() => {
    const cache = placedCacheRef.current;
    if (!cache) return;
    const ctx = cache.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, cache.width, cache.height);
    for (const p of piecesRef.current) {
      if (!p.placed) continue;
      const sprite = spritesRef.current.get(p.id);
      if (!sprite) continue;
      ctx.drawImage(
        sprite.canvas,
        p.targetX + sprite.offsetX,
        p.targetY + sprite.offsetY,
        sprite.logicalW,
        sprite.logicalH
      );
    }
    needsRenderRef.current = true;
  }, []);

  // Initialize / slice puzzle assets
  useEffect(() => {
    let cancelled = false;
    setIsReady(false);
    setLoadError(null);
    setLoadingPct(0);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      if (cancelled) return;
      try {
        const resolved = savedRecord
          ? {
              cols: savedRecord.cols,
              rows: savedRecord.rows,
              boardW: savedRecord.boardWidth,
              boardH: savedRecord.boardHeight,
              cellW: savedRecord.cellWidth,
              cellH: savedRecord.cellHeight,
            }
          : resolveGridForImage(preset.cols, preset.rows, img.naturalWidth, img.naturalHeight);

        dimsRef.current = resolved;

        const { pieces, sprites, sourceCanvas } = await buildPuzzleAssets({
          img,
          cols: resolved.cols,
          rows: resolved.rows,
          boardW: resolved.boardW,
          boardH: resolved.boardH,
          rotationEnabled: savedRecord ? savedRecord.rotationEnabled : initialRotationEnabled,
          existingPieces: savedRecord?.pieces,
          onProgress: (pct) => {
            if (!cancelled) setLoadingPct(pct);
          },
        });

        if (cancelled) return;

        piecesRef.current = pieces;
        spritesRef.current = sprites;
        sourceCanvasRef.current = sourceCanvas;

        const gsCanvas = document.createElement('canvas');
        gsCanvas.width = sourceCanvas.width;
        gsCanvas.height = sourceCanvas.height;
        const gsCtx = gsCanvas.getContext('2d');
        if (gsCtx) {
          gsCtx.filter = 'grayscale(100%) contrast(1.08)';
          gsCtx.drawImage(sourceCanvas, 0, 0);
        }
        grayscaleCanvasRef.current = gsCanvas;

        const pCache = document.createElement('canvas');
        pCache.width = resolved.boardW;
        pCache.height = resolved.boardH;
        placedCacheRef.current = pCache;

        if (savedRecord?.trayOrder?.length) {
          trayOrderRef.current = savedRecord.trayOrder;
        } else {
          trayOrderRef.current = shuffleArray(pieces.map((p) => p.id));
        }

        const initialPlaced = pieces.filter((p) => p.placed).length;
        setPlacedCount(initialPlaced);
        setTotalCount(pieces.length);
        setIsReady(true);

        requestAnimationFrame(() => {
          rebuildPlacedCache();
          const initialZoneTarget =
            (savedRecord ? savedRecord.zoneMode : initialZoneMode) === 'full' ? 'all' : 0;
          fitCameraToTarget(initialZoneTarget, savedRecord ? savedRecord.zoneMode : initialZoneMode);
          setTrayVersion((v) => v + 1);
        });
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Error');
        }
      }
    };
    img.onerror = () => {
      if (!cancelled) setLoadError('Image failed to load.');
    };
    img.src = puzzle.imageUrl;

    return () => {
      cancelled = true;
      if (saveTimeoutRef.current !== null) window.clearTimeout(saveTimeoutRef.current);
      soundEngine.stopMusic();
    };
  }, [puzzle.imageUrl, preset.cols, preset.rows, savedRecord, initialRotationEnabled, initialZoneMode, rebuildPlacedCache, fitCameraToTarget]);

  useEffect(() => {
    if (!isReady || isCompleted) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isReady, isCompleted]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') persistProgress();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      persistProgress();
    };
  }, [persistProgress]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      needsRenderRef.current = true;
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Main 60 FPS Canvas Render Loop
  useEffect(() => {
    if (!isReady) return;
    needsRenderRef.current = true;
    let rafId = 0;

    const draw = () => {
      rafId = requestAnimationFrame(draw);
      const hasActiveEffects = snapEffectsRef.current.length > 0;
      if (!needsRenderRef.current && !hasActiveEffects) return;

      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;

      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      needsRenderRef.current = false;

      ctx.save();
      ctx.scale(dpr, dpr);

      // Puzzle table mat background
      ctx.fillStyle = isLightBoard ? '#e2e8f0' : '#0d121c';
      ctx.fillRect(0, 0, rect.width, rect.height);

      const cam = camRef.current;
      const { boardW, boardH } = dimsRef.current;

      ctx.save();
      ctx.translate(cam.x, cam.y);
      ctx.scale(cam.scale, cam.scale);

      ctx.fillStyle = isLightBoard ? '#f8fafc' : '#182132';
      ctx.fillRect(0, 0, boardW, boardH);

      const { cols, rows, cellW, cellH } = dimsRef.current;
      if (cols <= 25) {
        ctx.strokeStyle = isLightBoard
          ? 'rgba(15, 23, 42, 0.08)'
          : 'rgba(148, 163, 184, 0.08)';
        ctx.lineWidth = Math.max(1, 1 / cam.scale);
        ctx.beginPath();
        for (let c = 1; c < cols; c++) {
          ctx.moveTo(c * cellW, 0);
          ctx.lineTo(c * cellW, boardH);
        }
        for (let r = 1; r < rows; r++) {
          ctx.moveTo(0, r * cellH);
          ctx.lineTo(boardW, r * cellH);
        }
        ctx.stroke();
      }

      if (guideMode === 'color' && sourceCanvasRef.current) {
        ctx.save();
        ctx.globalAlpha = isLightBoard ? 0.28 : 0.24;
        ctx.drawImage(sourceCanvasRef.current, 0, 0, boardW, boardH);
        ctx.restore();
      } else if (guideMode === 'reveal' && grayscaleCanvasRef.current) {
        ctx.save();
        ctx.globalAlpha = isLightBoard ? 0.26 : 0.24;
        ctx.drawImage(grayscaleCanvasRef.current, 0, 0, boardW, boardH);
        ctx.restore();
      }

      if (zoneMode !== 'full') {
        const divs = zoneMode === 'zone4' ? 2 : 3;
        const zw = boardW / divs;
        const zh = boardH / divs;

        ctx.strokeStyle = isLightBoard
          ? 'rgba(217, 119, 6, 0.42)'
          : 'rgba(251, 191, 36, 0.22)';
        ctx.lineWidth = Math.max(1.5, 2 / cam.scale);
        ctx.setLineDash([10 / cam.scale, 8 / cam.scale]);
        ctx.beginPath();
        for (let i = 1; i < divs; i++) {
          ctx.moveTo(i * zw, 0);
          ctx.lineTo(i * zw, boardH);
          ctx.moveTo(0, i * zh);
          ctx.lineTo(boardW, i * zh);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        if (activeZone !== 'all') {
          const zr = Math.floor(activeZone / divs);
          const zc = activeZone % divs;
          ctx.strokeStyle = isLightBoard
            ? 'rgba(217, 119, 6, 0.92)'
            : 'rgba(251, 191, 36, 0.85)';
          ctx.lineWidth = Math.max(2.5, 3 / cam.scale);
          ctx.strokeRect(zc * zw, zr * zh, zw, zh);
        }
      }

      ctx.strokeStyle = isLightBoard
        ? 'rgba(15, 23, 42, 0.26)'
        : 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = Math.max(1.5, 2 / cam.scale);
      ctx.strokeRect(0, 0, boardW, boardH);

      if (placedCacheRef.current) {
        ctx.drawImage(placedCacheRef.current, 0, 0, boardW, boardH);
      }

      const now = performance.now();
      const remainingEffects: SnapEffect[] = [];
      for (const ef of snapEffectsRef.current) {
        const age = now - ef.startTime;
        if (age < 380) {
          remainingEffects.push(ef);
          const alpha = 1 - age / 380;
          ctx.save();
          ctx.strokeStyle = `rgba(251, 191, 36, ${alpha * 0.9})`;
          ctx.lineWidth = Math.max(2, 3.5 / cam.scale);
          ctx.strokeRect(ef.x - ef.w / 2, ef.y - ef.h / 2, ef.w, ef.h);
          ctx.restore();
        }
      }
      snapEffectsRef.current = remainingEffects;

      const dragCluster = interactionRef.current.dragClusterIds;
      const looseNonDragged: PuzzlePieceState[] = [];
      const looseDragged: PuzzlePieceState[] = [];

      for (const p of piecesRef.current) {
        if (p.location !== 'board' || p.placed) continue;
        if (dragCluster.has(p.clusterId)) {
          looseDragged.push(p);
        } else {
          looseNonDragged.push(p);
        }
      }

      const drawLoosePiece = (p: PuzzlePieceState, isDragging: boolean) => {
        const sprite = spritesRef.current.get(p.id);
        if (!sprite) return;
        ctx.save();
        ctx.translate(p.x, p.y);
        if (p.rotation !== 0) {
          ctx.rotate((p.rotation * Math.PI) / 2);
        }
        if (isDragging) {
          ctx.shadowColor = isLightBoard ? 'rgba(15, 23, 42, 0.32)' : 'rgba(0, 0, 0, 0.55)';
          ctx.shadowBlur = 14 / cam.scale;
          ctx.shadowOffsetY = 6 / cam.scale;
        }
        ctx.drawImage(sprite.canvas, sprite.offsetX, sprite.offsetY, sprite.logicalW, sprite.logicalH);

        if (highlightedPieceIdRef.current === p.id) {
          ctx.strokeStyle = isLightBoard ? '#d97706' : '#fbbf24';
          ctx.lineWidth = Math.max(2, 2.5 / cam.scale);
          ctx.stroke(sprite.path);
        }
        ctx.restore();
      };

      for (const p of looseNonDragged) drawLoosePiece(p, false);
      for (const p of looseDragged) drawLoosePiece(p, true);

      ctx.restore();
      ctx.restore();
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [isReady, guideMode, zoneMode, activeZone, isLightBoard]);

  const evaluatePlacement = useCallback(
    (movedClusterIds: Set<number>) => {
      const pieces = piecesRef.current;
      const { cols, rows, cellW, cellH } = dimsRef.current;
      const snapDist = Math.min(cellW, cellH) * 0.36;

      const clusterPieces = pieces.filter(
        (p) => p.location === 'board' && !p.placed && movedClusterIds.has(p.clusterId)
      );
      if (clusterPieces.length === 0) return;

      let masterAnchor: PuzzlePieceState | null = null;
      for (const p of clusterPieces) {
        if (p.rotation === 0 && Math.hypot(p.x - p.targetX, p.y - p.targetY) <= snapDist) {
          masterAnchor = p;
          break;
        }
      }

      if (masterAnchor) {
        const now = performance.now();
        for (const p of clusterPieces) {
          p.x = p.targetX;
          p.y = p.targetY;
          p.placed = true;
          p.rotation = 0;
          solveHistoryRef.current.push({
            pieceId: p.id,
            order: solveHistoryRef.current.length,
          });
          snapEffectsRef.current.push({
            x: p.targetX,
            y: p.targetY,
            w: cellW,
            h: cellH,
            startTime: now,
          });
        }

        if (
          highlightedPieceIdRef.current !== null &&
          clusterPieces.some((p) => p.id === highlightedPieceIdRef.current)
        ) {
          highlightedPieceIdRef.current = null;
        }

        soundEngine.playSnap();
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate(12);
        }

        rebuildPlacedCache();
        const totalPlaced = pieces.filter((p) => p.placed).length;
        setPlacedCount(totalPlaced);

        if (totalPlaced === pieces.length) {
          setIsCompleted(true);
          persistProgress(true);
        } else {
          scheduleSave();
        }
        return;
      }

      const pieceByGrid = new Map<string, PuzzlePieceState>();
      for (const p of pieces) pieceByGrid.set(`${p.row}_${p.col}`, p);

      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];

      for (const p of clusterPieces) {
        for (const [dr, dc] of dirs) {
          const nr = p.row + dr;
          const nc = p.col + dc;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
          const neighbor = pieceByGrid.get(`${nr}_${nc}`);
          if (!neighbor || neighbor.location !== 'board') continue;
          if (movedClusterIds.has(neighbor.clusterId)) continue;
          if (neighbor.rotation !== p.rotation) continue;

          const baseDx = (p.col - neighbor.col) * cellW;
          const baseDy = (p.row - neighbor.row) * cellH;
          const angle = (p.rotation * Math.PI) / 2;
          const cos = Math.round(Math.cos(angle));
          const sin = Math.round(Math.sin(angle));
          const expDx = baseDx * cos - baseDy * sin;
          const expDy = baseDx * sin + baseDy * cos;

          const targetPx = neighbor.x + expDx;
          const targetPy = neighbor.y + expDy;

          if (Math.hypot(p.x - targetPx, p.y - targetPy) <= snapDist) {
            const shiftX = targetPx - p.x;
            const shiftY = targetPy - p.y;

            if (neighbor.placed) {
              const now = performance.now();
              for (const cp of clusterPieces) {
                cp.x = cp.targetX;
                cp.y = cp.targetY;
                cp.placed = true;
                cp.rotation = 0;
                solveHistoryRef.current.push({
                  pieceId: cp.id,
                  order: solveHistoryRef.current.length,
                });
                snapEffectsRef.current.push({
                  x: cp.targetX,
                  y: cp.targetY,
                  w: cellW,
                  h: cellH,
                  startTime: now,
                });
              }
              soundEngine.playSnap();
              if (typeof navigator !== 'undefined' && navigator.vibrate) {
                navigator.vibrate(12);
              }
              rebuildPlacedCache();
              const totalPlaced = pieces.filter((item) => item.placed).length;
              setPlacedCount(totalPlaced);
              if (totalPlaced === pieces.length) {
                setIsCompleted(true);
                persistProgress(true);
              } else {
                scheduleSave();
              }
            } else {
              for (const cp of clusterPieces) {
                cp.x += shiftX;
                cp.y += shiftY;
                cp.clusterId = neighbor.clusterId;
              }
              soundEngine.playMerge();
              needsRenderRef.current = true;
              scheduleSave();
            }
            return;
          }
        }
      }

      scheduleSave();
    },
    [persistProgress, rebuildPlacedCache, scheduleSave]
  );

  const findLoosePieceAt = useCallback((wx: number, wy: number): PuzzlePieceState | null => {
    const cam = camRef.current;
    const { cellW, cellH } = dimsRef.current;
    const hitTol = Math.max(cellW, cellH) * 0.58 + 14 / cam.scale;
    const pieces = piecesRef.current;

    for (let i = pieces.length - 1; i >= 0; i--) {
      const p = pieces[i];
      if (p.location !== 'board' || p.placed) continue;
      if (Math.hypot(wx - p.x, wy - p.y) <= hitTol) return p;
    }
    return null;
  }, []);

  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const container = containerRef.current;
    if (!container) return { x: 0, y: 0 };
    const rect = container.getBoundingClientRect();
    const cam = camRef.current;
    return {
      x: (clientX - rect.left - cam.x) / cam.scale,
      y: (clientY - rect.top - cam.y) / cam.scale,
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isReady || isCompleted) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const worldMid = screenToWorld(midX, midY);

      interactionRef.current = {
        ...interactionRef.current,
        mode: 'pinch',
        dragClusterIds: new Set(),
        dragLeadPieceId: null,
        pinchStartDist: Math.max(10, dist),
        pinchStartScale: camRef.current.scale,
        pinchWorldMidX: worldMid.x,
        pinchWorldMidY: worldMid.y,
        lastClientX: midX,
        lastClientY: midY,
      };
      return;
    }

    if (pointersRef.current.size === 1) {
      const worldPt = screenToWorld(e.clientX, e.clientY);
      const hit = findLoosePieceAt(worldPt.x, worldPt.y);

      if (hit) {
        highlightedPieceIdRef.current = hit.id;
        interactionRef.current = {
          ...interactionRef.current,
          mode: 'dragPiece',
          dragClusterIds: new Set([hit.clusterId]),
          dragLeadPieceId: hit.id,
          startClientX: e.clientX,
          startClientY: e.clientY,
          lastClientX: e.clientX,
          lastClientY: e.clientY,
          movedDist: 0,
        };
      } else {
        highlightedPieceIdRef.current = null;
        interactionRef.current = {
          ...interactionRef.current,
          mode: 'pan',
          dragClusterIds: new Set(),
          dragLeadPieceId: null,
          startClientX: e.clientX,
          startClientY: e.clientY,
          lastClientX: e.clientX,
          lastClientY: e.clientY,
          movedDist: 0,
        };
      }
      needsRenderRef.current = true;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const state = interactionRef.current;

    if (state.mode === 'pinch' && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;

      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();

      const nextScale = Math.max(
        0.12,
        Math.min(3.8, state.pinchStartScale * (dist / state.pinchStartDist))
      );

      camRef.current.scale = nextScale;
      camRef.current.x = midX - rect.left - state.pinchWorldMidX * nextScale;
      camRef.current.y = midY - rect.top - state.pinchWorldMidY * nextScale;
      needsRenderRef.current = true;
      return;
    }

    const dx = e.clientX - state.lastClientX;
    const dy = e.clientY - state.lastClientY;
    state.lastClientX = e.clientX;
    state.lastClientY = e.clientY;
    state.movedDist += Math.hypot(dx, dy);

    if (state.mode === 'pan') {
      camRef.current.x += dx;
      camRef.current.y += dy;
      needsRenderRef.current = true;
    } else if (state.mode === 'dragPiece') {
      const worldDx = dx / camRef.current.scale;
      const worldDy = dy / camRef.current.scale;
      for (const p of piecesRef.current) {
        if (p.location === 'board' && !p.placed && state.dragClusterIds.has(p.clusterId)) {
          p.x += worldDx;
          p.y += worldDy;
        }
      }
      needsRenderRef.current = true;
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    const state = interactionRef.current;

    if (state.mode === 'dragPiece') {
      if (state.movedDist < 7 && state.dragLeadPieceId !== null && rotationEnabled) {
        const lead = piecesRef.current.find((p) => p.id === state.dragLeadPieceId);
        if (lead) {
          const cx = lead.x;
          const cy = lead.y;
          for (const p of piecesRef.current) {
            if (p.location === 'board' && !p.placed && state.dragClusterIds.has(p.clusterId)) {
              const rx = p.x - cx;
              const ry = p.y - cy;
              p.x = cx - ry;
              p.y = cy + rx;
              p.rotation = ((p.rotation + 1) % 4) as 0 | 1 | 2 | 3;
            }
          }
          soundEngine.playRotate();
          needsRenderRef.current = true;
        }
      }
      evaluatePlacement(state.dragClusterIds);
    }

    if (pointersRef.current.size === 0) {
      interactionRef.current.mode = 'none';
      interactionRef.current.dragClusterIds = new Set();
      interactionRef.current.dragLeadPieceId = null;
      needsRenderRef.current = true;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const prevScale = camRef.current.scale;
    const nextScale = Math.max(0.12, Math.min(3.8, prevScale * factor));

    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const worldX = (mouseX - camRef.current.x) / prevScale;
    const worldY = (mouseY - camRef.current.y) / prevScale;

    camRef.current.scale = nextScale;
    camRef.current.x = mouseX - worldX * nextScale;
    camRef.current.y = mouseY - worldY * nextScale;
    needsRenderRef.current = true;
  };

  const adjustZoom = (factor: number) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const prevScale = camRef.current.scale;
    const nextScale = Math.max(0.12, Math.min(3.8, prevScale * factor));
    const wx = (cx - camRef.current.x) / prevScale;
    const wy = (cy - camRef.current.y) / prevScale;
    camRef.current.scale = nextScale;
    camRef.current.x = cx - wx * nextScale;
    camRef.current.y = cy - wy * nextScale;
    needsRenderRef.current = true;
  };

  const handleSelectTrayPiece = (pieceId: number) => {
    const piece = piecesRef.current.find((p) => p.id === pieceId);
    const container = containerRef.current;
    if (!piece || !container) return;

    const rect = container.getBoundingClientRect();
    const centerWorld = screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const jitter = Math.min(dimsRef.current.cellW, dimsRef.current.cellH) * 0.4;

    piece.location = 'board';
    piece.x = centerWorld.x + (Math.random() - 0.5) * jitter;
    piece.y = centerWorld.y + (Math.random() - 0.5) * jitter;
    highlightedPieceIdRef.current = piece.id;

    needsRenderRef.current = true;
    setTrayVersion((v) => v + 1);
    evaluatePlacement(new Set([piece.clusterId]));
  };

  const handleReturnLooseToTray = () => {
    let changed = false;
    for (const p of piecesRef.current) {
      if (p.location === 'board' && !p.placed) {
        p.location = 'tray';
        p.clusterId = p.id;
        changed = true;
      }
    }
    if (changed) {
      highlightedPieceIdRef.current = null;
      needsRenderRef.current = true;
      setTrayVersion((v) => v + 1);
      scheduleSave();
    }
  };

  const handleToggleColorSort = () => {
    if (!isColorSorted) {
      trayOrderRef.current = sortPieceIdsByColor(piecesRef.current, trayOrderRef.current);
      setIsColorSorted(true);
    } else {
      trayOrderRef.current = shuffleArray(trayOrderRef.current);
      setIsColorSorted(false);
    }
    setTrayVersion((v) => v + 1);
  };

  const handleCycleGuide = () => {
    setGuideMode((prev) => (prev === 'color' ? 'reveal' : prev === 'reveal' ? 'off' : 'color'));
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundEngine.setMuted(next);
  };

  const handleSwitchZone = (zoneIdx: number | 'all') => {
    setActiveZone(zoneIdx);
    fitCameraToTarget(zoneIdx, zoneMode);
  };

  const handleCycleZoneMode = () => {
    const next: ZoneMode = zoneMode === 'full' ? 'zone4' : zoneMode === 'zone4' ? 'zone9' : 'full';
    setZoneMode(next);
    const nextActive = next === 'full' ? 'all' : 0;
    setActiveZone(nextActive);
    fitCameraToTarget(nextActive, next);
    scheduleSave();
  };

  const handleRotateHighlighted = () => {
    if (!rotationEnabled || highlightedPieceIdRef.current === null) return;
    const lead = piecesRef.current.find((p) => p.id === highlightedPieceIdRef.current);
    if (!lead || lead.location !== 'board' || lead.placed) return;
    const cx = lead.x;
    const cy = lead.y;
    for (const p of piecesRef.current) {
      if (p.location === 'board' && !p.placed && p.clusterId === lead.clusterId) {
        const rx = p.x - cx;
        const ry = p.y - cy;
        p.x = cx - ry;
        p.y = cy + rx;
        p.rotation = ((p.rotation + 1) % 4) as 0 | 1 | 2 | 3;
      }
    }
    soundEngine.playRotate();
    needsRenderRef.current = true;
    evaluatePlacement(new Set([lead.clusterId]));
  };

  const handleReplayNew = () => {
    setIsCompleted(false);
    setElapsedSeconds(0);
    solveHistoryRef.current = [];
    highlightedPieceIdRef.current = null;
    for (const p of piecesRef.current) {
      p.location = 'tray';
      p.placed = false;
      p.clusterId = p.id;
      p.x = p.targetX;
      p.y = p.targetY;
      p.rotation = rotationEnabled ? ((Math.floor(Math.random() * 4) as 0 | 1 | 2 | 3)) : 0;
    }
    trayOrderRef.current = shuffleArray(piecesRef.current.map((p) => p.id));
    setIsColorSorted(false);
    setPlacedCount(0);
    rebuildPlacedCache();
    setTrayVersion((v) => v + 1);
    fitCameraToTarget(activeZone, zoneMode);
    persistProgress(false);
  };

  const { visibleTrayPieces, looseBoardCount, zoneStats } = useMemo(() => {
    const pieces = piecesRef.current;
    const byId = new Map<number, PuzzlePieceState>();
    let looseCount = 0;

    const divCount = zoneMode === 'zone4' ? 4 : zoneMode === 'zone9' ? 9 : 0;
    const stats = Array.from({ length: divCount }, () => ({ total: 0, placed: 0 }));

    for (const p of pieces) {
      byId.set(p.id, p);
      if (p.location === 'board' && !p.placed) looseCount++;
      if (zoneMode === 'zone4') {
        stats[p.zone4Index].total++;
        if (p.placed) stats[p.zone4Index].placed++;
      } else if (zoneMode === 'zone9') {
        stats[p.zone9Index].total++;
        if (p.placed) stats[p.zone9Index].placed++;
      }
    }

    const list: PuzzlePieceState[] = [];
    for (const id of trayOrderRef.current) {
      const p = byId.get(id);
      if (!p || p.location !== 'tray') continue;
      if (edgeOnly && !p.isEdge) continue;
      if (zoneMode === 'zone4' && activeZone !== 'all' && p.zone4Index !== activeZone) continue;
      if (zoneMode === 'zone9' && activeZone !== 'all' && p.zone9Index !== activeZone) continue;
      list.push(p);
    }

    return {
      visibleTrayPieces: list,
      looseBoardCount: looseCount,
      zoneStats: stats,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trayVersion, edgeOnly, zoneMode, activeZone, placedCount, isReady]);

  const pieceTargetsMap = useMemo(() => {
    const map = new Map<number, { x: number; y: number }>();
    for (const p of piecesRef.current) {
      map.set(p.id, { x: p.targetX, y: p.targetY });
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady]);

  const guideLabel =
    guideMode === 'color' ? t.guideColor : guideMode === 'reveal' ? t.guideReveal : t.guideOff;

  const hudBtnClass = isLightBoard
    ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
    : 'bg-slate-800 hover:bg-slate-700 text-slate-200';

  const floatingBtnClass = isLightBoard
    ? 'min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/90 backdrop-blur-md border border-slate-200 text-slate-700 hover:bg-slate-50 shadow-md transition'
    : 'min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-slate-900/85 backdrop-blur-md border border-slate-700/70 text-slate-200 hover:bg-slate-800 shadow-lg transition';

  return (
    <div
      className={`fixed inset-0 flex flex-col select-none overflow-hidden transition-colors ${
        isLightBoard ? 'bg-[#e2e8f0] text-slate-900' : 'bg-[#0d121c] text-slate-100'
      }`}
    >
      {/* Compact Top HUD (no photo title/location clutter) */}
      <header
        className={`${isLandscape ? 'h-11' : 'h-12 sm:h-14'} px-2 sm:px-4 border-b flex items-center justify-between gap-2 shrink-0 z-20 transition-colors ${
          isLightBoard
            ? 'bg-white/95 border-slate-200 text-slate-900'
            : 'bg-[#131926]/95 border-slate-800 text-slate-100'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              persistProgress();
              onExit();
            }}
            className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition shrink-0 ${
              isLightBoard
                ? 'text-slate-700 hover:bg-slate-100'
                : 'text-slate-200 hover:bg-slate-800'
            }`}
            aria-label={t.back}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div
            className={`flex items-center gap-2 text-xs sm:text-sm tabular-nums whitespace-nowrap ${
              isLightBoard ? 'text-slate-600' : 'text-slate-300'
            }`}
          >
            <span className={isLightBoard ? 'text-amber-600 font-bold' : 'text-amber-400 font-semibold'}>
              {placedCount.toLocaleString()} / {totalCount.toLocaleString()}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-medium">{formatClock(elapsedSeconds)}</span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onChangeBoardTheme(isLightBoard ? 'dark' : 'light')}
            className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg transition ${hudBtnClass}`}
            aria-label={t.boardThemeLabel}
            title={isLightBoard ? t.boardDark : t.boardLight}
          >
            {isLightBoard ? (
              <Moon className="w-4 h-4 text-slate-700" />
            ) : (
              <Sun className="w-4 h-4 text-amber-400" />
            )}
          </button>

          <button
            type="button"
            onClick={handleCycleGuide}
            className={`inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-lg text-xs font-medium transition whitespace-nowrap ${hudBtnClass}`}
            title={guideLabel}
          >
            {guideMode === 'off' ? (
              <EyeOff className="w-4 h-4 text-slate-400" />
            ) : guideMode === 'reveal' ? (
              <Sparkles className="w-4 h-4 text-amber-500" />
            ) : (
              <Eye className="w-4 h-4 text-teal-500" />
            )}
            <span className="hidden md:inline">{guideLabel}</span>
          </button>

          <button
            type="button"
            onClick={handleCycleZoneMode}
            className={`inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-lg text-xs font-medium transition whitespace-nowrap ${hudBtnClass}`}
            title={t.zoneModeLabel}
          >
            <Grid className="w-4 h-4 text-amber-500" />
            <span className="hidden md:inline">
              {zoneMode === 'full' ? t.zoneFull : zoneMode === 'zone4' ? t.zone4 : t.zone9}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowOriginalModal(true)}
            className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg transition ${hudBtnClass}`}
            aria-label="Preview"
          >
            <ImageIcon className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg transition ${hudBtnClass}`}
            aria-label="Sound"
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Optional Zone Focus Switcher Strip */}
      {zoneMode !== 'full' && (
        <div
          className={`h-9 px-2 sm:px-4 border-b flex items-center gap-1.5 overflow-x-auto tray-scroll shrink-0 z-10 ${
            isLightBoard
              ? 'bg-white/90 border-slate-200'
              : 'bg-[#131926]/85 border-slate-800/80'
          }`}
        >
          <span
            className={`text-[11px] font-medium whitespace-nowrap shrink-0 mr-1 ${
              isLightBoard ? 'text-slate-500' : 'text-slate-400'
            }`}
          >
            {t.zoneFocus}
          </span>
          <button
            type="button"
            onClick={() => handleSwitchZone('all')}
            className={`px-2.5 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition ${
              activeZone === 'all'
                ? 'bg-amber-500 text-slate-950'
                : isLightBoard
                  ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {t.zoneAllView}
          </button>
          {zoneStats.map((zs, idx) => {
            const done = zs.total > 0 && zs.placed === zs.total;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleSwitchZone(idx)}
                className={`px-2.5 py-0.5 rounded-md text-xs font-medium tabular-nums whitespace-nowrap shrink-0 transition ${
                  activeZone === idx
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : done
                      ? isLightBoard
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-emerald-950/80 text-emerald-300 border border-emerald-800/60'
                      : isLightBoard
                        ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {idx + 1} {done ? t.zoneDone : `${zs.placed}/${zs.total}`}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Workspace: Portrait -> Board Top + Tray Bottom | Landscape -> Board Left + Tray Right */}
      <div className={`flex-1 min-h-0 flex ${isLandscape ? 'flex-row' : 'flex-col'} relative`}>
        {/* Interactive Canvas Area */}
        <div ref={containerRef} className="flex-1 min-h-0 min-w-0 relative overflow-hidden">
          {!isReady && !loadError && (
            <div
              className={`absolute inset-0 z-20 flex flex-col items-center justify-center p-6 ${
                isLightBoard ? 'bg-[#e2e8f0]/95' : 'bg-[#0d121c]/95'
              }`}
            >
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-3 animate-pulse ${
                  isLightBoard ? 'bg-white shadow-sm' : 'bg-slate-800'
                }`}
              >
                <Compass className="w-6 h-6 text-amber-500" />
              </div>
              <p
                className={`text-sm font-semibold tabular-nums ${
                  isLightBoard ? 'text-slate-900' : 'text-white'
                }`}
              >
                {totalCount.toLocaleString()} {t.piecesUnit} · {t.slicingPieces}
              </p>
              <div
                className={`mt-3 w-48 h-1.5 rounded-full overflow-hidden ${
                  isLightBoard ? 'bg-slate-300' : 'bg-slate-800'
                }`}
              >
                <div
                  className="h-full bg-amber-500 transition-all duration-150"
                  style={{ width: `${loadingPct}%` }}
                />
              </div>
              <span
                className={`mt-1.5 text-xs tabular-nums ${
                  isLightBoard ? 'text-slate-600' : 'text-slate-400'
                }`}
              >
                {loadingPct}%
              </span>
            </div>
          )}

          {loadError && (
            <div
              className={`absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center ${
                isLightBoard ? 'bg-[#e2e8f0]' : 'bg-[#0d121c]'
              }`}
            >
              <p className="text-sm font-semibold text-rose-500">{loadError}</p>
              <button
                type="button"
                onClick={onExit}
                className={`mt-4 min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold ${
                  isLightBoard ? 'bg-white text-slate-900 border border-slate-200' : 'bg-slate-800 text-white'
                }`}
              >
                {t.back}
              </button>
            </div>
          )}

          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUpOrCancel}
            onPointerCancel={handlePointerUpOrCancel}
            onWheel={handleWheel}
            className="w-full h-full block touch-none cursor-grab active:cursor-grabbing"
          />

          {/* Floating Board Controls */}
          <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5 z-10">
            <button
              type="button"
              onClick={() => adjustZoom(1.25)}
              className={floatingBtnClass}
              aria-label="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(0.8)}
              className={floatingBtnClass}
              aria-label="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => fitCameraToTarget(activeZone, zoneMode)}
              className={floatingBtnClass}
              aria-label="Fit Board"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            {rotationEnabled && (
              <button
                type="button"
                onClick={handleRotateHighlighted}
                className={`${floatingBtnClass} ${isLightBoard ? '!text-amber-600' : '!text-amber-400'}`}
                aria-label="Rotate Piece"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            )}
            {looseBoardCount > 0 && (
              <button
                type="button"
                onClick={handleReturnLooseToTray}
                className={floatingBtnClass}
                aria-label="Return Loose Pieces"
              >
                <Undo2 className="w-4 h-4" />
              </button>
            )}
          </div>

          {isReady && placedCount === 0 && looseBoardCount === 0 && (
            <div
              className={`pointer-events-none absolute bottom-2.5 left-2.5 right-14 sm:right-auto backdrop-blur-md border px-3 py-1.5 rounded-xl text-[11px] ${
                isLightBoard
                  ? 'bg-white/90 border-slate-200 text-slate-700 shadow-sm'
                  : 'bg-slate-900/80 border-slate-700/60 text-slate-300'
              }`}
            >
              {t.trayHint}
            </div>
          )}
        </div>

        {/* Adaptive Piece Tray: Bottom strip in Portrait | Right vertical drawer in Landscape */}
        <aside
          className={
            isLandscape
              ? `w-[172px] sm:w-[216px] lg:w-76 xl:w-80 h-full border-l flex flex-col shrink-0 transition-colors ${
                  isLightBoard ? 'bg-white border-slate-200' : 'bg-[#131926] border-slate-800'
                }`
              : `h-[140px] w-full border-t flex flex-col shrink-0 pb-safe transition-colors ${
                  isLightBoard ? 'bg-white border-slate-200' : 'bg-[#131926] border-slate-800'
                }`
          }
        >
          {/* Tray Filter & Sort Bar */}
          <div
            className={`px-2.5 py-2 border-b flex items-center justify-between gap-1.5 shrink-0 ${
              isLightBoard ? 'border-slate-200' : 'border-slate-800'
            }`}
          >
            <div
              className={`flex items-center gap-0.5 p-0.5 rounded-lg ${
                isLightBoard ? 'bg-slate-100' : 'bg-slate-800/80'
              }`}
            >
              <button
                type="button"
                onClick={() => setEdgeOnly(false)}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition whitespace-nowrap ${
                  !edgeOnly
                    ? isLightBoard
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'bg-slate-700 text-white'
                    : isLightBoard
                      ? 'text-slate-500 hover:text-slate-800'
                      : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.allTray}
              </button>
              <button
                type="button"
                onClick={() => setEdgeOnly(true)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition whitespace-nowrap ${
                  edgeOnly
                    ? 'bg-amber-500 text-slate-950'
                    : isLightBoard
                      ? 'text-slate-500 hover:text-slate-800'
                      : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Layers className="w-3 h-3" />
                <span>{t.edgeTray}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleToggleColorSort}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap shrink-0 ${
                isColorSorted
                  ? isLightBoard
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : isLightBoard
                    ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
              title={t.colorSort}
            >
              {isColorSorted ? <Shuffle className="w-3.5 h-3.5" /> : <Palette className="w-3.5 h-3.5" />}
              <span className={isLandscape ? 'hidden sm:inline' : 'inline'}>
                {isColorSorted ? t.shuffleTray : t.colorSort}
              </span>
            </button>
          </div>

          {/* Scrollable Tray Pieces */}
          <div
            className={
              isLandscape
                ? 'flex-1 min-h-0 overflow-y-auto overflow-x-hidden tray-scroll p-2 grid grid-cols-2 lg:grid-cols-3 auto-rows-min gap-1.5'
                : 'flex-1 min-h-0 overflow-x-auto overflow-y-hidden tray-scroll px-2.5 py-2 flex items-center gap-2'
            }
          >
            {visibleTrayPieces.length === 0 ? (
              <div
                className={`w-full col-span-2 lg:col-span-3 py-4 text-center text-xs ${
                  isLightBoard ? 'text-slate-500' : 'text-slate-400'
                }`}
              >
                {edgeOnly
                  ? t.trayEmptyEdge
                  : zoneMode !== 'full' && activeZone !== 'all'
                    ? t.trayEmptyZone
                    : t.trayEmptyAll}
              </div>
            ) : (
              visibleTrayPieces.slice(0, 120).map((piece) => {
                const sprite = spritesRef.current.get(piece.id);
                if (!sprite) return null;
                return (
                  <TrayPieceThumb
                    key={piece.id}
                    sprite={sprite}
                    rotation={piece.rotation}
                    compact={isLandscape}
                    isLightBoard={isLightBoard}
                    onSelect={() => handleSelectTrayPiece(piece.id)}
                  />
                );
              })
            )}
          </div>
        </aside>
      </div>

      {/* Original Photo Quick Preview (no title/location text) */}
      {showOriginalModal && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowOriginalModal(false)}
        >
          <div
            className={`max-w-xl w-full border rounded-3xl overflow-hidden shadow-2xl ${
              isLightBoard
                ? 'bg-white border-slate-200'
                : 'bg-[#131926] border-slate-800'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={puzzle.imageUrl}
              alt=""
              referrerPolicy="no-referrer"
              className={`w-full max-h-[72vh] object-contain ${
                isLightBoard ? 'bg-slate-100' : 'bg-slate-950'
              }`}
            />
            <div className="p-3.5 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setShowOriginalModal(false)}
                className={`min-h-[40px] px-5 rounded-xl text-xs font-semibold ${
                  isLightBoard
                    ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                    : 'bg-slate-800 hover:bg-slate-700 text-white'
                }`}
              >
                {t.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory Modal with Beethoven's Für Elise & Embossed Jigsaw PNG Save */}
      {isCompleted && sourceCanvasRef.current && (
        <VictoryTimelapseModal
          puzzleTitle={puzzle.title || puzzle.id}
          pieceCount={totalCount}
          elapsedSeconds={elapsedSeconds}
          boardW={dimsRef.current.boardW}
          boardH={dimsRef.current.boardH}
          sourceCanvas={sourceCanvasRef.current}
          sprites={spritesRef.current}
          pieceTargets={pieceTargetsMap}
          solveHistory={solveHistoryRef.current}
          isMuted={isMuted}
          isLightBoard={isLightBoard}
          t={t}
          onToggleMute={handleToggleMute}
          onReplayPuzzle={handleReplayNew}
          onBackToGallery={onExit}
        />
      )}
    </div>
  );
};

interface TrayPieceThumbProps {
  sprite: PieceSprite;
  rotation: 0 | 1 | 2 | 3;
  compact: boolean;
  isLightBoard: boolean;
  onSelect: () => void;
}

const TrayPieceThumb: React.FC<TrayPieceThumbProps> = React.memo(
  ({ sprite, rotation, compact, isLightBoard, onSelect }) => {
    const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null);

    useEffect(() => {
      const canvas = thumbCanvasRef.current;
      if (!canvas) return;
      const size = 72;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, size, size);
      const maxDim = Math.max(sprite.logicalW, sprite.logicalH);
      const scale = (size - 10) / maxDim;

      ctx.save();
      ctx.translate(size / 2, size / 2);
      if (rotation !== 0) ctx.rotate((rotation * Math.PI) / 2);
      ctx.scale(scale, scale);
      ctx.drawImage(sprite.canvas, sprite.offsetX, sprite.offsetY, sprite.logicalW, sprite.logicalH);
      ctx.restore();
    }, [sprite, rotation]);

    const baseSurface = isLightBoard
      ? 'bg-slate-100 hover:bg-slate-200 border-slate-200'
      : 'bg-slate-800/80 hover:bg-slate-700/80 border-slate-700/50';

    return (
      <button
        type="button"
        onClick={onSelect}
        className={
          compact
            ? `w-full aspect-square rounded-xl border flex items-center justify-center active:scale-95 transition ${baseSurface}`
            : `w-[72px] h-[72px] rounded-xl border flex items-center justify-center shrink-0 active:scale-95 transition ${baseSurface}`
        }
        aria-label="Piece"
      >
        <canvas ref={thumbCanvasRef} className="w-[64px] h-[64px] pointer-events-none" />
      </button>
    );
  }
);
