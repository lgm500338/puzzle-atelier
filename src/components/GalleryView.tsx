import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Dices,
  Globe,
  ImageIcon,
  Palette,
  Grid,
  Moon,
  Play,
  Puzzle,
  RotateCw,
  Sparkles,
  Sun,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  BUILTIN_PUZZLES,
  DIFFICULTY_PRESETS,
  getDailyPuzzle,
  getLockedPageSlice,
} from '../data/gallery';
import {
  getTierLabel,
  LANGUAGES,
  type LanguageCode,
  type UIStrings,
} from '../i18n/translations';
import type {
  BoardTheme,
  DifficultyPreset,
  GalleryTab,
  GuideMode,
  PuzzlePhoto,
  SavedGameRecord,
  ZoneMode,
} from '../types/puzzle';
import { buildSaveKey, processUploadedImageFile } from '../utils/storage';
import { artTitleForSeed, getArtworkFull, getArtworkThumb, getPhotoUrl } from '../utils/artGenerator';

const INFINITE_PAGE_SIZE = 8;
import { PWAInstallButton } from './PWAInstallButton';

interface GalleryViewProps {
  customPhotos: PuzzlePhoto[];
  savedGames: SavedGameRecord[];
  isOnline: boolean;
  language: LanguageCode;
  boardTheme: BoardTheme;
  t: UIStrings;
  onChangeLanguage: (lang: LanguageCode) => void;
  onChangeBoardTheme: (theme: BoardTheme) => void;
  onUploadPhoto: (photo: PuzzlePhoto) => Promise<void>;
  onDeleteCustomPhoto: (id: string) => Promise<void>;
  onDeleteSavedGame: (saveKey: string) => Promise<void>;
  onStartGame: (params: {
    puzzle: PuzzlePhoto;
    preset: DifficultyPreset;
    rotationEnabled: boolean;
    zoneMode: ZoneMode;
    guideMode: GuideMode;
    savedRecord?: SavedGameRecord | null;
  }) => void;
}

const JigsawOverlayLines: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 320 240"
    preserveAspectRatio="none"
    aria-hidden="true"
    className={`pointer-events-none absolute inset-0 w-full h-full ${className}`}
  >
    <g fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2">
      <path d="M106 0 v34 c10 -5 16 4 16 12 c0 8 -6 17 -16 12 v62 c-10 -5 -16 4 -16 12 c0 8 6 17 16 12 v96" />
      <path d="M214 0 v56 c-10 -5 -16 4 -16 12 c0 8 6 17 16 12 v72 c10 -5 16 4 16 12 c0 8 -6 17 -16 12 v64" />
      <path d="M0 120 h40 c-5 -10 4 -16 12 -16 c8 0 17 6 12 16 h92 c-5 10 4 16 12 16 c8 0 17 -6 12 -16 h86 c-5 -10 4 -16 12 -16 c8 0 17 6 12 16 h24" />
    </g>
  </svg>
);

export const GalleryView: React.FC<GalleryViewProps> = ({
  customPhotos,
  savedGames,
  isOnline,
  language,
  boardTheme,
  t,
  onChangeLanguage,
  onChangeBoardTheme,
  onUploadPhoto,
  onDeleteCustomPhoto,
  onDeleteSavedGame,
  onStartGame,
}) => {
  const [activeTab, setActiveTab] = useState<GalleryTab>('infinite');
  const [currentPage, setCurrentPage] = useState(1);
  const [langMenuOpen, setLangMenuOpen] = useState(false);

  const [selectedPuzzle, setSelectedPuzzle] = useState<PuzzlePhoto | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<DifficultyPreset>(DIFFICULTY_PRESETS[2]);
  const [rotationEnabled, setRotationEnabled] = useState(false);
  const [zoneMode, setZoneMode] = useState<ZoneMode>('full');
  const [guideMode, setGuideMode] = useState<GuideMode>('color');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [infiniteMode, setInfiniteMode] = useState<'art' | 'photo'>('art');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);

  const dailyInfo = useMemo(() => getDailyPuzzle(), []);

  const tabs: Array<{ id: GalleryTab; label: string }> = useMemo(
    () => [
      { id: 'infinite', label: t.catInfinite },
      { id: 'daily', label: t.todayPuzzle },
    ],
    [t]
  );

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const allPhotos = useMemo(() => [...customPhotos, ...BUILTIN_PUZZLES], [customPhotos]);

  const categoryPool = useMemo(() => {
    if (activeTab === 'all') return allPhotos;
    if (activeTab === 'daily') return [dailyInfo.puzzle];
    return BUILTIN_PUZZLES.filter((p) => p.category === activeTab);
  }, [allPhotos, activeTab, dailyInfo.puzzle]);

  const {
    items: visiblePagePhotos,
    totalPages,
    safePage,
    pageNumbers,
  } = useMemo(() => getLockedPageSlice(categoryPool, currentPage, 4), [categoryPool, currentPage]);

  // Curated pictures (my photos + built-in collection) come first, then endless generated ones.
  const infiniteItems = useMemo(() => {
    if (activeTab !== 'infinite') return [];
    const start = (Math.max(1, currentPage) - 1) * INFINITE_PAGE_SIZE;
    return Array.from({ length: INFINITE_PAGE_SIZE }, (_, i) => {
      const k = start + i;
      if (k < allPhotos.length) return { key: allPhotos[k].id, seed: -1, curated: allPhotos[k] };
      return { key: `${infiniteMode}-${k - allPhotos.length}`, seed: k - allPhotos.length, curated: null };
    });
  }, [activeTab, currentPage, allPhotos, infiniteMode]);

  const infiniteThumbs = useMemo(
    () =>
      infiniteItems.map((it) =>
        it.curated
          ? it.curated.imageUrl
          : infiniteMode === 'art'
            ? getArtworkThumb(it.seed)
            : getPhotoUrl(it.seed, 480, 360)
      ),
    [infiniteItems, infiniteMode]
  );

  const openInfiniteItem = (seed: number) => {
    const photo: PuzzlePhoto =
      infiniteMode === 'art'
        ? {
            id: `art-${seed}`,
            title: artTitleForSeed(seed),
            subtitle: '',
            location: artTitleForSeed(seed),
            category: 'life_art',
            imageUrl: getArtworkFull(seed),
          }
        : {
            id: `photo-${seed}`,
            title: `Photo #${seed + 1}`,
            subtitle: '',
            location: `Photo #${seed + 1}`,
            category: 'nature',
            imageUrl: getPhotoUrl(seed),
          };
    openSetupForPuzzle(photo);
  };

  const savedByKey = useMemo(() => {
    const map = new Map<string, SavedGameRecord>();
    for (const s of savedGames) map.set(s.saveKey, s);
    return map;
  }, [savedGames]);

  const handleSelectTab = (tab: GalleryTab) => {
    setActiveTab(tab);
    setCurrentPage(1);
  };

  const openSetupForPuzzle = (puzzle: PuzzlePhoto, preferredPreset?: DifficultyPreset) => {
    const preset = preferredPreset || DIFFICULTY_PRESETS[2];
    setSelectedPuzzle(puzzle);
    setSelectedPreset(preset);
    setRotationEnabled(preset.rotationAllowed);
    setZoneMode(preset.defaultZoneMode);
    setGuideMode('color');
  };

  const handleSelectPreset = (preset: DifficultyPreset) => {
    setSelectedPreset(preset);
    setRotationEnabled(preset.rotationAllowed ? rotationEnabled : false);
    setZoneMode(preset.defaultZoneMode);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploading(true);
    setUploadError(null);
    try {
      const { dataUrl } = await processUploadedImageFile(file);
      const baseName = file.name.replace(/\.[^/.]+$/, '').trim() || t.catCustom;
      const newPhoto: PuzzlePhoto = {
        id: `custom-${Date.now()}`,
        title: baseName,
        subtitle: '',
        location: baseName,
        category: 'custom',
        imageUrl: dataUrl,
        isCustom: true,
        createdAt: Date.now(),
      };
      await onUploadPhoto(newPhoto);
      setActiveTab('infinite');
      setCurrentPage(1);
      openSetupForPuzzle(newPhoto, DIFFICULTY_PRESETS[2]);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Error loading photo');
    } finally {
      setIsUploading(false);
    }
  };

  const existingSaveForSelection = selectedPuzzle
    ? savedByKey.get(buildSaveKey(selectedPuzzle.id, selectedPreset.id)) || null
    : null;

  const currentLangOption = LANGUAGES.find((l) => l.code === language) || LANGUAGES[0];
  const isLight = boardTheme === 'light';

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors ${
        isLight ? 'bg-slate-50 text-slate-900' : 'bg-[#0f141e] text-slate-100'
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Sticky Top Header + Immediate Mobile Category Strip */}
      <header
        className={`sticky top-0 z-30 backdrop-blur-md border-b transition-colors ${
          isLight
            ? 'bg-white/95 border-slate-200'
            : 'bg-[#131926]/95 border-slate-800/90'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3 sm:gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              handleSelectTab('all');
            }}
            className={`inline-flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight whitespace-nowrap shrink-0 ${
              isLight ? 'text-slate-900' : 'text-white'
            }`}
          >
            <Puzzle className="w-5 h-5 text-amber-500 shrink-0" />
            <span>{t.appName}</span>
          </a>

          <nav
            className={`hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium ${
              isLight ? 'text-slate-500' : 'text-slate-400'
            }`}
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  activeTab === tab.id
                    ? isLight
                      ? 'border-amber-500 text-slate-900 font-semibold'
                      : 'border-amber-400 text-white font-semibold'
                    : isLight
                      ? 'border-transparent hover:text-slate-900'
                      : 'border-transparent hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className={`whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 py-1 border-b-2 border-transparent font-semibold ${
                isLight ? 'text-amber-600 hover:text-amber-700' : 'text-amber-300 hover:text-amber-200'
              }`}
            >
              <Camera className="w-4 h-4" />
              {t.myPhotoArtTab}
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton t={t} isLight={isLight} />

            {/* Light / Dark Mode Toggle right next to Language Selector */}
            <button
              type="button"
              onClick={() => onChangeBoardTheme(isLight ? 'dark' : 'light')}
              className={`inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl border transition shrink-0 ${
                isLight
                  ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                  : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-amber-400'
              }`}
              aria-label={t.boardThemeLabel}
              title={isLight ? t.boardDark : t.boardLight}
            >
              {isLight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <div ref={langMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setLangMenuOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  isLight
                    ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                    : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-slate-100'
                }`}
                aria-label="Language"
              >
                <Globe className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>{currentLangOption.nativeLabel}</span>
              </button>

              {langMenuOpen && (
                <div
                  className={`absolute right-0 mt-2 w-40 rounded-2xl border py-1.5 z-50 ${
                    isLight
                      ? 'bg-white border-slate-200 shadow-xl'
                      : 'bg-[#182030] border-slate-700/80 shadow-2xl'
                  }`}
                >
                  {LANGUAGES.map((opt) => {
                    const active = opt.code === language;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => {
                          onChangeLanguage(opt.code);
                          setLangMenuOpen(false);
                        }}
                        className={`w-full px-3.5 py-2.5 text-left text-xs font-medium flex items-center justify-between transition ${
                          active
                            ? isLight
                              ? 'bg-amber-50 text-amber-700 font-semibold'
                              : 'bg-amber-500/15 text-amber-300 font-semibold'
                            : isLight
                              ? 'text-slate-700 hover:bg-slate-100'
                              : 'text-slate-200 hover:bg-slate-800'
                        }`}
                      >
                        <span>{opt.nativeLabel}</span>
                        {active && <Check className="w-3.5 h-3.5 text-amber-500" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Top Category Strip */}
        <div
          className={`md:hidden border-t px-3 py-2 flex items-center gap-1.5 overflow-x-auto tray-scroll ${
            isLight ? 'border-slate-200' : 'border-slate-800/70'
          }`}
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectTab(tab.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-amber-500 text-slate-950'
                  : isLight
                    ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200/80'
                    : 'bg-[#1a2234] text-slate-300 hover:bg-slate-800 border border-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border ${
              isLight
                ? 'border-amber-400 bg-amber-50 text-amber-700 hover:bg-amber-100'
                : 'border-amber-400/60 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            {isUploading ? t.uploading : t.myPhotoArtTab}
          </button>
        </div>
      </header>

      {!isOnline && (
        <div
          className={`px-4 py-1.5 text-xs flex items-center justify-center gap-2 border-b ${
            isLight
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-amber-500/15 border-amber-500/30 text-amber-200'
          }`}
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>{t.offlineBanner}</span>
        </div>
      )}

      {uploadError && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 pt-3">
          <div
            className={`rounded-xl border px-4 py-2.5 text-xs flex items-center justify-between ${
              isLight
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-rose-950/70 border-rose-800 text-rose-200'
            }`}
          >
            <span>{uploadError}</span>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              className="font-semibold ml-3"
            >
              {t.close}
            </button>
          </div>
        </div>
      )}

      <main
        id="top"
        className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6"
      >
        {/* Today's Featured Puzzle (ONLY when 'daily' tab is clicked) — Pure visual + Play */}
        {activeTab === 'daily' ? (
          <section>
            <button
              type="button"
              onClick={() => openSetupForPuzzle(dailyInfo.puzzle, dailyInfo.recommendedPreset)}
              className={`group relative rounded-3xl overflow-hidden border aspect-[4/3] sm:aspect-[16/9] max-h-[540px] w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                isLight
                  ? 'bg-white border-slate-200 shadow-lg'
                  : 'bg-slate-900 border-slate-800 shadow-2xl'
              }`}
            >
              <img
                src={dailyInfo.puzzle.imageUrl}
                alt={t.todayPuzzle}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500"
              />
              <JigsawOverlayLines className="opacity-75 group-hover:opacity-95 transition-opacity" />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />

              <div className="absolute inset-x-0 bottom-0 p-4 sm:p-7 flex items-end justify-between gap-3">
                <div className="text-xs font-semibold text-amber-300 tracking-wide">
                  {t.todayPuzzle}
                </div>

                <span className="inline-flex items-center gap-1.5 min-h-[46px] px-6 py-2.5 rounded-2xl bg-amber-500 group-hover:bg-amber-400 text-slate-950 text-sm font-bold shadow-lg transition whitespace-nowrap shrink-0">
                  <Play className="w-4 h-4 fill-current" />
                  <span>{t.playToday}</span>
                </span>
              </div>
            </button>
          </section>
        ) : activeTab === 'infinite' ? (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div
                className={`inline-flex p-1 rounded-xl border ${
                  isLight ? 'bg-white border-slate-200' : 'bg-[#161e2e] border-slate-800'
                }`}
              >
                {(['art', 'photo'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setInfiniteMode(m)}
                    className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg text-sm font-semibold transition ${
                      infiniteMode === m
                        ? 'bg-amber-500 text-slate-950'
                        : isLight
                          ? 'text-slate-600 hover:bg-slate-100'
                          : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {m === 'art' ? <Palette className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
                    {m === 'art' ? t.infiniteArt : t.infinitePhoto}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setCurrentPage(1 + Math.floor(Math.random() * 99999))}
                className={`inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border text-sm font-semibold transition ${
                  isLight
                    ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    : 'bg-[#161e2e] border-slate-800 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <Dices className="w-4 h-4" />
                {t.infiniteRandom}
              </button>
            </div>
            <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
              {infiniteMode === 'photo' && !isOnline ? t.infinitePhotoOffline : t.infiniteHint}
            </p>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {infiniteItems.map((it, i) => (
                <div key={it.key} className="relative">
                  <button
                    type="button"
                    onClick={() => (it.curated ? openSetupForPuzzle(it.curated) : openInfiniteItem(it.seed))}
                    className={`group relative block w-full aspect-[4/3] rounded-2xl overflow-hidden border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                      isLight
                        ? 'bg-slate-200 border-slate-200 hover:border-amber-400 shadow-sm'
                        : 'bg-slate-900 border-slate-800 hover:border-amber-400/50 shadow-md'
                    }`}
                    aria-label="Puzzle"
                  >
                    <img
                      src={infiniteThumbs[i]}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (!it.curated && infiniteMode === 'photo' && !img.dataset.fallback) {
                          img.dataset.fallback = '1';
                          img.src = getArtworkThumb(it.seed);
                        }
                      }}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <JigsawOverlayLines className="opacity-45 group-hover:opacity-85 transition-opacity" />
                  </button>
                  {it.curated?.isCustom && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomPhoto(it.curated!.id)}
                      className="absolute top-2 right-2 w-8 h-8 rounded-lg bg-slate-950/75 text-slate-300 hover:text-rose-400 flex items-center justify-center backdrop-blur-sm transition"
                      aria-label={t.deletePhoto}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="pt-1 flex items-center justify-center gap-4">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className={`min-h-[46px] min-w-[88px] flex items-center justify-center rounded-xl border transition disabled:opacity-40 ${
                  isLight
                    ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    : 'border-slate-800 bg-[#161e2e] text-slate-200 hover:bg-slate-800'
                }`}
                aria-label="Previous"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => p + 1)}
                className={`min-h-[46px] min-w-[88px] flex items-center justify-center rounded-xl border transition ${
                  isLight
                    ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    : 'border-slate-800 bg-[#161e2e] text-slate-200 hover:bg-slate-800'
                }`}
                aria-label="Next"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </section>
        ) : (
          <section className="space-y-4">
            {/* Pure Text-Free Jigsaw Photo Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {visiblePagePhotos.map((item) => (
                <div
                  key={item.id}
                  className={`group relative rounded-2xl overflow-hidden border transition ${
                    isLight
                      ? 'bg-white border-slate-200 hover:border-amber-400 shadow-sm'
                      : 'bg-slate-900 border-slate-800 hover:border-amber-400/50 shadow-md'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openSetupForPuzzle(item)}
                    className="block w-full aspect-[4/3] relative text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                    aria-label="Puzzle"
                  >
                    <img
                      src={item.imageUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <JigsawOverlayLines className="opacity-45 group-hover:opacity-85 transition-opacity" />
                  </button>

                  {item.isCustom && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomPhoto(item.id)}
                      className="absolute top-2 right-2 w-8 h-8 rounded-lg bg-slate-950/75 text-slate-300 hover:text-rose-400 flex items-center justify-center backdrop-blur-sm transition"
                      aria-label={t.deletePhoto}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Strictly Locked Page Number Bar */}
            {totalPages > 1 && (
              <div className="pt-1 flex items-center justify-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border transition ${
                    safePage <= 1
                      ? isLight
                        ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'border-slate-800/50 bg-slate-900/30 text-slate-600 cursor-not-allowed'
                      : isLight
                        ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 shadow-xs'
                        : 'border-slate-800 bg-[#161e2e] text-slate-200 hover:bg-slate-800'
                  }`}
                  aria-label="Previous"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                {pageNumbers.map((num) => {
                  const active = num === safePage;
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setCurrentPage(num)}
                      className={`min-h-[42px] min-w-[42px] px-2 rounded-xl text-sm font-bold tabular-nums transition ${
                        active
                          ? 'bg-amber-500 text-slate-950 shadow-md'
                          : isLight
                            ? 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 shadow-xs'
                            : 'bg-[#161e2e] border border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border transition ${
                    safePage >= totalPages
                      ? isLight
                        ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'border-slate-800/50 bg-slate-900/30 text-slate-600 cursor-not-allowed'
                      : isLight
                        ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 shadow-xs'
                        : 'border-slate-800 bg-[#161e2e] text-slate-200 hover:bg-slate-800'
                  }`}
                  aria-label="Next"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </section>
        )}

        {/* Compact My-Photo Puzzle Launcher */}
        <section>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className={`w-full rounded-2xl border px-4 py-3.5 flex items-center justify-between gap-3 transition text-left active:scale-[0.99] ${
              isLight
                ? 'bg-white hover:bg-slate-50 border-slate-200 hover:border-amber-400 shadow-xs'
                : 'bg-[#161e2e] hover:bg-[#1c263b] border-slate-800 hover:border-amber-400/40'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                  isLight
                    ? 'bg-amber-50 border-amber-200 text-amber-600'
                    : 'bg-amber-500/15 border-amber-400/25 text-amber-400'
                }`}
              >
                <Camera className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className={`text-sm font-bold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  {isUploading ? t.uploading : t.myPhotoCta}
                </div>
                <div className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {t.myPhotoSub}
                </div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
          </button>
        </section>

        {/* Continue Playing Strip (pure image + piece count/progress only) */}
        {savedGames.length > 0 && (
          <section className="space-y-2.5 pb-4">
            <h2 className={`text-sm font-bold ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
              {t.continuePlaying}
            </h2>
            <div className="flex gap-3 overflow-x-auto tray-scroll pb-1">
              {savedGames.map((save) => {
                const pct = Math.round((save.placedCount / Math.max(1, save.totalCount)) * 100);
                const targetPhoto = allPhotos.find((p) => p.id === save.puzzleId) || {
                  id: save.puzzleId,
                  title: save.puzzleTitle,
                  subtitle: '',
                  location: save.puzzleTitle,
                  category: 'custom' as const,
                  imageUrl: save.puzzleImageUrl,
                };
                const preset =
                  DIFFICULTY_PRESETS.find((d) => d.id === save.difficultyId) || DIFFICULTY_PRESETS[2];

                return (
                  <div
                    key={save.saveKey}
                    className={`w-48 shrink-0 rounded-2xl border p-2.5 flex items-center gap-2.5 ${
                      isLight
                        ? 'bg-white border-slate-200 shadow-xs'
                        : 'bg-[#161e2e] border-slate-800'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onStartGame({
                          puzzle: targetPhoto,
                          preset,
                          rotationEnabled: save.rotationEnabled,
                          zoneMode: save.zoneMode,
                          guideMode: save.guideMode,
                          savedRecord: save,
                        })
                      }
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <div
                        className={`relative w-16 h-12 rounded-xl overflow-hidden shrink-0 ${
                          isLight ? 'bg-slate-100' : 'bg-slate-900'
                        }`}
                      >
                        <img
                          src={save.puzzleImageUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 h-1 bg-slate-900/60">
                          <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-xs font-bold tabular-nums ${
                            isLight ? 'text-slate-900' : 'text-white'
                          }`}
                        >
                          {save.totalCount.toLocaleString()} {t.piecesUnit}
                        </p>
                        <p
                          className={`mt-0.5 text-[11px] tabular-nums ${
                            isLight ? 'text-amber-600 font-semibold' : 'text-amber-300'
                          }`}
                        >
                          {save.completed ? t.completed : `${pct}%`}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedGame(save.saveKey)}
                      className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg transition shrink-0 ${
                        isLight
                          ? 'text-slate-400 hover:text-rose-500 hover:bg-slate-100'
                          : 'text-slate-500 hover:text-rose-400 hover:bg-slate-800'
                      }`}
                      aria-label={t.deletePhoto}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Puzzle Launch Configuration Sheet */}
      {selectedPuzzle && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setSelectedPuzzle(null)}
        >
          <div
            className={`w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border shadow-2xl overflow-hidden max-h-[90vh] flex flex-col ${
              isLight
                ? 'bg-white border-slate-200 text-slate-900'
                : 'bg-[#151c2b] border-slate-800 text-slate-100'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden pt-3 pb-1">
              <div className={`w-10 h-1.5 rounded-full mx-auto ${isLight ? 'bg-slate-300' : 'bg-slate-700'}`} />
            </div>

            <div
              className={`px-5 pt-3 sm:pt-5 pb-4 border-b flex items-center gap-3.5 ${
                isLight ? 'border-slate-200' : 'border-slate-800'
              }`}
            >
              <div
                className={`relative w-16 h-12 rounded-xl overflow-hidden shrink-0 ${
                  isLight ? 'bg-slate-100' : 'bg-slate-900'
                }`}
              >
                <img
                  src={selectedPuzzle.imageUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <JigsawOverlayLines className="opacity-70" />
              </div>
              <div className="min-w-0 flex-1">
                <h3
                  className={`text-base font-bold tabular-nums ${
                    isLight ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  {selectedPreset.label} {t.piecesUnit}
                </h3>
                <p className={`text-xs tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {getTierLabel(selectedPreset.id, t)} · {selectedPreset.cols}×{selectedPreset.rows}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPuzzle(null)}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full shrink-0 ${
                  isLight
                    ? 'text-slate-500 hover:bg-slate-100'
                    : 'text-slate-400 hover:bg-slate-800'
                }`}
                aria-label={t.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {/* Piece Count */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className={`text-xs font-bold ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                    {t.difficultyLabel}
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {DIFFICULTY_PRESETS.map((preset) => {
                    const active = preset.id === selectedPreset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset)}
                        className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-left transition ${
                          active
                            ? isLight
                              ? 'border-amber-500 bg-amber-50 text-amber-900'
                              : 'border-amber-400 bg-amber-500/15 text-amber-200'
                            : isLight
                              ? 'border-slate-200 bg-slate-50 hover:border-slate-300 text-slate-800'
                              : 'border-slate-800 bg-slate-900/70 hover:border-slate-700 text-slate-200'
                        }`}
                      >
                        <div className="text-xs font-bold tabular-nums">
                          {preset.label} {t.piecesUnit}
                        </div>
                        <div className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          {getTierLabel(preset.id, t)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Board Theme Selector (Light vs Dark) */}
              <div>
                <span className={`block text-xs font-bold mb-2 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                  {t.boardThemeLabel}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onChangeBoardTheme('light')}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border flex items-center gap-2 text-xs font-semibold transition ${
                      boardTheme === 'light'
                        ? isLight
                          ? 'border-amber-500 bg-amber-50 text-amber-900'
                          : 'border-amber-400 bg-amber-500/15 text-amber-200'
                        : isLight
                          ? 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <Sun className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>{t.boardLight}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeBoardTheme('dark')}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border flex items-center gap-2 text-xs font-semibold transition ${
                      boardTheme === 'dark'
                        ? isLight
                          ? 'border-amber-500 bg-amber-50 text-amber-900'
                          : 'border-amber-400 bg-amber-500/15 text-amber-200'
                        : isLight
                          ? 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <Moon className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{t.boardDark}</span>
                  </button>
                </div>
              </div>

              {/* Zone Focus */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span
                    className={`text-xs font-bold flex items-center gap-1.5 ${
                      isLight ? 'text-slate-700' : 'text-slate-200'
                    }`}
                  >
                    <Grid className="w-3.5 h-3.5 text-amber-500" />
                    <span>{t.zoneModeLabel}</span>
                  </span>
                  <span className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    {t.zoneRecommended}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'full' as ZoneMode, title: t.zoneFull, sub: t.zoneFullSub },
                    { id: 'zone4' as ZoneMode, title: t.zone4, sub: t.zone4Sub },
                    { id: 'zone9' as ZoneMode, title: t.zone9, sub: t.zone9Sub },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setZoneMode(opt.id)}
                      className={`min-h-[46px] px-2.5 py-2 rounded-xl border text-left transition ${
                        zoneMode === opt.id
                          ? isLight
                            ? 'border-amber-500 bg-amber-50 text-amber-900'
                            : 'border-amber-400 bg-amber-500/15 text-amber-200'
                          : isLight
                            ? 'border-slate-200 bg-slate-50 hover:border-slate-300 text-slate-700'
                            : 'border-slate-800 bg-slate-900/70 hover:border-slate-700 text-slate-300'
                      }`}
                    >
                      <div className="text-xs font-bold">{opt.title}</div>
                      <div className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        {opt.sub}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Background Guide */}
              <div>
                <span className={`block text-xs font-bold mb-2 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                  {t.guideLabel}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'color' as GuideMode, title: t.guideColor, icon: Eye },
                    { id: 'reveal' as GuideMode, title: t.guideReveal, icon: Sparkles },
                    { id: 'off' as GuideMode, title: t.guideOff, icon: X },
                  ].map((g) => {
                    const Icon = g.icon;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setGuideMode(g.id)}
                        className={`min-h-[44px] px-2.5 py-2 rounded-xl border flex items-center gap-1.5 text-xs font-semibold transition ${
                          guideMode === g.id
                            ? isLight
                              ? 'border-amber-500 bg-amber-50 text-amber-900'
                              : 'border-amber-400 bg-amber-500/15 text-amber-200'
                            : isLight
                              ? 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                              : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{g.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Rotation */}
              <div
                className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 ${
                  isLight
                    ? 'border-slate-200 bg-slate-50'
                    : 'border-slate-800 bg-slate-900/60'
                }`}
              >
                <div className="min-w-0">
                  <div
                    className={`flex items-center gap-1.5 text-xs font-bold ${
                      isLight ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    <RotateCw className="w-3.5 h-3.5 text-amber-500" />
                    <span>{t.rotationLabel}</span>
                  </div>
                  <p className={`mt-0.5 text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    {selectedPreset.rotationAllowed ? t.rotationDescOn : t.rotationDescLocked}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={!selectedPreset.rotationAllowed}
                  onClick={() => setRotationEnabled((v) => !v)}
                  className={`min-h-[36px] min-w-[60px] px-3 rounded-lg text-xs font-bold transition shrink-0 ${
                    !selectedPreset.rotationAllowed
                      ? isLight
                        ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      : rotationEnabled
                        ? 'bg-amber-500 text-slate-950'
                        : isLight
                          ? 'bg-slate-200 text-slate-700'
                          : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {rotationEnabled && selectedPreset.rotationAllowed ? t.on : t.off}
                </button>
              </div>
            </div>

            <div
              className={`p-4 sm:p-5 border-t flex flex-col sm:flex-row gap-2.5 pb-safe ${
                isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-[#121824]'
              }`}
            >
              {existingSaveForSelection && !existingSaveForSelection.completed && (
                <button
                  type="button"
                  onClick={() => {
                    onStartGame({
                      puzzle: selectedPuzzle,
                      preset: selectedPreset,
                      rotationEnabled: existingSaveForSelection.rotationEnabled,
                      zoneMode: existingSaveForSelection.zoneMode,
                      guideMode: existingSaveForSelection.guideMode,
                      savedRecord: existingSaveForSelection,
                    });
                    setSelectedPuzzle(null);
                  }}
                  className="flex-1 min-h-[48px] px-4 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-sm font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <Clock className="w-4 h-4" />
                  <span>
                    {t.resumePct} (
                    {Math.round(
                      (existingSaveForSelection.placedCount / existingSaveForSelection.totalCount) *
                        100
                    )}
                    %)
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onStartGame({
                    puzzle: selectedPuzzle,
                    preset: selectedPreset,
                    rotationEnabled: selectedPreset.rotationAllowed ? rotationEnabled : false,
                    zoneMode,
                    guideMode,
                    savedRecord: null,
                  });
                  setSelectedPuzzle(null);
                }}
                className="flex-1 min-h-[48px] px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold flex items-center justify-center gap-1.5 transition"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{existingSaveForSelection ? t.startFresh : t.startPuzzle}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
