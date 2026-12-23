import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { readStorage, writeStorage } from '../utils/storage';
import { BEGINNER_GUIDE_STORAGE_KEY, PREFERENCES_STORAGE_KEY } from '../utils/storageKeys';
import { detectLocale, type Locale } from '../i18n/core';
import { useLocaleCatalogue } from '../i18n/react';
import type { BoardOrientation } from '../components/Board/Board';
import type { AiSpeed } from '../components/Controls/WatchControls';
import { prepareSoundEffects, suspendSoundEffects, unlockSoundEffects } from '../utils/sounds';
import type { PieceStyle } from '../utils/pieceStyle';
import { boardLookFrom, type BoardLook } from '../utils/boardLook';
import { notationChoiceOf, notationForLocale, pickedNotation, usualNotation, type XiangqiNotationStyle } from '../utils/xiangqiNotation';
import { clearStoredPreferences, normalizeStoredPreferencesValue, readStoredPreferences, writeStoredPreferences, type AnalysisEngineMode, type AssistMode, type DeepSearchMode, type PvLineCount, type StoredPreferences, type ThemeChoice } from '../utils/preferences';
import { applyTheme } from '../utils/theme';
import { detectDeviceScreen } from '../utils/analysisProfile';
import type { AiStrength } from '../utils/aiOpponent';

export function usePreferences() {
  const storedPreferences = useMemo(() => readStoredPreferences(), []);
  // Deep enough that the tier's ceiling and move-time budget bound the search, not this
  // preference. Uses the screen, not the window, so a small window is not a weak machine.
  const [defaultSearchDepth] = useState(() => detectDeviceScreen().width <= 900 ? 14 : 22);
  const initialSoundEnabled = storedPreferences.soundEnabled ?? true;
  const initialAiSpeed = storedPreferences.aiSpeed ?? 'normal';
  const [guideDismissed, setGuideDismissed] = useState(() => readStorage(BEGINNER_GUIDE_STORAGE_KEY) === 'true');
  const [assistMode, setAssistMode] = useState<AssistMode>(storedPreferences.assistMode ?? 'coach');
  const [showArrows, setShowArrows] = useState(storedPreferences.showArrows ?? true);
  /** Off: the levels play as the engine does, only weaker. */
  const [aiPlaysHuman, setAiPlaysHuman] = useState(storedPreferences.aiPlaysHuman ?? false);
  const [aiStrength, setAiStrength] = useState<AiStrength>(storedPreferences.aiStrength ?? 2);
  const [orientation, setOrientation] = useState<BoardOrientation>(storedPreferences.orientation ?? 'red');
  const [localeChoice, setLocaleChoice] = useState<Locale | undefined>(storedPreferences.locale);
  const locale = localeChoice ?? detectLocale(typeof navigator === 'undefined' ? [] : navigator.languages);
  const i18n = useLocaleCatalogue(locale);
  const { t } = i18n;
  /** For effects and engine callbacks, which should not run again when the language changes. */
  const translateRef = useRef(t);
  useEffect(() => { translateRef.current = t; }, [t]);
  useEffect(() => {
    document.documentElement.lang = i18n.locale;
  }, [i18n.locale]);
  const [themeChoice, setThemeChoice] = useState<ThemeChoice | undefined>(storedPreferences.theme);
  useEffect(() => applyTheme(themeChoice), [themeChoice]);
  // Undefined follows the language. The language's usual notation counts as no choice, so a
  // stored default from before this distinction existed follows too.
  const [notationPick, setNotationPick] = useState(() => pickedNotation(storedPreferences.notationStyle, locale));
  const notationChoice = notationPick ?? usualNotation(locale);
  const setNotationStyle = useCallback((style: XiangqiNotationStyle) => setNotationPick(pickedNotation(style, locale)), [locale]);
  /** How moves are written: the reader's choice, in simplified characters for Simplified Chinese. */
  const notationStyle = notationForLocale(notationChoice, i18n.locale);
  const [uiDensity, setUiDensity] = useState<'comfortable' | 'compact'>(storedPreferences.uiDensity ?? 'compact');
  const [pieceStyle, setPieceStyle] = useState<PieceStyle>(storedPreferences.pieceStyle ?? 'traditional');
  const [boardLook, setBoardLookState] = useState<BoardLook>(() => boardLookFrom(storedPreferences));
  const setBoardLook = useCallback((change: Partial<BoardLook>) => setBoardLookState((look) => ({ ...look, ...change })), []);
  /** The New Game dialog's clock: 'none' or PGN form. */
  const [timeControlChoice, setTimeControlChoice] = useState(storedPreferences.timeControl ?? 'none');
  const [soundEnabled, setSoundEnabled] = useState(initialSoundEnabled);
  const soundEnabledRef = useRef(initialSoundEnabled);
  const updateSoundEnabled = useCallback((enabled: boolean) => {
    soundEnabledRef.current = enabled;
    setSoundEnabled(enabled);
  }, []);
  const handleSoundToggle = useCallback((enabled: boolean) => {
    if (enabled) unlockSoundEffects();
    updateSoundEnabled(enabled);
  }, [updateSoundEnabled]);
  useEffect(() => {
    if (!soundEnabled || typeof window === 'undefined') return;
    const unlock = () => unlockSoundEffects();
    // The first gesture can precede idle audio preparation, so keep listening.
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    // Prepare the audio device while idle so the first tap only needs resume().
    const cancelPrepare = prepareSoundEffects();
    return () => {
      cancelPrepare();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      // Suspend explicitly: once primed, the device stays open until suspended.
      suspendSoundEffects();
    };
  }, [soundEnabled]);
  const [searchDepth, setSearchDepth] = useState(storedPreferences.searchDepth ?? defaultSearchDepth);
  const [analysisEngineMode, setAnalysisEngineMode] = useState<AnalysisEngineMode>(storedPreferences.analysisEngineMode ?? 'optimized');
  const [engineHashMB, setEngineHashMB] = useState<number | undefined>(storedPreferences.engineHashMB);
  const [engineThreads, setEngineThreads] = useState<number | undefined>(storedPreferences.engineThreads);
  const [enginePvLineCount, setEnginePvLineCount] = useState<PvLineCount>(storedPreferences.enginePvLineCount ?? 3);
  /**
   * Bounded by default. Infinite keeps searching this position until stopped or the
   * position changes; navigation cancels it like any other search.
   */
  const [deepSearchMode, setDeepSearchMode] = useState<DeepSearchMode>(storedPreferences.deepSearchMode ?? 'bounded');
  /** Off until asked: the cloud book sends the position to chessdb.cn. */
  const [cloudBookEnabled, setCloudBookEnabled] = useState(storedPreferences.cloudBookEnabled ?? false);
  const [aiSpeed, setAiSpeed] = useState<AiSpeed>(initialAiSpeed);
  const aiSpeedRef = useRef<AiSpeed>(initialAiSpeed);
  const handleSpeedChange = useCallback((s: AiSpeed) => {
    setAiSpeed(s);
    aiSpeedRef.current = s;
  }, []);
  const applyPreferences = useCallback((preferences: StoredPreferences) => {
    setUiDensity(preferences.uiDensity ?? 'compact');
    setAssistMode(preferences.assistMode ?? 'coach');
    setOrientation(preferences.orientation ?? 'red');
    setShowArrows(preferences.showArrows ?? true);
    updateSoundEnabled(preferences.soundEnabled ?? true);
    setSearchDepth(preferences.searchDepth ?? defaultSearchDepth);
    setAnalysisEngineMode(preferences.analysisEngineMode ?? 'optimized');
    setEngineHashMB(preferences.engineHashMB);
    setEngineThreads(preferences.engineThreads);
    setEnginePvLineCount(preferences.enginePvLineCount ?? 3);
    setAiStrength(preferences.aiStrength ?? 2);
    setAiPlaysHuman(preferences.aiPlaysHuman ?? false);
    setLocaleChoice(preferences.locale);
    setThemeChoice(preferences.theme);
    setNotationPick(pickedNotation(preferences.notationStyle, preferences.locale ?? detectLocale(navigator.languages)));
    setPieceStyle(preferences.pieceStyle ?? 'traditional');
    setBoardLookState(boardLookFrom({ boardTheme: preferences.boardTheme, pieceSet: preferences.pieceSet, moveAnimation: preferences.moveAnimation }));
    setTimeControlChoice(preferences.timeControl ?? 'none');
    setDeepSearchMode(preferences.deepSearchMode ?? 'bounded');
    setCloudBookEnabled(preferences.cloudBookEnabled ?? false);
    handleSpeedChange(preferences.aiSpeed ?? 'normal');
  }, [defaultSearchDepth, handleSpeedChange, updateSoundEnabled]);
  const resetPreferences = useCallback(() => {
    clearStoredPreferences();
    setGuideDismissed(false);
    writeStorage(BEGINNER_GUIDE_STORAGE_KEY, 'false');
    applyPreferences({});
  }, [applyPreferences]);
  useEffect(() => {
    writeStoredPreferences({
      uiDensity,
      assistMode,
      orientation,
      showArrows,
      soundEnabled,
      searchDepth,
      engineHashMB,
      engineThreads,
      analysisEngineMode,
      enginePvLineCount,
      aiStrength,
      aiPlaysHuman,
      aiSpeed,
      notationStyle: notationPick && notationChoiceOf(notationPick),
      pieceStyle,
      deepSearchMode,
      cloudBookEnabled,
      locale: localeChoice,
      theme: themeChoice,
      boardTheme: boardLook.boardTheme,
      pieceSet: boardLook.pieceSet,
      moveAnimation: boardLook.moveAnimation,
      timeControl: timeControlChoice,
    });
  }, [
    boardLook,
    timeControlChoice,
    localeChoice,
    themeChoice,
    uiDensity,
    aiSpeed,
    cloudBookEnabled,
    deepSearchMode,
    aiStrength,
    aiPlaysHuman,
    analysisEngineMode,
    assistMode,
    engineHashMB,
    enginePvLineCount,
    engineThreads,
    notationPick,
    orientation,
    pieceStyle,
    searchDepth,
    showArrows,
    soundEnabled,
  ]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea && event.storageArea !== window.localStorage) return;
      if (event.key === BEGINNER_GUIDE_STORAGE_KEY) {
        setGuideDismissed(event.newValue === 'true');
        return;
      }
      if (event.key === null) setGuideDismissed(false);
      if (event.key !== PREFERENCES_STORAGE_KEY && event.key !== null) return;
      applyPreferences(normalizeStoredPreferencesValue(event.newValue));
    };

    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [applyPreferences]);
  return { guideDismissed, setGuideDismissed, assistMode, setAssistMode, showArrows, setShowArrows, aiStrength,
    setAiStrength, aiPlaysHuman, setAiPlaysHuman, setOrientation, orientation, setLocaleChoice, locale, i18n, t, translateRef, themeChoice,
    setThemeChoice, setNotationStyle, notationChoice, notationStyle, uiDensity, setUiDensity, pieceStyle,
    setPieceStyle, boardLook, setBoardLook, timeControlChoice, setTimeControlChoice, soundEnabled, soundEnabledRef,
    handleSoundToggle, searchDepth, setSearchDepth, analysisEngineMode, setAnalysisEngineMode, engineHashMB,
    setEngineHashMB, engineThreads, setEngineThreads, enginePvLineCount, setEnginePvLineCount, deepSearchMode,
    setDeepSearchMode, cloudBookEnabled, setCloudBookEnabled, aiSpeed, setAiSpeed, aiSpeedRef, handleSpeedChange,
    resetPreferences };
}
