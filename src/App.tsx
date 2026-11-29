import { useCallback, useEffect, useState } from 'react';
import { GalleryView } from './components/GalleryView';
import { PuzzleGameView } from './components/PuzzleGameView';
import {
  DICTIONARY,
  getInitialLanguage,
  type LanguageCode,
  saveLanguagePreference,
} from './i18n/translations';
import type {
  BoardTheme,
  DifficultyPreset,
  GuideMode,
  PuzzlePhoto,
  SavedGameRecord,
  ZoneMode,
} from './types/puzzle';
import {
  deleteCustomPhoto,
  deleteSavedGame,
  getBoardThemePreference,
  loadAllSavedGames,
  loadCustomPhotos,
  saveBoardThemePreference,
  saveCustomPhoto,
} from './utils/storage';

interface ActiveSession {
  puzzle: PuzzlePhoto;
  preset: DifficultyPreset;
  rotationEnabled: boolean;
  zoneMode: ZoneMode;
  guideMode: GuideMode;
  savedRecord?: SavedGameRecord | null;
}

export default function App() {
  const [language, setLanguage] = useState<LanguageCode>(() => getInitialLanguage());
  const [boardTheme, setBoardTheme] = useState<BoardTheme>(() => getBoardThemePreference());
  const [customPhotos, setCustomPhotos] = useState<PuzzlePhoto[]>([]);
  const [savedGames, setSavedGames] = useState<SavedGameRecord[]>([]);
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const t = DICTIONARY[language];

  const handleChangeLanguage = (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    saveLanguagePreference(nextLang);
  };

  const handleChangeBoardTheme = (nextTheme: BoardTheme) => {
    setBoardTheme(nextTheme);
    saveBoardThemePreference(nextTheme);
  };

  const refreshLocalData = useCallback(async () => {
    const [photos, saves] = await Promise.all([loadCustomPhotos(), loadAllSavedGames()]);
    setCustomPhotos(photos);
    setSavedGames(saves);
  }, []);

  useEffect(() => {
    refreshLocalData();
  }, [refreshLocalData]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleUploadPhoto = async (photo: PuzzlePhoto) => {
    await saveCustomPhoto(photo);
    await refreshLocalData();
  };

  const handleDeleteCustomPhoto = async (id: string) => {
    await deleteCustomPhoto(id);
    await refreshLocalData();
  };

  const handleDeleteSavedGame = async (saveKey: string) => {
    await deleteSavedGame(saveKey);
    await refreshLocalData();
  };

  if (activeSession) {
    return (
      <PuzzleGameView
        puzzle={activeSession.puzzle}
        preset={activeSession.preset}
        initialRotationEnabled={activeSession.rotationEnabled}
        initialZoneMode={activeSession.zoneMode}
        initialGuideMode={activeSession.guideMode}
        savedRecord={activeSession.savedRecord}
        boardTheme={boardTheme}
        onChangeBoardTheme={handleChangeBoardTheme}
        t={t}
        onExit={() => {
          setActiveSession(null);
          refreshLocalData();
        }}
      />
    );
  }

  return (
    <GalleryView
      customPhotos={customPhotos}
      savedGames={savedGames}
      isOnline={isOnline}
      language={language}
      boardTheme={boardTheme}
      t={t}
      onChangeLanguage={handleChangeLanguage}
      onChangeBoardTheme={handleChangeBoardTheme}
      onUploadPhoto={handleUploadPhoto}
      onDeleteCustomPhoto={handleDeleteCustomPhoto}
      onDeleteSavedGame={handleDeleteSavedGame}
      onStartGame={(session) => setActiveSession(session)}
    />
  );
}
