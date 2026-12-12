import { prepareAutoSaveInWorker, shouldPrepareAutoSaveInWorker } from './utils/autoSaveWorker';
import type { EngineNotice, EngineHashFeedback, ExportFailureKey, MistakeDrillState, ShareLinkNotice, WorkspaceMode } from './utils/appUiTypes';
import { createNewGameForm } from './utils/newGameForm';
import type { GameMode } from './utils/gameModes';
import { useStoreSelector } from './hooks/useStoreSelector';
import { sameBoardPvReading } from './utils/samePvReading';
import { isComposingKey } from './utils/keyboard';
import { useAnalysisActivation } from './hooks/useAnalysisActivation';
import { studyContentParts, studyDetailsContent, studyMoveContent } from './utils/studyContent';
import { librarySource, resolveLibrarySource } from './utils/librarySource';
import { isWorthAutoSaving } from './utils/autoSave';
import { commitPreparedAutoSaveDraft, currentDraftId, readAutoSaveDraftRaw, readRecoveryState, clearAutoSaveDraft, readAutoSaveDrafts, writeAutoSaveDraft, type RecoveryDraft } from './utils/autoSaveDrafts';
import { normalizeRecordedResult, recordedResultFromSavedResult } from './utils/recordedResult';
import { evaluationKindOverride, formatEvaluationText, type EvaluationScoreKind } from './utils/engineEvalReading';
import { captureStudyAnalysis, sameStudyAnalysis } from './utils/studyAnalysis';
import { type StudyNotesViewState } from './components/StudyNotes';
import { collectStudyNotes } from './utils/studyNotes';
import { StudyPracticeDialog } from './components/StudyPracticeDialog';
import { normalizeGameMetadata } from './utils/gameMetadata';
import type { LibrarySearchFocusRequest, LibraryViewState } from './components/Library/LibraryPanel';
import { readStorage, writeStorage } from './utils/storage';
import { BeginnerGuide } from './components/BeginnerGuide';
import { DeferredNewGameDialog as NewGameDialog, DeferredSettingsDialog as SettingsDialog, DeferredRuleLessons as RuleLessons, DeferredBoardEditor as BoardEditor } from './components/DeferredDialogs';
import { hasMoveTreeLine } from './utils/appendMoveTreeLine';
import { BEGINNER_GUIDE_STORAGE_KEY } from './utils/storageKeys';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import './theme-light.css';
import { useEnginePrefetch } from './hooks/useEnginePrefetch';
import { detectLocale, type Locale } from './i18n/core';
import { I18nContext, useLocaleCatalogue } from './i18n/react';
import { useMistakeQueue } from './hooks/useMistakeQueue';
import { addMistakes, dueMistakes, gradeMistake, nextDueAt, replaceCard, type MistakeCard, type NewMistake } from './utils/mistakeQueue';
import type { ClassicEndgame } from './utils/classicEndgames';
import type { BoardOrientation } from './components/Board/Board';
import type { AiSpeed } from './components/Controls/WatchControls';
import { getStudyMainLine } from './utils/studyMainLine';
import { IconRefresh} from './components/icons';
import { useEngine } from './hooks/useEngine';
import { useEngineErrorRecovery } from './hooks/useEngineErrorRecovery';
import { useUndoTimeout } from './hooks/useUndoTimeout';
import { candidateGoCommand, makeCandidateTag, parseCandidateTag, type CandidateSearch } from './utils/candidateSearch';
import { formatEngineDownload, formatEngineDownloadShort } from './utils/engineAssetProgress';
import { useXiangqi, type MoveRecord, type MoveTreeSnapshot } from './hooks/useXiangqi';
import { START_FEN, START_POSITION_FEN, hasAnyLegalMove, parseFenBoard, pieceSide, squareToUci, uciToSquare, validateMoveStr, validatePieceMove, type BoardState, type Side } from './utils/xiangqi';
import { describeFenProblem } from './utils/positionSetup';
import { playMoveSound, playCaptureSound, playCheckSound, prepareSoundEffects, suspendSoundEffects, unlockSoundEffects } from './utils/sounds';
import { formatMoveRuleHint } from './utils/moveRuleHints';
import { PIECE_NAMES, formatMaterialValue, isPieceCode, summarizeMaterial, type PieceCode } from './utils/material';
import { createSavedMoveTreeSerializer, serializeSavedMoveTree } from './utils/savedMoveTree';
import { pgnDownloadFilename } from './utils/pgnFilename';
import {
  DEFAULT_PANEL_WIDTH,
  PANEL_KEYBOARD_STEP,
  clampPanelWidth,
  initialPanelWidth,
  stepPanelWidth
} from './utils/panelWidth';
import { getOpeningCandidates, matchOpening } from './utils/openings';
import { savedGameLine, savedGamePositionResult } from './utils/savedGameLine';
import { useLibraryExplorer } from './hooks/useLibraryExplorer';
import { useGameLibrary } from './hooks/useGameLibrary';
import { loadLibraryState, createSavedGameId, MAX_SAVED_TREE_NODES, type SavedGame } from './utils/gameLibrary';
import { narrativeTags } from './utils/narrativeTags';
import {
  type AutoSavedGame,
  type AutoSaveInput
} from './utils/autoSave';
import { decodeSavedMoveTreeParam } from './utils/shareTree';
import {
  makeAiTag,
  makeAnalysisTag,
  makeEnginePositionCommand,
  makeHintTag,
  makeReviewTag,
  makeThreatTag,
  parseAiTag,
  parseAnalysisTag,
  parseHintTag,
  parseReviewTag,
  parseThreatTag,
  type ReviewPhase
} from './utils/engineTags';
import { buildShareUrl, moveTreeContainsLine, readShareParams } from './utils/shareUrl';
import { distinctMoveTreePath } from './utils/moveTreePath';
import { decodeSavedTreePathParam, isSavedTreePath } from './utils/savedTreePath';
import {
  formatRedPovEngineScore,
  normalizeEvalForFen,
  normalizeEvalForSide,
  normalizeScoreBoundForSide,
  normalizeWdlForSide
} from './utils/engineScore';

import type { HistoricalGame } from './utils/historicalGames';
import { useGameReview } from './hooks/useGameReview';
import { GameOverModal } from './components/GameOverModal';
import { AutoSaveRecoveryModal } from './components/AutoSaveRecoveryModal';
import { exportPgn, exportPgnTree, copyToClipboard, downloadTextFile } from './utils/gameExport';
import { formatMoveRecordTitle, formatUciMove } from './utils/moveNotation';
import { normalizeMoveComment } from './utils/moveComment';
import { passMoveFen } from './utils/threatPosition';
import { isDrillSuccess, judgeCompletedDrillAttempt, judgeDrillAttempt, orderDrillMoments } from './utils/mistakeDrill';
import type { XqfRecord } from './utils/xqf';
import { PIECE_STYLE_DESCRIPTIONS, type PieceStyle } from './utils/pieceStyle';
import { BoardLookContext } from './components/Board/boardLookContext';
import { boardLookFrom, type BoardLook } from './utils/boardLook';
import { useGameClock } from './hooks/useGameClock';
import { formatPgnTimeControl, parseTimeControl } from './utils/timeControl';
import { formatRecordText } from './utils/recordText';
import { useCloudBook } from './hooks/useCloudBook';
import { useCloudRule } from './hooks/useCloudRule';
import { useCloudPv } from './hooks/useCloudPv';
import { CLOUD_BOOK_SITE_NAME} from './utils/cloudBook';
import {
  NOTATION_STYLES,
  NOTATION_STYLE_DESCRIPTIONS,
  NOTATION_STYLE_LABELS,
  boardBeforeRecord,
  formatLineInStyle,
  formatLineTokensInStyle,
  formatMoveInStyle,
  type XiangqiNotationStyle
} from './utils/xiangqiNotation';
import { getMovePhaseForRecord, plyOffsetFromRootFen } from './utils/gamePhase';
import { PREFERENCES_STORAGE_KEY } from './utils/storageKeys';
import {
  clearStoredPreferences,
  normalizeStoredPreferencesValue,
  readStoredPreferences,
  writeStoredPreferences,
  type AnalysisEngineMode,
  type AssistMode,
  type DeepSearchMode,
  type PvLineCount,
  type StoredPreferences,
  type ThemeChoice
} from './utils/preferences';
import { applyTheme } from './utils/theme';
import { createBoardArrowSelector, type BoardArrow, type BoardSquare } from './utils/boardArrows';
import { readDirectImport } from './utils/directImport';
import {
  createRepetitionAnalyzer,
  shouldReportRepetition
} from './utils/repetition';
import {
  describeCaptureFree,
  readCaptureFreePlies
} from './utils/captureFreeRule';
import {
  formatAnalysisActivity,
  isAnalysisActivityStalled,
  resolveAnalysisActivity
} from './utils/analysisActivity';
import { describeShareLinkFailure, shareLinkHeadline, type ShareLinkFailure } from './utils/shareLinkNotice';
import { DeferredCommandPalette as CommandPaletteModal } from './components/DeferredDialogs';
import type { Command } from './utils/commandPalette';
import { SAVE_STUDY_ARIA_KEYSHORTCUTS, saveStudyShortcutLabel } from './utils/commandPalette';
import {
  extractUciMoveLine,
  hasTooManyUciMoves,
  isMoveImportTextTooLarge,
  MAX_MOVE_IMPORT_TEXT_LENGTH
  } from './utils/moveImport';
import {
  detectDeviceProfile,
  detectDeviceScreen,
  detectSimdSupport,
  detectThreadSupport,
  hashChoicesForTier,
  resolveDeepDiveBudget,
  resolveEngineBootConfig,
  resolveLiveAnalysisPolicy,
  resolveReviewPolicy,
  threadChoicesForProfile
} from './utils/analysisProfile';
import {
  classifyMoveQualityForEval,
  summarizeAccuracyByPhase,
  computeReviewArtifacts,
  describeReviewEngineSummary,
  formatAverageCentipawnLoss,
  formatWinPercentLoss,
  getEvalLossForMove,
  formatReviewCount,
  getReviewSideForRecord,
  type ReviewKeyMoment,
  makeReviewLineSignature,
  makeReviewLineSignatureFromMoves,
  remapReviewSummaryToLine,
  type ReviewEngineSummary,
  type ReviewMoveQuality,
  rebuildSummaryFromAnnotations,
  reviewSideFromStartFen,
  selectRevisitNodes,
  nextCriticalSwing } from './utils/review';
import {
  WORKER_SAFE_MAX_DEPTH,
  buildAiGoCommand,
  chooseAiMoveFromPv,
  getAiSearchConfig,
  type AiStrength
} from './utils/aiOpponent';
import { nodeLabel } from './utils/moveBreadcrumb';
import { TopBar } from './components/shell/TopBar';
import { MobileTabBar } from './components/shell/MobileTabBar';
import { BottomBar } from './components/shell/BottomBar';
import { NoticeStack } from './components/shell/NoticeStack';
import { RightPanel } from './components/shell/RightPanel';
import { MobileAnalysisNav } from './components/shell/MobileAnalysisNav';
import { BoardStage } from './components/shell/BoardStage';
import { LeftPanel } from './components/shell/LeftPanel';

/**
 * The app's single mobile breakpoint, shared with the CSS mobile queries. Short
 * coarse-pointer screens up to 960px (landscape phones) also count as mobile.
 */
const MOBILE_LAYOUT_QUERY = '(max-width: 900px), (max-width: 960px) and (max-height: 500px) and (pointer: coarse)';
const NO_OPENING_CANDIDATES: readonly { move: string }[] = [];


function clearToastTimer(timer: { current: number | null }) {
  if (timer.current !== null) window.clearTimeout(timer.current);
  timer.current = null;
}

const AI_SPEED_MS: Record<Exclude<AiSpeed, 'step'>, number> = {
  slow: 1500,
  normal: 800,
  fast: 150,
};
/** index.html's own title, which the tab returns to between prompts. */
const DOCUMENT_TITLE = 'Web Xiangqi | Pikafish Analysis Board';
const FILE_LABELS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] as const;
const DEFAULT_LEFT_PANEL_WIDTH = DEFAULT_PANEL_WIDTH;
/** Saved mistakes asked in one sitting, at most. */
const PUZZLE_SESSION_SIZE = 10;
const DEFAULT_RIGHT_PANEL_WIDTH = DEFAULT_PANEL_WIDTH;
/**
 * Palette labels spelled out: "中文" alone is opaque in a palette row and did not
 * match a search for "chinese".
 */
const NOTATION_PALETTE_LABELS: Record<XiangqiNotationStyle, string> = {
  uci: 'Write moves in coordinates (UCI)',
  wxf: 'Write moves in WXF letters',
  chinese: 'Write moves in Chinese (\u4e2d\u6587)',
};

/**
 * Extra search words; the in-use style's description says "in use" instead, so these
 * keep it findable.
 */
const NOTATION_STYLE_KEYWORDS: Record<XiangqiNotationStyle, string[]> = {
  uci: ['coordinates', 'engine', 'h2e2', 'uci', 'algebraic'],
  wxf: ['letters', 'wxf', 'federation', 'english', 'c2=5'],
  chinese: ['chinese', 'characters', 'hanzi', '\u4e2d\u6587', '\u70ae\u4e8c\u5e73\u4e94'],
};

/**
 * One line about the picked-up piece in coach mode, naming the restrictions the
 * rules engine enforces on it.
 */
const PIECE_MOVE_HINTS: Record<PieceCode, string> = {
  K: 'General: palace steps; open-file capture',
  A: 'Advisor: diagonal inside palace',
  B: 'Elephant: 2 diagonal; eye can block; no river',
  N: 'Horse: L move; leg can block',
  R: 'Chariot: straight lines, no blockers',
  C: 'Cannon: straight; capture over 1 screen',
  P: 'Soldier: forward; sideways after crossing river',
  k: 'General: palace steps; open-file capture',
  a: 'Advisor: diagonal inside palace',
  b: 'Elephant: 2 diagonal; eye can block; no river',
  n: 'Horse: L move; leg can block',
  r: 'Chariot: straight lines, no blockers',
  c: 'Cannon: straight; capture over 1 screen',
  p: 'Soldier: forward; sideways after crossing river',
};




function isGameMode(value: unknown): value is GameMode {
  return value === 'PvP' || value === 'PvAI-Black' || value === 'PvAI-Red' || value === 'AIvAI';
}

function isAiGameModeValue(mode: GameMode) {
  return mode !== 'PvP';
}

/**
 * The workspace a newly started game belongs in, or null to leave it alone. AI games
 * take Play; a local game leaves Play only if the app put the reader there.
 */
function workspaceForNewGame(nextMode: GameMode, previousMode: GameMode): WorkspaceMode | null {
  if (isAiGameModeValue(nextMode)) return 'play';
  return isAiGameModeValue(previousMode) ? 'analysis' : null;
}

/** Board orientation facing the human player; null when there is no single human side. */
function orientationForHuman(mode: GameMode): BoardOrientation | null {
  if (mode === 'PvAI-Black') return 'red';
  if (mode === 'PvAI-Red') return 'black';
  return null;
}




type ReviewController = {
  active: boolean;
  phase: ReviewPhase;
  baseQueue: string[];
  revisitQueue: string[];
  provisionalEvals: Map<string, number>;
  provisionalKinds: Map<string, EvaluationScoreKind | undefined>;
  criticalDecisionSwings: Map<string, number>;
  recommendations: Map<string, Pick<MoveRecord, 'bestMove' | 'bestLine'>>;
  completed: number;
  total: number;
  currentNodeId: string | null;
};

function createReviewController(): ReviewController {
  return {
    active: false,
    phase: 'base',
    baseQueue: [],
    revisitQueue: [],
    provisionalEvals: new Map(),
    provisionalKinds: new Map(),
    criticalDecisionSwings: new Map(),
    recommendations: new Map(),
    completed: 0,
    total: 0,
    currentNodeId: null,
  };
}



function logDiagnosticWarning(message: string, ...details: unknown[]) {
  if (import.meta.env.DEV) {
    console.warn(message, ...details);
  }
}

function logDiagnosticError(message: string, ...details: unknown[]) {
  if (import.meta.env.DEV) {
    console.error(message, ...details);
  }
}

const HINT_GO_CMD = 'go depth 14 movetime 900';

function getQualityArrowColor(quality: ReviewMoveQuality) {
  switch (quality) {
    case 'best':
      return '#22c55e';
    case 'good':
      return '#4ade80';
    case 'inaccuracy':
      return '#facc15';
    case 'mistake':
      return '#f97316';
    case 'blunder':
      return '#ef4444';
  }
}

function formatSquare(square: BoardSquare | null) {
  if (!square) return '';
  return `${FILE_LABELS[square.file]}${square.rank}`;
}


const AUTO_SAVE_DEBOUNCE_MS = 600;

function App() {
  const [newGameForm] = useState(createNewGameForm);
  const { pendingGameMode: setPendingGameMode, fenInput: setFenInput, fenError: setFenError,
    directImportBusy: setDirectImportBusy, moveLineFileDragActive: setMoveLineFileDragActive,
    moveLineInput: setMoveLineInput, moveLineFileName: setMoveLineFileName,
    moveLineFileUndo: setMoveLineFileUndo, moveLineError: setMoveLineError } = newGameForm.setters;
  const newGameInitialFocus = useRef<'default' | 'import'>('default');
  const storedPreferences = useMemo(() => readStoredPreferences(), []);
  // Deep enough that the tier's ceiling and move-time budget bound the search, not this
  // preference. Uses the screen, not the window, so a small window is not a weak machine.
  const [defaultSearchDepth] = useState(() => detectDeviceScreen().width <= 900 ? 14 : 22);
  const initialSoundEnabled = storedPreferences.soundEnabled ?? true;
  const initialAiSpeed = storedPreferences.aiSpeed ?? 'normal';
  const [guideDismissed, setGuideDismissed] = useState(() => readStorage(BEGINNER_GUIDE_STORAGE_KEY) === 'true');
  const [gameMode, setGameMode] = useState<GameMode>('PvP');
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('analysis');
  const [engineRequested, setEngineRequested] = useAnalysisActivation();
  const startEngineAnalysis = useCallback(() => {
    setEngineRequested(true);
    setWorkspaceMode('analysis');
  }, [setEngineRequested]);
  const [assistMode, setAssistMode] = useState<AssistMode>(storedPreferences.assistMode ?? 'coach');
  const [leftWidth, setLeftWidth] = useState(() => initialPanelWidth(DEFAULT_LEFT_PANEL_WIDTH));
  const [rightWidth, setRightWidth] = useState(() => initialPanelWidth(DEFAULT_RIGHT_PANEL_WIDTH));
  const [topPanelOpen, setTopPanelOpen] = useState(true);
  const [bottomPanelOpen, setBottomPanelOpen] = useState(true);
  const [analysisTab, setAnalysisTab] = useState<'tree' | 'review' | 'engine'>('tree');
  const [mobileView, setMobileView] = useState<'board' | 'analysis'>('board');
  const showMobileBoard = useCallback(() => setMobileView('board'), []);
  const [mobileAnalysisTab, setMobileAnalysisTab] = useState<'moves' | 'review' | 'engine' | 'graph' | 'library' | 'train'>('moves');
  const [showArrows, setShowArrows] = useState(storedPreferences.showArrows ?? true);
  const [userHighlights, setUserHighlights] = useState<BoardSquare[]>([]);
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const [showMobileBoardActionMenu, setShowMobileBoardActionMenu] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showNewGameMenu, setShowNewGameMenu] = useState(false);
  const [showBoardEditor, setShowBoardEditor] = useState(false);
  const [showRuleLessons, setShowRuleLessons] = useState(false);
  const [practiceStudy, setPracticeStudy] = useState<SavedGame | null>(null);
  const [libraryWritePending, setLibraryWritePending] = useState(false);
  const libraryWritePendingRef = useRef(false);
  const [loadedSavedStudy, setLoadedSavedStudy] = useState<SavedGame | null>(null);
  const [lastSaveWasUpdate, setLastSaveWasUpdate] = useState(false);
  /**
   * Mode for a hand-built position, decided when the editor opens so the New Game menu
   * need not stay open behind it. Null (opened from the palette) uses the current mode.
   */
  const [editorGameMode, setEditorGameMode] = useState<GameMode | null>(null);
  /**
   * Board the editor opens on when it is not the current one ("fix this position"
   * from a refused FEN).
   */
  const [editorSeed, setEditorSeed] = useState<{ board: BoardState; sideToMove: Side } | null>(null);
  const mobileMoreActionsButtonRef = useRef<HTMLButtonElement | null>(null);
  const mobileActionMenuInitialFocus = useRef<'first' | 'last'>('first');

  const newGameDialogRef = useRef<HTMLDivElement | null>(null);
  const [aiStrength, setAiStrength] = useState<AiStrength>(storedPreferences.aiStrength ?? 2);
  const [leftPanelTab, setLeftPanelTab] = useState<'graph' | 'library' | 'train'>('graph');
  // Keep search choices and revealed pages while the library unmounts. A ref
  // avoids rerendering the board on each keystroke; a fresh page starts clear.
  const libraryViewState = useRef<LibraryViewState | undefined>(undefined);
  const rememberLibraryViewState = useCallback((filters: LibraryViewState) => { libraryViewState.current = filters; }, []);
  const [librarySearchRequest, setLibrarySearchRequest] = useState<LibrarySearchFocusRequest>();
  const handleLibrarySearchFocused = useCallback((request: LibrarySearchFocusRequest) => {
    setLibrarySearchRequest(current => current === request ? undefined : current);
  }, []);
  const [graphLoadSweepToken, setGraphLoadSweepToken] = useState(0);
  const [orientation, setOrientation] = useState<BoardOrientation>(storedPreferences.orientation ?? 'red');
  const [localeChoice, setLocaleChoice] = useState<Locale | undefined>(storedPreferences.locale);
  const locale = localeChoice ?? detectLocale(typeof navigator === 'undefined' ? [] : navigator.languages);
  const i18n = useLocaleCatalogue(locale);
  const { t } = i18n;
  useEffect(() => {
    document.documentElement.lang = i18n.locale;
  }, [i18n.locale]);
  const [themeChoice, setThemeChoice] = useState<ThemeChoice | undefined>(storedPreferences.theme);
  useEffect(() => applyTheme(themeChoice), [themeChoice]);
  // Chinese readers default to Chinese notation.
  const defaultNotationStyle: XiangqiNotationStyle = locale.startsWith('zh') ? 'chinese' : 'wxf';
  const [notationStyle, setNotationStyle] = useState<XiangqiNotationStyle>(
    storedPreferences.notationStyle ?? defaultNotationStyle
  );
  const [uiDensity, setUiDensity] = useState<'comfortable' | 'compact'>(storedPreferences.uiDensity ?? 'compact');
  const [pieceStyle, setPieceStyle] = useState<PieceStyle>(storedPreferences.pieceStyle ?? 'traditional');
  const [boardLook, setBoardLookState] = useState<BoardLook>(() => boardLookFrom(storedPreferences));
  const setBoardLook = useCallback((change: Partial<BoardLook>) => setBoardLookState((look) => ({ ...look, ...change })), []);
  /** The New Game dialog's clock: 'none' or PGN form. */
  const [timeControlChoice, setTimeControlChoice] = useState(storedPreferences.timeControl ?? 'none');
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window === 'undefined' ? 1280 : window.innerWidth,
    height: typeof window === 'undefined' ? 800 : window.innerHeight,
  }));
  const [isPageVisible, setIsPageVisible] = useState(() => (
    typeof document === 'undefined' ? true : !document.hidden
  ));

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
  const [engineRestartToken, setEngineRestartToken] = useState(0);
  // State, not just the stage ref, so the button can re-render to "Stop".
  const [deepDiveActive, setDeepDiveActiveState] = useState(false);
  /**
   * Ref mirror for the visibility handler, written by the setter so it is never a commit
   * behind.
   */
  const deepDiveActiveRef = useRef(false);
  const setDeepDiveActive = useCallback((next: boolean) => {
    deepDiveActiveRef.current = next;
    setDeepDiveActiveState(next);
  }, []);
  /**
   * Bounded by default. Infinite keeps searching this position until stopped or the
   * position changes; navigation cancels it like any other search.
   */
  const [deepSearchMode, setDeepSearchMode] = useState<DeepSearchMode>(storedPreferences.deepSearchMode ?? 'bounded');
  /** Off until asked: the cloud book sends the position to chessdb.cn. */
  const [cloudBookEnabled, setCloudBookEnabled] = useState(storedPreferences.cloudBookEnabled ?? false);
  /**
   * Whether the board shows the opponent's threat instead of the position's analysis.
   * State, since it drives the button, the panel and the live analysis gate.
   */
  const [threatActive, setThreatActive] = useState(false);
  const [candidatePickerOpen, setCandidatePickerOpen] = useState(false);
  const [candidateSearch, setCandidateSearch] = useState<CandidateSearch | null>(null);
  const candidateRunRef = useRef(0);
  const candidateActiveKeyRef = useRef('');
  const candidateRequestKeyRef = useRef('');
  const candidateButtonRef = useRef<HTMLButtonElement>(null);
  /** The engine's suggested move for the human; cleared on every position change. */
  const [hintMove, setHintMove] = useState<string | null>(null);
  const [hintPending, setHintPending] = useState(false);
  const [hintUnavailable, setHintUnavailable] = useState(false);
  const [engineSafetyBootLevel, setEngineSafetyBootLevel] = useState(0);
  const [engineNotice, setEngineNotice] = useState<EngineNotice>(null);
  const [spotlightPvIndex, setSpotlightPvIndex] = useState<number | null>(null);
  const [shareLinkNotice, setShareLinkNotice] = useState<ShareLinkNotice>(null);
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
    setLocaleChoice(preferences.locale);
    setThemeChoice(preferences.theme);
    setNotationStyle(preferences.notationStyle ?? (detectLocale(navigator.languages).startsWith('zh') ? 'chinese' : 'wxf'));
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
      aiSpeed,
      notationStyle,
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
    analysisEngineMode,
    assistMode,
    engineHashMB,
    enginePvLineCount,
    engineThreads,
    notationStyle,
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

  const [paused, setPaused] = useState(false);
  const [aiMoveError, setAiMoveError] = useState<string | null>(null);
  const pausedRef = useRef(false);
  const stepPendingRef = useRef(false);

  const resume = useCallback(() => {
    pausedRef.current = false;
    setPaused(false);
    setAiMoveError(null);
    stepPendingRef.current = false;
  }, []);

  const step = useCallback(() => {
    // Step mode: allow exactly one AI move, then re-pause.
    stepPendingRef.current = true;
    pausedRef.current = false;
    setPaused(false);
    setAiMoveError(null);
  }, []);

  const pauseAiWithMoveError = useCallback((message: string) => {
    stepPendingRef.current = false;
    pausedRef.current = true;
    setPaused(true);
    setAiMoveError(message);
  }, []);

  const {
    board,
    selected,
    validTargets,
    moveHistory,
    currentMoveIndex,
    currentNodeId,
    rootNodeId,
    gameIdentity,
    gameMetadata,
    setGameMetadata,
    moveCapacityError,
    dismissMoveCapacityError,
    treeNodes,
    moveStructure,
    activeLineNodeIds,
    currentFen,
    rootFen,
    inCheck,
    gameResult,
    setGameResult,
    onSquareClick,
    resetBoard,
    loadMoves,
    loadMoveTree,
    validateMoveTree,
    validateMoveSequence,
    loadFen,
    sideToMove,
    applyUciMove,
    applyUciMoveAtNode,
    applyUciLineAtNode,
    keepUciLineAtNode,
    setCurrentNodeEval,
    restoreRecordedResult,
    setNodeRecordedResult,
    setNodeComment,
    setNodeGlyphs,
    setNodeComments,
    setNodeReviewDataBulk,
    clearReviewData,
    getNodeFen,
    getNodeMoves,
    jumpToMove,
    jumpToNode,
    deleteNode,
    pinActiveStudyLine,
    unpinMainLine,
    openStudyMainLine,
    captureTreeSnapshot,
    restoreDeletedSubtree,
  } = useXiangqi();

  const viewportWidth = viewportSize.width;
  /**
   * Mobile layout from the same media query as the CSS, so markup and stylesheet switch
   * in the same frame (a debounced width left the board collapsed mid-resize).
   */
  const [isMobile, setIsMobile] = useState(() => (
    typeof window === 'undefined' || typeof window.matchMedia !== 'function'
      ? false
      : window.matchMedia(MOBILE_LAYOUT_QUERY).matches
  ));
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(MOBILE_LAYOUT_QUERY);
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    setIsMobile(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  // Re-scale panels to the window while they are still at the auto-picked width; leave
  // widths the reader has changed alone.
  const autoLeftWidthRef = useRef(leftWidth);
  const autoRightWidthRef = useRef(rightWidth);
  useEffect(() => {
    const nextLeft = initialPanelWidth(DEFAULT_LEFT_PANEL_WIDTH);
    const nextRight = initialPanelWidth(DEFAULT_RIGHT_PANEL_WIDTH);
    if (leftWidth === autoLeftWidthRef.current && leftWidth !== nextLeft) {
      autoLeftWidthRef.current = nextLeft;
      setLeftWidth(nextLeft);
    }
    if (rightWidth === autoRightWidthRef.current && rightWidth !== nextRight) {
      autoRightWidthRef.current = nextRight;
      setRightWidth(nextRight);
    }
  }, [viewportWidth, leftWidth, rightWidth]);
  const currentLineMoves = useMemo(() => {
    return activeLineNodeIds
      .slice(0, currentMoveIndex + 1)
      .map((nodeId) => moveStructure[nodeId]?.record?.uci)
      .filter((uci): uci is string => Boolean(uci));
  }, [activeLineNodeIds, currentMoveIndex, moveStructure]);
  const hasMoveTreeMoves = useMemo(() => (
    Boolean(moveStructure[rootNodeId]?.childrenIds.some((childId) => moveStructure[childId]?.record))
  ), [rootNodeId, moveStructure]);
  const hasStudyBranches = useMemo(() => (
    Object.values(moveStructure).some((node) => node.childrenIds.length > 1)
  ), [moveStructure]);
  /** A note or saved analysis forces tree storage: a plain line of moves cannot carry it. */
  const hasAnnotatedStudyMoves = useMemo(() => (
    Object.values(treeNodes).some((node) => Boolean(node.record?.nags?.length || node.record?.recordedResult || node.record?.comment || node.record?.analysis || node.record?.persistEvaluation))
  ), [treeNodes]);
  const currentPositionCommand = useMemo(() => {
    return makeEnginePositionCommand(rootFen, currentLineMoves);
  }, [currentLineMoves, rootFen]);
  const isAiMode = gameMode !== 'PvP';
  const engineEnabled = workspaceMode === 'analysis' && engineRequested;
  const aiPlayActive = workspaceMode === 'play' && isAiMode;
  const isAiTurn =
    aiPlayActive &&
    (gameMode === 'AIvAI' ||
      (gameMode === 'PvAI-Black' && sideToMove === 'b') ||
      (gameMode === 'PvAI-Red' && sideToMove === 'w'));
  const engineRequired = engineEnabled || aiPlayActive;
  // Playing against the computer (not watching two engines): the left column becomes the
  // game card.
  const focusedPlay = aiPlayActive && gameMode !== 'AIvAI';
  const playerSide: 'red' | 'black' = gameMode === 'PvAI-Red' ? 'black' : 'red';
  const studyControlsDisabled = isAiTurn && !paused;

  // Clocks for a game started with a time control (New Game dialog); see useGameClock.
  const gameClock = useGameClock({
    gameIdentity,
    currentNodeId,
    moveStructure,
    sideToMove,
    playing: workspaceMode === 'play' && isPageVisible && !paused,
    gameOver: Boolean(gameResult),
    // Both are read through refs, so they need not be stable.
    onStart: (control) => {
      // A clocked game is played, even two people on one board, so it opens in Play.
      setWorkspaceMode('play');
      setGameMetadata((metadata) => ({ ...metadata, timeControl: formatPgnTimeControl(control) }));
    },
    onFlag: (loser, nodeId) => {
      const winner = loser === 'w' ? 'black-wins' : 'red-wins';
      setGameResult(winner);
      setNodeRecordedResult(nodeId, winner);
      setGameMetadata((metadata) => ({ ...metadata, termination: 'time forfeit' }));
    },
  });
  const { armForNewGame, fitAiDelay: fitClockAiDelay, fitAiSearch: fitClockAiSearch } = gameClock;

  const {
    status: reviewStatus,
    progress: reviewProgress,
    completedSteps: reviewCompletedSteps,
    totalSteps: reviewTotalSteps,
    summary: reviewSummary,
    error: reviewError,
    startReview,
    updateReviewProgress,
    completeReview,
    hydrateReview,
    cancelReview,
    resetReview,
  } = useGameReview();
  /**
   * The line a finished review describes, by node id. The review survives line changes
   * while those nodes exist, and is saved only with that line.
   */
  const [reviewedLineNodeIds, setReviewedLineNodeIds] = useState<string[]>([]);
  const completedReviewSummaryLabel = useMemo(() => {
    if (!reviewSummary) return '';
    return [
      `Review summary: ${reviewSummary.accuracy}% accuracy`,
      typeof reviewSummary.averageCentipawnLoss === 'number' ? `average centipawn loss ${formatAverageCentipawnLoss(reviewSummary.averageCentipawnLoss)}` : '',
      typeof reviewSummary.redAccuracy === 'number' ? `Red ${reviewSummary.redAccuracy}% accuracy` : '',
      typeof reviewSummary.blackAccuracy === 'number' ? `Black ${reviewSummary.blackAccuracy}% accuracy` : '',
      formatReviewCount(reviewSummary.blunderCount, 'blunder'),
      formatReviewCount(reviewSummary.mistakeCount, 'mistake'),
      formatReviewCount(reviewSummary.inaccuracyCount, 'inaccuracy', 'inaccuracies'),
      `Engine: ${describeReviewEngineSummary(reviewSummary.engine)}`,
    ].filter(Boolean).join(', ');
  }, [reviewSummary]);

  const applyBestMoveRef = useRef(false);
  /**
   * Grades a drill attempt once live analysis evaluates the reached position. Written each
   * render; read later from the engine's bestmove callback.
   */
  const drillJudgeRef = useRef<(evalScore: number | null, hasExactEvaluation: boolean) => void>(() => {});
  const analysisStageRef = useRef<'idle' | 'primary-pending' | 'primary-complete' | 'deepen-pending' | 'deep-pending' | 'deep-complete' | 'settled'>('idle');
  const analysisDeepenTimerRef = useRef<number | null>(null);
  const activeAnalysisRequestRef = useRef('');
  const currentAnalysisRequestKeyRef = useRef('');
  const hasCurrentDeepResult = useCallback(() => analysisStageRef.current === 'deep-complete'
    && activeAnalysisRequestRef.current === currentAnalysisRequestKeyRef.current, []);
  const currentMultiPvRef = useRef(1);
  const currentShowWdlRef = useRef(false);
  const reviewControllerRef = useRef<ReviewController>(createReviewController());
  const reviewLineSignatureRef = useRef('');
  const engineRecoveryTimestampsRef = useRef<number[]>([]);

  const restartEngine = useCallback(() => {
    setEngineRestartToken((value) => value + 1);
  }, []);

  const deviceProfile = useMemo(() => detectDeviceProfile(), []);
  // Cache the engine's network ahead of the first Analyze on fast, unmetered links.
  useEnginePrefetch(!engineRequired, deviceProfile.mobileLike);

  // Threads need cross-origin isolation: dev sends COOP/COEP, GitHub Pages does not.
  const engineCapabilities = useMemo(
    () => ({ allowSIMD: detectSimdSupport(), allowThreads: detectThreadSupport() }),
    []
  );

  const baseEngineBootConfig = useMemo(
    () => resolveEngineBootConfig(deviceProfile, { ...engineCapabilities, hashMB: engineHashMB, threads: engineThreads }),
    [deviceProfile, engineCapabilities, engineHashMB, engineThreads]
  );

  const engineBootConfig = useMemo(() => {
    if (engineSafetyBootLevel < 1) return baseEngineBootConfig;
    return resolveEngineBootConfig(deviceProfile, {
      ...engineCapabilities,
      hashMB: engineHashMB,
      threads: engineThreads,
      saferBoot: true,
    });
  }, [baseEngineBootConfig, deviceProfile, engineCapabilities, engineHashMB, engineSafetyBootLevel, engineThreads]);

  // Explain single-threaded runs: GitHub Pages lacks the COOP/COEP headers that
  // SharedArrayBuffer needs.
  const engineCoreDetail = useMemo(() => {
    const size = `${engineBootConfig.hashMB}MB hash`;
    if (engineBootConfig.saferBoot) {
      return `Running ${engineBootConfig.variant} on one thread with ${size}, after the engine failed to start.`;
    }
    if (!engineCapabilities.allowThreads) {
      return (
        `Running ${engineBootConfig.variant} on one thread with ${size}. ` +
        `A multi-threaded search needs SharedArrayBuffer, which a browser only grants a ` +
        `cross-origin isolated page, and this one is not served with the COOP and COEP ` +
        `headers that would make it so. The search is correct, just slower.`
      );
    }
    return `Running ${engineBootConfig.variant} on ${engineBootConfig.threads} thread${engineBootConfig.threads === 1 ? '' : 's'} with ${size}.`;
  }, [engineBootConfig, engineCapabilities]);

  const engineDetailEnabled = engineEnabled && analysisTab === 'engine' && !isAiTurn && reviewStatus !== 'running';
  const analysisMultiPv = engineDetailEnabled ? enginePvLineCount : 1;
  const analysisWdlEnabled = engineDetailEnabled;
  const liveAnalysisPolicy = useMemo(() => resolveLiveAnalysisPolicy({
    tier: engineBootConfig.tier,
    mode: analysisEngineMode,
    searchDepth,
    detailEnabled: engineDetailEnabled,
  }), [analysisEngineMode, engineBootConfig.tier, engineDetailEnabled, searchDepth]);

  const reviewPolicy = useMemo(() => resolveReviewPolicy(deviceProfile), [deviceProfile]);
  const reviewEngineSummary = useMemo<ReviewEngineSummary>(() => ({
    tier: reviewPolicy.tier,
    baseDepth: reviewPolicy.base.depth,
    baseMoveTimeMs: reviewPolicy.base.moveTimeMs,
    ...(reviewPolicy.revisit
      ? {
          revisitDepth: reviewPolicy.revisit.depth,
          revisitMoveTimeMs: reviewPolicy.revisit.moveTimeMs,
        }
      : {}),
  }), [reviewPolicy]);
  const analysisRequestKey = useMemo(
    () => `${currentPositionCommand}::mode:${analysisEngineMode}::policy:${liveAnalysisPolicy.signature}::detail:${engineDetailEnabled ? 'detail' : 'compact'}::multipv:${analysisMultiPv}`,
    [analysisEngineMode, analysisMultiPv, currentPositionCommand, engineDetailEnabled, liveAnalysisPolicy.signature]
  );
  currentAnalysisRequestKeyRef.current = analysisRequestKey;
  const candidateActive = candidateSearch?.requestKey === analysisRequestKey;
  const retainCandidateInBackground = Boolean(candidateActive && (candidateSearch?.completed || candidateSearch?.backgroundAllowed));

  const clearAnalysisDeepenTimer = useCallback(() => {
    if (analysisDeepenTimerRef.current !== null) {
      window.clearTimeout(analysisDeepenTimerRef.current);
      analysisDeepenTimerRef.current = null;
    }
  }, []);

  const resetReviewController = useCallback(() => {
    reviewControllerRef.current = createReviewController();
  }, []);

  const getEffectiveNodeEval = useCallback((nodeId: string | null) => {
    if (!nodeId) return undefined;
    const provisional = reviewControllerRef.current.provisionalEvals.get(nodeId);
    if (typeof provisional === 'number') {
      return provisional;
    }
    return treeNodes[nodeId]?.record?.evalScore;
  }, [treeNodes]);

  const finalizeReview = useCallback(() => {
    const controller = reviewControllerRef.current;
    // Keep all in-flight results private until the entire line is reviewed.
    // Cancel/error must not leave mixed-depth scores or erase study annotations.
    const reviewedTree = { ...treeNodes };
    for (const nodeId of activeLineNodeIds) {
      const node = treeNodes[nodeId];
      if (node?.record) reviewedTree[nodeId] = { ...node, record: {
        ...node.record,
        evalScoreKind: controller.provisionalKinds.get(nodeId),
        bestMove: controller.recommendations.get(nodeId)?.bestMove,
        bestLine: controller.recommendations.get(nodeId)?.bestLine,
      } };
    }
    const reviewedAt = Date.now();
    const { summary, annotations } = computeReviewArtifacts(
      activeLineNodeIds,
      reviewedTree,
      controller.provisionalEvals,
      reviewedAt,
      reviewEngineSummary,
      controller.provisionalKinds,
    );
    setNodeReviewDataBulk(annotations, { replaceRecommendations: true });
    resetReviewController();
    completeReview(summary);
    setReviewedLineNodeIds(activeLineNodeIds);
    setAnalysisTab('review');
    setMobileAnalysisTab('review');
  }, [activeLineNodeIds, completeReview, resetReviewController, reviewEngineSummary, setNodeReviewDataBulk, treeNodes]);

  const handleEngineWorkerError = useCallback((message: string) => {
    const now = Date.now();
    engineRecoveryTimestampsRef.current = [
      ...engineRecoveryTimestampsRef.current.filter((timestamp) => now - timestamp < 15000),
      now,
    ];

    applyBestMoveRef.current = false;
    activeAnalysisRequestRef.current = '';
    analysisStageRef.current = 'idle';
    clearAnalysisDeepenTimer();

    if (reviewControllerRef.current.active) {
      resetReviewController();
      cancelReview();
    }

    if (engineRecoveryTimestampsRef.current.length > 3) {
      logDiagnosticError('Pikafish worker crashed repeatedly; automatic restart suppressed.', message);
      setEngineNotice({ tone: 'danger', text: 'Engine paused after crashes' });
      return;
    }

    setEngineNotice({ tone: 'warning', text: 'Recovering engine' });
    if (workspaceMode === 'analysis') {
      setAnalysisEngineMode('stable');
    }
    if (engineRecoveryTimestampsRef.current.length >= 2) {
      setEngineSafetyBootLevel(1);
    }

    restartEngine();
  }, [cancelReview, clearAnalysisDeepenTimer, resetReviewController, restartEngine, workspaceMode]);

  const engineBootKey = `${engineRestartToken}:${engineBootConfig.variant}:${engineBootConfig.allowSIMD}:${engineBootConfig.threads}:${engineBootConfig.hashMB}`;
  useEffect(() => {
    // A replacement worker cannot finish its predecessor's review search; drop provisional
    // work or the review waits forever.
    if (!reviewControllerRef.current.active) return;
    reviewLineSignatureRef.current = '';
    resetReviewController();
    cancelReview('Review stopped because the engine restarted. Existing scores were kept. Try reviewing again.');
  }, [engineBootKey, cancelReview, resetReviewController]);

  const reportEngineWorkerError = useEngineErrorRecovery(
    handleEngineWorkerError,
    engineRequired,
    engineBootKey,
  );

  const {
    isReady,
    readySessionId,
    engineName,
    isSearching,
    isSearchQueued,
    variant: engineVariant,
    stopSearch,
    getActiveSearchTag,
    queueSearch,
    clearQueuedSearch,
    clearPvLines,
    trimPvLines,
    clearWdl,
    setOption,
    telemetry,
    recommendations,
    getLatestPvLines,
    assetProgress,
  } = useEngine({
    enabled: engineRequired,
    restartToken: engineRestartToken,
    variant: engineBootConfig.variant,
    allowSIMD: engineBootConfig.allowSIMD,
    threads: engineBootConfig.threads,
    hashMB: engineBootConfig.hashMB,
    captureInfoLines: assistMode === 'pro' && analysisTab === 'engine',
    onWorkerError: reportEngineWorkerError,
    onBestMove: (uci, score, searchTag, completedPvLines, hasEvaluation, hasExactEvaluation, scoreKind) => {
      const reviewTag = parseReviewTag(searchTag);
      if (reviewTag && reviewControllerRef.current.active) {
        const controller = reviewControllerRef.current;
        if (controller.currentNodeId !== reviewTag.nodeId) {
          return;
        }
        // Grade only the retained exact reading. The latest PV can be a
        // deeper bound even when the search already supplied an exact score.
        if (!hasExactEvaluation) {
          resetReviewController();
          cancelReview(`Review stopped: the engine returned ${hasEvaluation ? 'only a score bound' : 'no evaluation'}. Existing scores were kept. Try reviewing again.`);
          return;
        }

        controller.currentNodeId = null;
        const normalizedScore = normalizeEvalForFen(score, getNodeFen(reviewTag.nodeId));
        controller.provisionalEvals.set(reviewTag.nodeId, normalizedScore);
        controller.provisionalKinds.set(reviewTag.nodeId, scoreKind);

        // The engine's best move and line for the played child, for the coach hint.
        if (uci) {
          const childNodeId = treeNodes[reviewTag.nodeId]?.childrenIds
            .find(cid => activeLineNodeIds.includes(cid));
          if (childNodeId) controller.recommendations.set(childNodeId, { bestMove: uci, bestLine: completedPvLines[0]?.moves });
        }

        if (reviewTag.phase === 'base' && reviewPolicy.revisit) {
          const record = treeNodes[reviewTag.nodeId]?.record;
          const parentId = treeNodes[reviewTag.nodeId]?.parentId ?? null;
          const parentEval = parentId ? getEffectiveNodeEval(parentId) : undefined;
          if (record && parentId && typeof parentEval === 'number') {
            const side = getReviewSideForRecord(record, Math.max(0, record.ply - 1));
            const swing = getEvalLossForMove(parentEval, normalizedScore, side);
            const recorded = nextCriticalSwing(
              controller.criticalDecisionSwings.get(parentId),
              swing,
              reviewPolicy.revisitThreshold
            );
            if (recorded !== null) controller.criticalDecisionSwings.set(parentId, recorded);
          }
        }

        controller.completed += 1;
        updateReviewProgress(controller.completed, controller.total);
        return;
      }

      const hintTag = parseHintTag(searchTag);
      if (hintTag) {
        setHintPending(false);
        if (hintTag.positionCommand !== currentPositionCommand || !aiPlayActive || isAiTurn || gameResult) return;
        // A search can end with no move or an illegal one; explain rather than fail silently.
        const validHint = Boolean(uci) && validateMoveStr(uci, board, sideToMove).ok;
        setHintMove(validHint ? uci : null);
        setHintUnavailable(!validHint);
        return;
      }

      const aiTag = parseAiTag(searchTag);
      if (aiTag) {
        const shouldApplyAiMove =
          applyBestMoveRef.current &&
          !pausedRef.current &&
          isAiTurn &&
          !gameResult &&
          aiTag.positionCommand === currentPositionCommand;
        applyBestMoveRef.current = false;

        if (shouldApplyAiMove) {
          const choice = chooseAiMoveFromPv({
            fallbackMove: uci || '',
            fallbackScore: score,
            pvLines: completedPvLines,
            searchTag,
            strength: aiTag.strength,
          });
          if (!choice.move) {
            pauseAiWithMoveError('AI move unavailable');
          } else if (applyUciMove(choice.move)) {
            setAiMoveError(null);
          } else {
            pauseAiWithMoveError('AI move rejected');
          }
        }

        if (shouldApplyAiMove && (aiSpeedRef.current === 'step' || stepPendingRef.current)) {
          stepPendingRef.current = false;
          pausedRef.current = true;
          setPaused(true);
        }
        return;
      }

      const candidateTag = parseCandidateTag(searchTag);
      if (candidateTag) {
        if (candidateTag === candidateActiveKeyRef.current && candidateRequestKeyRef.current === currentAnalysisRequestKeyRef.current) {
          setCandidateSearch(previous => previous?.key === candidateTag ? { ...previous, completed: true } : previous);
          setDeepDiveActive(false);
        }
        return;
      }

      const analysisTag = parseAnalysisTag(searchTag);
      if (!analysisTag) {
        applyBestMoveRef.current = false;
        return;
      }
      if (
        analysisTag.requestKey !== activeAnalysisRequestRef.current ||
        analysisTag.requestKey !== currentAnalysisRequestKeyRef.current
      ) {
        return;
      }

      if (hasExactEvaluation && currentMoveIndex >= 0 && reviewStatus !== 'done') {
        setCurrentNodeEval(normalizeEvalForSide(score, sideToMove), scoreKind);
      }
      drillJudgeRef.current(hasEvaluation ? normalizeEvalForSide(score, sideToMove) : null, hasExactEvaluation);

      if (analysisTag.phase === 'deep') setDeepDiveActive(false);

      if (
        analysisTag.phase === 'primary' &&
        liveAnalysisPolicy.deepen &&
        !document.hidden &&
        engineEnabled &&
        !isAiTurn &&
        !reviewControllerRef.current.active &&
        analysisTab === 'engine'
      ) {
        analysisStageRef.current = 'primary-complete';
      } else {
        analysisStageRef.current = analysisTag.phase === 'deep' ? 'deep-complete' : 'settled';
      }
    },
  });

  useEffect(() => {
    if (!readySessionId) return;
    // The replacement starts with UCI defaults even if React never rendered
    // isReady=false. Invalidate old analysis before options/search effects run.
    currentMultiPvRef.current = 1;
    currentShowWdlRef.current = false;
    activeAnalysisRequestRef.current = '';
    analysisStageRef.current = 'idle';
    setDeepDiveActive(false);
  }, [readySessionId, setDeepDiveActive]);

  useEffect(() => {
    if (!isReady) return;
    setEngineNotice(engineSafetyBootLevel > 0
      ? { tone: 'warning', text: 'Safe engine mode' }
      : null
    );
  }, [engineSafetyBootLevel, isReady, readySessionId]);

  const reviewRevisitGoCmd = reviewPolicy.revisit?.goCmd ?? null;
  const aiSearchConfig = useMemo(
    () => getAiSearchConfig(aiStrength, WORKER_SAFE_MAX_DEPTH),
    [aiStrength]
  );
  const canGoBack = currentMoveIndex >= 0;
  const canGoForward = currentMoveIndex < moveHistory.length - 1;
  const goToFirstMove = useCallback(() => {
    jumpToMove(-1);
  }, [jumpToMove]);
  const goToPreviousMove = useCallback(() => {
    jumpToMove(currentMoveIndex - 1);
  }, [currentMoveIndex, jumpToMove]);
  const goToNextMove = useCallback(() => {
    jumpToMove(currentMoveIndex + 1);
  }, [currentMoveIndex, jumpToMove]);
  const goToLatestMove = useCallback(() => {
    jumpToMove(moveHistory.length - 1);
  }, [jumpToMove, moveHistory.length]);
  const viewedPly = Math.max(0, currentMoveIndex + 1);
  const timelinePly = Math.min(viewedPly, moveHistory.length);
  const timelineMoveNoun = moveHistory.length === 1 ? 'move' : 'moves';
  const timelineA11yText = moveHistory.length === 0
    ? 'No moves'
    : timelinePly <= 0
      ? `Start position, 0 of ${moveHistory.length} ${timelineMoveNoun}`
      : `Move ${timelinePly} of ${moveHistory.length} ${timelineMoveNoun}`;
  const timelineCompactText = moveHistory.length === 0
    ? t('watch.noMoves')
    : timelinePly <= 0
      ? t('timeline.start', { total: moveHistory.length })
      : `${timelinePly} / ${moveHistory.length}`;
  const currentLineSignature = useMemo(
    () => makeReviewLineSignature(activeLineNodeIds, moveStructure),
    [activeLineNodeIds, moveStructure]
  );
  const shareNoticePositionKey = useMemo(
    () => `${rootFen}::${currentLineSignature}`,
    [currentLineSignature, rootFen]
  );

  const rightPanelOpen = rightWidth > 0;
  const moveTreeVisible = isMobile
    ? mobileView === 'analysis' && mobileAnalysisTab === 'moves'
    : rightPanelOpen;
  const breadcrumbVisible = moveTreeVisible && analysisTab === 'tree';

  const graphBranchCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    activeLineNodeIds.forEach((nodeId, idx) => {
      const children = moveStructure[nodeId]?.childrenIds.length ?? 0;
      if (children > 1) {
        counts[idx] = children;
      }
    });
    return counts;
  }, [activeLineNodeIds, moveStructure]);

  const rootGraphBranchCount = moveStructure[rootNodeId]?.childrenIds.length ?? 0;
  const leftPanelOpen = leftWidth > 0;
  // Mirror panel visibility so a hidden chart does not re-render on every live score.
  const graphVisible = isMobile
    ? mobileView === 'analysis' && mobileAnalysisTab === 'graph'
    : leftPanelOpen;
  const cloudPanelVisible = isPageVisible && graphVisible && leftPanelTab === 'graph';
  // A person is playing: no book moves, cloud book or library explorer, and nothing sent to
  // the cloud book. Analysis and watching two engines keep them.
  const bookHelpHidden = workspaceMode === 'play' && gameMode !== 'AIvAI';

  // Panel widths go to CSS custom properties before first paint, so the panels do
  // not animate from the 320px fallback on load.
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--left-panel-w', leftWidth + 'px');
  }, [leftWidth]);

  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--right-panel-w', rightWidth + 'px');
  }, [rightWidth]);

  // Enable the width transition (for dragging) only a frame after first paint.
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => {
      document.documentElement.setAttribute('data-panels-ready', '');
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const stopAnalysis = useCallback(() => {
    applyBestMoveRef.current = false;
    activeAnalysisRequestRef.current = '';
    analysisStageRef.current = 'idle';
    clearAnalysisDeepenTimer();
    clearQueuedSearch();
    stopSearch();
  }, [clearAnalysisDeepenTimer, clearQueuedSearch, stopSearch]);

  const pause = useCallback(() => {
    pausedRef.current = true;
    stepPendingRef.current = false;
    setPaused(true);
    // A UCI stop can still return a playable bestmove; revoke permission first.
    if (isAiTurn) stopAnalysis();
  }, [isAiTurn, stopAnalysis]);

  const handleCancelReview = useCallback(() => {
    reviewLineSignatureRef.current = '';
    reviewControllerRef.current.active = false;
    reviewControllerRef.current.currentNodeId = null;
    resetReviewController();
    cancelReview();
    clearQueuedSearch();
    stopSearch();
  }, [cancelReview, clearQueuedSearch, resetReviewController, stopSearch]);

  const clearCompletedReview = useCallback(() => {
    reviewLineSignatureRef.current = '';
    reviewControllerRef.current.active = false;
    reviewControllerRef.current.currentNodeId = null;
    resetReviewController();
    clearReviewData(reviewedLineNodeIds);
    resetReview();
  }, [clearReviewData, resetReview, resetReviewController, reviewedLineNodeIds]);

  const checkpointBeforeReplaceRef = useRef<() => boolean>(() => true);

  /** False when the current game could not be kept first, so nothing was replaced. */
  const resetGame = useCallback((): boolean => {
    if (!checkpointBeforeReplaceRef.current()) return false;
    setLoadedSavedStudy(null);
    stopAnalysis();
    handleCancelReview();
    pausedRef.current = false;
    setPaused(false);
    setAiMoveError(null);
    resetReview();
    resetBoard();
    return true;
  }, [handleCancelReview, resetBoard, resetReview, stopAnalysis]);

  useEffect(() => {
    if (!engineEnabled) {
      stopAnalysis();
      if (reviewControllerRef.current.active) {
        handleCancelReview();
      }
      trimPvLines(1);
      clearWdl();
    }
  }, [clearWdl, engineEnabled, handleCancelReview, stopAnalysis, trimPvLines]);

  useEffect(() => {
    if (!engineEnabled && analysisTab === 'engine') {
      setAnalysisTab('tree');
    }
  }, [engineEnabled, analysisTab]);

  useEffect(() => {
    if (!engineEnabled && mobileAnalysisTab === 'engine') {
      setMobileAnalysisTab('moves');
    }
  }, [engineEnabled, mobileAnalysisTab]);

  // A finished review is cleared only once a move it describes leaves the tree.
  useEffect(() => {
    if (reviewStatus !== 'done' || !reviewSummary) return;
    if (reviewedLineNodeIds.length > 0 && reviewedLineNodeIds.every((nodeId) => Boolean(treeNodes[nodeId]?.record))) return;
    clearCompletedReview();
  }, [clearCompletedReview, reviewStatus, reviewSummary, reviewedLineNodeIds, treeNodes]);

  /** Whether the board is on the line the review describes. */
  const reviewMatchesActiveLine = Boolean(reviewSummary) && reviewSummary?.lineSignature === currentLineSignature
    && activeLineNodeIds.length === reviewedLineNodeIds.length
    && activeLineNodeIds.every((id, index) => id === reviewedLineNodeIds[index]);
  /**
   * A finished review that a save will not carry: it is attached only while the board
   * is on its line.
   */
  const savingWouldDropTheReview = reviewStatus === 'done' && Boolean(reviewSummary) && !reviewMatchesActiveLine;
  /**
   * Records the review's figures are read from: the active line while on it, otherwise
   * the reviewed line.
   */
  const reviewedHistory = useMemo(() => {
    if (!reviewSummary || reviewMatchesActiveLine) return moveHistory;
    return reviewedLineNodeIds
      .map((nodeId) => treeNodes[nodeId]?.record)
      .filter((record): record is MoveRecord => Boolean(record));
  }, [moveHistory, reviewMatchesActiveLine, reviewSummary, reviewedLineNodeIds, treeNodes]);

  useEffect(() => {
    if (reviewStatus !== 'running') return;
    if (!reviewLineSignatureRef.current) {
      reviewLineSignatureRef.current = currentLineSignature;
      return;
    }
    if (reviewLineSignatureRef.current !== currentLineSignature) {
      handleCancelReview();
    }
  }, [currentLineSignature, handleCancelReview, reviewStatus]);

  useEffect(() => {
    if (!shareLinkNotice?.positionKey) return;
    if (shareLinkNotice.positionKey === shareNoticePositionKey) return;
    setShareLinkNotice(null);
  }, [shareLinkNotice, shareNoticePositionKey]);

  useEffect(() => {
    if (!showMobileBoardActionMenu) return;
    if (isMobile && mobileView === 'board') return;
    setShowMobileBoardActionMenu(false);
  }, [isMobile, mobileView, showMobileBoardActionMenu]);

  useEffect(() => {
    if (gameResult) {
      stopAnalysis();
    }
  }, [gameResult, stopAnalysis]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isComposingKey(event)) return;
      // Cmd/Ctrl+K, handled before single-key shortcuts so it works from text fields.
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        if (event.repeat) return;
        // Do not stack the palette over another modal dialog.
        const activeDialog = document.querySelector('[role="dialog"][aria-modal="true"]');
        if (activeDialog && !activeDialog.closest('[data-command-palette]')) return;
        setShowCommandPalette((open) => !open);
        return;
      }
      if (event.key === 'Escape' && !event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        setShowSettings(false);
        setShowNewGameMenu(false);
        setShowMobileBoardActionMenu(false);
        if (fenErrorTimerRef.current !== null) {
          window.clearTimeout(fenErrorTimerRef.current);
          fenErrorTimerRef.current = null;
        }
        setFenError(null);
        setMoveLineError(null);
      }
    };
    let resizeTimer: number | undefined;
    const onResize = () => {
      if (resizeTimer !== undefined) clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        setViewportSize({ width: window.innerWidth, height: window.innerHeight });
      }, 50);
    };
    const onVisibilityChange = () => {
      const visible = !document.hidden;
      setIsPageVisible(visible);
      // Deep/infinite searches and reviews keep running in a background tab; live analysis
      // and the AI opponent stop.
      if (!visible && (deepDiveActiveRef.current || hasCurrentDeepResult())) return;
      if (!visible && reviewControllerRef.current.active) return;
      if (!visible) {
        applyBestMoveRef.current = false;
        activeAnalysisRequestRef.current = '';
        analysisStageRef.current = 'idle';
        clearAnalysisDeepenTimer();
        clearQueuedSearch();
        stopSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (resizeTimer !== undefined) clearTimeout(resizeTimer);
    };
  }, [clearAnalysisDeepenTimer, clearQueuedSearch, hasCurrentDeepResult, setFenError, setMoveLineError, stopSearch]);


  const prevMoveIndexRef = useRef(currentMoveIndex);
  const prevNodeIdRef = useRef(currentNodeId);
  useEffect(() => {
    const prevIdx = prevMoveIndexRef.current;
    const prevNodeId = prevNodeIdRef.current;
    prevMoveIndexRef.current = currentMoveIndex;
    prevNodeIdRef.current = currentNodeId;

    if (
      soundEnabledRef.current &&
      currentMoveIndex === prevIdx + 1 &&
      currentNodeId !== prevNodeId
    ) {
      const record = treeNodes[currentNodeId]?.record;
      if (record) {
        if (record.inCheck) { playCheckSound(); }
        else if (record.captured) { playCaptureSound(); }
        else { playMoveSound(); }
      }
    }
  }, [currentMoveIndex, currentNodeId, treeNodes]);

  useEffect(() => {
    if (!isReady) {
      currentMultiPvRef.current = 1;
      currentShowWdlRef.current = false;
      return;
    }
    if (!engineRequired) return;

    const targetMultiPv = reviewStatus === 'running'
      ? 1
      : isAiTurn
        ? aiSearchConfig.multiPv
        : candidateActive ? candidateSearch!.moves.length : analysisMultiPv;
    const showWdl = engineDetailEnabled && analysisWdlEnabled && !candidateActive;

    if (currentMultiPvRef.current !== targetMultiPv) {
      currentMultiPvRef.current = targetMultiPv;
      setOption('MultiPV', targetMultiPv);
      if (targetMultiPv === 1) {
        trimPvLines(1);
      } else {
        clearPvLines();
      }
    }

    if (currentShowWdlRef.current !== showWdl) {
      currentShowWdlRef.current = showWdl;
      setOption('UCI_ShowWDL', showWdl);
      if (!showWdl) {
        clearWdl();
      }
    }
  }, [aiSearchConfig.multiPv, analysisMultiPv, analysisWdlEnabled, candidateActive, candidateSearch, clearPvLines, clearWdl, engineDetailEnabled, engineRequired, isAiTurn, isReady, readySessionId, reviewStatus, setOption, trimPvLines]);

  useEffect(() => {
    // Runs before the teardown so hiding the tab does not stop a deep search, and a
    // completed manual analysis survives until invalidated.
    const retainDeepResult = engineEnabled && isReady && !isAiTurn
      && !reviewControllerRef.current.active && hasCurrentDeepResult();
    if (!isPageVisible && (deepDiveActiveRef.current || retainCandidateInBackground || retainDeepResult)) return;
    if (!engineEnabled || !isReady || isAiTurn || reviewControllerRef.current.active || !isPageVisible) {
      activeAnalysisRequestRef.current = '';
      analysisStageRef.current = 'idle';
      setDeepDiveActive(false);
      clearAnalysisDeepenTimer();
      clearQueuedSearch();
      clearPvLines();
      clearWdl();
      // Stop only searches this effect started; review and hint searches are not ours.
      if (isSearching && parseAnalysisTag(getActiveSearchTag())) {
        stopSearch();
      }
      return;
    }

    // Do not overwrite a threat or candidate search the reader asked for.
    if (threatActive || candidateActive) return;

    if (activeAnalysisRequestRef.current !== analysisRequestKey) {
      activeAnalysisRequestRef.current = analysisRequestKey;
      analysisStageRef.current = 'idle';
      // The deep search belonged to the position that just went away.
      setDeepDiveActive(false);
      clearAnalysisDeepenTimer();
      clearPvLines();
      clearWdl();
      applyBestMoveRef.current = false;
    }

    if (analysisStageRef.current !== 'idle') {
      return;
    }

    analysisStageRef.current = 'primary-pending';
    queueSearch(
      currentPositionCommand,
      liveAnalysisPolicy.primary.goCmd,
      liveAnalysisPolicy.debounceMs,
      makeAnalysisTag('primary', analysisRequestKey),
    );
  }, [
    analysisRequestKey,
    clearAnalysisDeepenTimer,
    clearQueuedSearch,
    clearPvLines,
    clearWdl,
    currentPositionCommand,
    engineEnabled,
    getActiveSearchTag,
    isPageVisible,
    isAiTurn,
    isReady,
    isSearching,
    liveAnalysisPolicy.debounceMs,
    liveAnalysisPolicy.primary.goCmd,
    queueSearch,
    setDeepDiveActive,
    stopSearch,
    threatActive,
    candidateActive,
    retainCandidateInBackground,
    hasCurrentDeepResult,
    readySessionId,
  ]);

  useEffect(() => {
    if (analysisStageRef.current !== 'primary-complete') return;
    const deepenPolicy = liveAnalysisPolicy.deepen;
    if (
      !deepenPolicy ||
      !engineEnabled ||
      !isReady ||
      isAiTurn ||
      // A deepen search would replace the threat or candidate result on screen.
      threatActive || candidateActive ||
      reviewControllerRef.current.active ||
      !isPageVisible ||
      !engineDetailEnabled
    ) {
      analysisStageRef.current = 'settled';
      return;
    }

    clearAnalysisDeepenTimer();
    const requestKey = analysisRequestKey;
    analysisDeepenTimerRef.current = window.setTimeout(() => {
      analysisDeepenTimerRef.current = null;
      if (
        activeAnalysisRequestRef.current !== requestKey ||
        currentAnalysisRequestKeyRef.current !== requestKey ||
        analysisStageRef.current !== 'primary-complete' ||
        document.hidden ||
        !engineEnabled ||
        isAiTurn ||
        reviewControllerRef.current.active ||
        !engineDetailEnabled
      ) {
        return;
      }

      analysisStageRef.current = 'deepen-pending';
      queueSearch(
        currentPositionCommand,
        deepenPolicy.goCmd,
        0,
        makeAnalysisTag('deepen', requestKey),
      );
    }, deepenPolicy.delayMs);

    return clearAnalysisDeepenTimer;
  }, [
    analysisRequestKey,
    clearAnalysisDeepenTimer,
    currentPositionCommand,
    engineDetailEnabled,
    engineEnabled,
    isPageVisible,
    isAiTurn,
    isReady,
    liveAnalysisPolicy.deepen,
    queueSearch,
    threatActive,
    candidateActive,
  ]);

  useEffect(() => {
    if (!isReady) return;
    if (!isPageVisible) {
      applyBestMoveRef.current = false;
      return undefined;
    }
    if (gameResult || reviewControllerRef.current.active || reviewStatus === 'running') {
      applyBestMoveRef.current = false;
      return undefined;
    }

    if (!isAiTurn) {
      applyBestMoveRef.current = false;
      return undefined;
    }

    if (isSearching || isSearchQueued) {
      return undefined;
    }

    if (pausedRef.current && !stepPendingRef.current) {
      return undefined;
    }

    // On a clock the pause before thinking is the computer's own time, so it is kept short.
    const delayMs = fitClockAiDelay(aiSpeedRef.current === 'step'
      ? 0
      : (AI_SPEED_MS[aiSpeedRef.current as Exclude<AiSpeed, 'step'>] ?? 800));
    const aiSearchDepth = aiSearchConfig.depth;

    const timer = setTimeout(() => {
      if (!isPageVisible) {
        applyBestMoveRef.current = false;
        return;
      }
      if (pausedRef.current && !stepPendingRef.current) {
        return;
      }
      applyBestMoveRef.current = true;
      queueSearch(
        currentPositionCommand,
        buildAiGoCommand(fitClockAiSearch(aiSearchConfig)),
        0,
        makeAiTag(currentPositionCommand, aiSearchDepth, aiStrength),
      );
    }, delayMs);

    return () => clearTimeout(timer);
  }, [aiSearchConfig, aiSpeed, aiStrength, currentPositionCommand, fitClockAiDelay, fitClockAiSearch, gameResult, isAiTurn, isPageVisible, isReady, readySessionId, isSearchQueued, isSearching, paused, queueSearch, reviewStatus]);

  // Completed steps also drive this effect: an instant bestmove can batch
  // searching -> idle into one render, leaving both engine flags unchanged.
  useEffect(() => {
    const controller = reviewControllerRef.current;
    if (!controller.active) return;
    if (isSearching || isSearchQueued) return;
    if (!isReady) return;
    if (controller.currentNodeId) return;

    if (controller.phase === 'base' && controller.baseQueue.length === 0) {
      if (reviewPolicy.revisit && controller.revisitQueue.length === 0) {
        controller.revisitQueue = selectRevisitNodes(
          controller.criticalDecisionSwings,
          reviewPolicy.revisitLimit
        );

        if (controller.revisitQueue.length > 0) {
          controller.phase = 'revisit';
          controller.total = controller.completed + controller.revisitQueue.length;
          updateReviewProgress(controller.completed, controller.total);
        }
      }

      if (controller.phase === 'base' && controller.baseQueue.length === 0) {
        finalizeReview();
        return;
      }
    }

    if (controller.phase === 'revisit' && controller.revisitQueue.length === 0) {
      finalizeReview();
      return;
    }

    const queue = controller.phase === 'base' ? controller.baseQueue : controller.revisitQueue;
    const nodeId = queue.shift() ?? null;
    if (!nodeId) {
      return;
    }
    controller.currentNodeId = nodeId;
    const goCmd = controller.phase === 'base' ? reviewPolicy.base.goCmd : (reviewRevisitGoCmd ?? reviewPolicy.base.goCmd);
    // Same command shape as live analysis: the move list lets the engine see repetitions
    // (perpetual check/chase lose in xiangqi), which a bare FEN hides.
    const positionCommand = makeEnginePositionCommand(rootFen, getNodeMoves(nodeId));
    queueSearch(positionCommand, goCmd, 0, makeReviewTag(controller.phase, nodeId));
  }, [finalizeReview, getNodeMoves, isReady, readySessionId, isSearchQueued, isSearching, queueSearch, reviewPolicy.base.goCmd, reviewPolicy.revisit, reviewPolicy.revisitLimit, reviewRevisitGoCmd, reviewCompletedSteps, reviewStatus, rootFen, updateReviewProgress]);

  const startGameReview = useCallback(() => {
    if (applyBestMoveRef.current) return;
    if (!engineEnabled || !isReady || reviewControllerRef.current.active) return;
    if (isAiMode) {
      stepPendingRef.current = false;
      pausedRef.current = true;
      setPaused(true);
    }
    stopAnalysis();
    resetReviewController();
    clearPvLines();
    clearWdl();
    currentMultiPvRef.current = 1;
    currentShowWdlRef.current = false;
    setOption('MultiPV', 1);
    setOption('UCI_ShowWDL', false);
    setAnalysisTab('review');
    setMobileAnalysisTab('review');
    setMobileView('analysis');
    reviewLineSignatureRef.current = currentLineSignature;

    const totalSteps = activeLineNodeIds.length + 1;
    if (!startReview(totalSteps)) {
      const { summary } = computeReviewArtifacts(activeLineNodeIds, treeNodes, undefined, Date.now(), reviewEngineSummary);
      completeReview(summary);
      return;
    }

    reviewControllerRef.current = {
      ...createReviewController(),
      active: true,
      phase: 'base',
      baseQueue: [rootNodeId, ...activeLineNodeIds],
      total: totalSteps,
    };
  }, [activeLineNodeIds, applyBestMoveRef, clearPvLines, clearWdl, completeReview, currentLineSignature, engineEnabled, isAiMode, isReady, resetReviewController, reviewEngineSummary, rootNodeId, setOption, startReview, stopAnalysis, treeNodes]);

  const clearBoardMarkers = useCallback(() => {
    setUserHighlights((prev) => prev.length ? [] : prev);
    setUserArrows((prev) => prev.length ? [] : prev);
  }, []);

  const handleToggleHighlight = useCallback((square: BoardSquare) => {
    setUserHighlights((prev) => {
      const exists = prev.some((item) => item.file === square.file && item.rank === square.rank);
      if (exists) {
        return prev.filter((item) => item.file !== square.file || item.rank !== square.rank);
      }
      return [...prev, square].slice(-12);
    });
  }, []);

  const handleAddUserArrow = useCallback((from: BoardSquare, to: BoardSquare) => {
    setUserArrows((prev) => {
      const isSameArrow = (arrow: BoardArrow) =>
        arrow.from.file === from.file &&
        arrow.from.rank === from.rank &&
        arrow.to.file === to.file &&
        arrow.to.rank === to.rank;
      const exists = prev.some(isSameArrow);
      const withoutExisting = prev.filter((arrow) => !isSameArrow(arrow));
      if (exists) return withoutExisting;
      const nextArrow: BoardArrow = { from, to, color: '#60a5fa', kind: 'user', opacity: 0.72, strokeWidth: 4 };
      return [
        ...withoutExisting,
        nextArrow,
      ].slice(-12);
    });
  }, []);

  useEffect(() => {
    clearBoardMarkers();
  }, [clearBoardMarkers, currentNodeId]);

  const [moveRuleHint, setMoveRuleHint] = useState<string | null>(null);
  const moveRuleHintTimerRef = useRef<number | null>(null);
  const clearMoveRuleHint = useCallback(() => {
    if (moveRuleHintTimerRef.current !== null) {
      window.clearTimeout(moveRuleHintTimerRef.current);
      moveRuleHintTimerRef.current = null;
    }
    setMoveRuleHint(null);
  }, []);

  const showMoveRuleHint = useCallback((message: string) => {
    if (moveRuleHintTimerRef.current !== null) {
      window.clearTimeout(moveRuleHintTimerRef.current);
    }
    setMoveRuleHint(message);
    moveRuleHintTimerRef.current = window.setTimeout(() => {
      moveRuleHintTimerRef.current = null;
      setMoveRuleHint(null);
    }, 3200);
  }, []);

  const handleSquareClick = useCallback((file: number, rank: number) => {
    if (gameResult) return;
    if (!isAiTurn) {
      if (selected) {
        const clickedPiece = board[rank]?.[file] || '';
        const clickedOwnPiece = Boolean(clickedPiece) && pieceSide(clickedPiece) === sideToMove;
        const clickedSameSquare = selected.file === file && selected.rank === rank;
        const clickedLegalTarget = validTargets.some((target) => target.file === file && target.rank === rank);
        if (!clickedSameSquare && !clickedOwnPiece && !clickedLegalTarget) {
          const uci = squareToUci(selected.file, selected.rank) + squareToUci(file, rank);
          const validation = validatePieceMove(board, {
            fromFile: selected.file,
            fromRank: selected.rank,
            toFile: file,
            toRank: rank,
            raw: uci,
          }, sideToMove);
          showMoveRuleHint(formatMoveRuleHint(validation.reason));
          return;
        }
      }

      const moved = onSquareClick(file, rank);
      if (moved) {
        clearBoardMarkers();
        clearMoveRuleHint();
      } else if (!selected && Boolean(board[rank]?.[file]) && pieceSide(board[rank]?.[file] || '') !== sideToMove) {
        /**
         * Explain refused picks of the opponent's piece. Coach mode appends that piece's
         * rules after the reason, since the line is clamped to two lines.
         */
        const reached = board[rank]?.[file] || '';
        const lesson = assistMode === 'coach' && isPieceCode(reached) ? ` · ${PIECE_MOVE_HINTS[reached]}` : '';
        showMoveRuleHint(`${formatMoveRuleHint('not your piece')}${lesson}`);
      } else if (
        !selected ||
        (selected.file === file && selected.rank === rank) ||
        pieceSide(board[rank]?.[file] || '') === sideToMove
      ) {
        clearMoveRuleHint();
      }
    }
  }, [assistMode, board, clearBoardMarkers, clearMoveRuleHint, gameResult, isAiTurn, onSquareClick, selected, showMoveRuleHint, sideToMove, validTargets]);

  const handleCancelBoardSelection = useCallback(() => {
    if (!selected) return;
    onSquareClick(selected.file, selected.rank);
    clearMoveRuleHint();
  }, [clearMoveRuleHint, onSquareClick, selected]);

  const applyMode = useCallback((mode: GameMode) => {
    const nextWorkspace = workspaceForNewGame(mode, gameMode);
    if (nextWorkspace) setWorkspaceMode(nextWorkspace);
    setGameMode(mode);
    const facing = orientationForHuman(mode);
    if (facing) setOrientation(facing);
    return resetGame();
  }, [gameMode, resetGame]);

  /**
   * Keep this position and play it against the engine. The reader takes the side to move
   * (so the engine does not move first); only the line up to here is kept.
   */
  const playFromHere = useCallback(() => {
    if (!checkpointBeforeReplaceRef.current()) return;
    stopAnalysis();
    handleCancelReview();
    resetReview();
    setAiMoveError(null);
    setPaused(false);
    setGameMode(sideToMove === 'w' ? 'PvAI-Black' : 'PvAI-Red');
    setOrientation(sideToMove === 'w' ? 'red' : 'black');
    setWorkspaceMode('play');
    setLoadedSavedStudy(null);
    loadMoves(currentLineMoves, rootFen, undefined, treeNodes[rootNodeId]?.comment);
    setGameMetadata(gameMetadata);
    setGraphLoadSweepToken((token) => token + 1);
    setMobileView('board');
  }, [currentLineMoves, gameMetadata, setGameMetadata, handleCancelReview, loadMoves, resetReview, rootFen, rootNodeId, treeNodes, sideToMove, stopAnalysis]);

  const showBeginnerGuide = !guideDismissed && assistMode === 'coach' && gameMode === 'PvP'
    && moveHistory.length === 0 && rootFen === START_POSITION_FEN;


  const openGraphPanel = useCallback(() => {
    setShowMobileBoardActionMenu(false);
    setLeftWidth((width) => width === 0 ? initialPanelWidth(DEFAULT_LEFT_PANEL_WIDTH) : width);
    setLeftPanelTab('graph');
    setMobileAnalysisTab('graph');
    setMobileView('analysis');
  }, []);

  const openLibraryPanel = useCallback(() => {
    setShowMobileBoardActionMenu(false);
    setLeftWidth((width) => width === 0 ? initialPanelWidth(DEFAULT_LEFT_PANEL_WIDTH) : width);
    setLeftPanelTab('library');
    setMobileAnalysisTab('library');
    setMobileView('analysis');
  }, []);

  useEffect(() => {
    if (leftPanelTab !== 'library' || (isMobile && (mobileView !== 'analysis' || mobileAnalysisTab !== 'library'))) {
      setLibrarySearchRequest(undefined);
    }
  }, [leftPanelTab, isMobile, mobileView, mobileAnalysisTab]);

  const openAnalysisPanel = useCallback((tab: 'tree' | 'review' | 'engine') => {
    setShowMobileBoardActionMenu(false);
    setRightWidth(width => width === 0 ? initialPanelWidth(DEFAULT_RIGHT_PANEL_WIDTH) : width);
    setAnalysisTab(tab);
    setMobileAnalysisTab(tab === 'tree' ? 'moves' : tab);
    setMobileView('analysis');
  }, []);

  const adjustLeftPanelWidth = useCallback((delta: number) => {
    setLeftWidth((width) => stepPanelWidth(width, delta, initialPanelWidth(DEFAULT_LEFT_PANEL_WIDTH)));
  }, []);

  const adjustRightPanelWidth = useCallback((delta: number) => {
    setRightWidth((width) => stepPanelWidth(width, delta, initialPanelWidth(DEFAULT_RIGHT_PANEL_WIDTH)));
  }, []);

  // role="tablist" contract: arrows, Home and End switch tabs (activation on focus is
  // cheap), and the key does not reach the global move shortcuts.
  const handleTablistKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isComposingKey(event.nativeEvent)) return;
    const { key } = event;
    if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') return;
    const tabs = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')
    );
    const from = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (from === -1) return;
    const next = key === 'Home'
      ? 0
      : key === 'End'
        ? tabs.length - 1
        : (from + (key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    event.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  }, []);

  const handleLeftResizeKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isComposingKey(event.nativeEvent)) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      adjustLeftPanelWidth(-PANEL_KEYBOARD_STEP);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      adjustLeftPanelWidth(PANEL_KEYBOARD_STEP);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setLeftWidth(0);
    } else if (event.key === 'End' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setLeftWidth(initialPanelWidth(DEFAULT_LEFT_PANEL_WIDTH));
    }
  }, [adjustLeftPanelWidth]);

  const handleRightResizeKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isComposingKey(event.nativeEvent)) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      adjustRightPanelWidth(PANEL_KEYBOARD_STEP);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      adjustRightPanelWidth(-PANEL_KEYBOARD_STEP);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setRightWidth(0);
    } else if (event.key === 'End' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setRightWidth(initialPanelWidth(DEFAULT_RIGHT_PANEL_WIDTH));
    }
  }, [adjustRightPanelWidth]);

  const startLeftResize = useCallback((event: React.PointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    document.body.classList.add('resizing');
    const startX = event.clientX;
    const startW = leftWidth;
    let last = startW;
    const onMove = (e: PointerEvent) => {
      const next = startW + e.clientX - startX;
      last = clampPanelWidth(next);
      document.documentElement.style.setProperty('--left-panel-w', last + 'px');
    };
    const onUp = () => {
      document.body.classList.remove('resizing');
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      setLeftWidth(last);
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  }, [leftWidth]);

  const startRightResize = useCallback((event: React.PointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    document.body.classList.add('resizing');
    const startX = event.clientX;
    const startW = rightWidth;
    let last = startW;
    const onMove = (e: PointerEvent) => {
      const next = startW - (e.clientX - startX);
      last = clampPanelWidth(next);
      document.documentElement.style.setProperty('--right-panel-w', last + 'px');
    };
    const onUp = () => {
      document.body.classList.remove('resizing');
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      setRightWidth(last);
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  }, [rightWidth]);

  const pvLines = useStoreSelector(recommendations, value => value, sameBoardPvReading);
  const currentAnalysisPvLines = useMemo(() => {
    if (!engineEnabled) return [];
    return pvLines.filter((pv) => parseAnalysisTag(pv.searchTag)?.requestKey === analysisRequestKey);
  }, [analysisRequestKey, engineEnabled, pvLines]);
  const candidatePvLines = useMemo(() => {
    if (!engineEnabled || !candidateActive || !candidateSearch) return [];
    return pvLines.filter(pv => parseCandidateTag(pv.searchTag) === candidateSearch.key && candidateSearch.moves.includes(pv.moves[0]));
  }, [candidateActive, candidateSearch, engineEnabled, pvLines]);
  /**
   * The threat search result, kept apart from the on-screen position's analysis: they
   * evaluate different positions.
   */
  const threatPvLines = useMemo(() => {
    if (!engineEnabled || !threatActive) return [];
    return pvLines.filter((pv) => parseThreatTag(pv.searchTag)?.requestKey === analysisRequestKey);
  }, [analysisRequestKey, engineEnabled, pvLines, threatActive]);
  const threatPv = threatPvLines[0] ?? null;
  const threatMove = threatPv?.moves[0] ?? null;
  const spotlightPvLine = spotlightPvIndex == null ? null : currentAnalysisPvLines[spotlightPvIndex] ?? null;
  useEffect(() => {
    setSpotlightPvIndex(null);
  }, [analysisRequestKey]);
  const topAnalysisPv = currentAnalysisPvLines[0] ?? null;
  const canPlayBestMove = engineEnabled && !isAiTurn && !gameResult && Boolean(topAnalysisPv?.moves[0]);
  const analysisForLine = useCallback((moves: string[]) => {
    const lines = candidateActive ? candidatePvLines : currentAnalysisPvLines;
    const rendered = lines.find(line => line.moves.length === moves.length && line.moves.every((move, i) => move === moves[i]));
    if (!rendered) return undefined;
    const pv = getLatestPvLines().find(line => line.searchTag === rendered.searchTag && line.moves.length === moves.length && line.moves.every((move, i) => move === moves[i])) ?? rendered;
    return captureStudyAnalysis(pv, sideToMove, currentPositionCommand, {
      name: engineName || 'Pikafish (version not reported)', variant: engineVariant,
      threads: engineVariant.startsWith('single') ? 1 : engineBootConfig.threads, hashMB: engineBootConfig.hashMB,
    }, candidateActive ? candidateSearch!.moves.length : analysisMultiPv, candidateActive ? candidateSearch!.moves : undefined);
  }, [getLatestPvLines, analysisMultiPv, candidateActive, candidatePvLines, candidateSearch, currentAnalysisPvLines, currentPositionCommand,
    engineBootConfig.hashMB, engineBootConfig.threads, engineName, engineVariant, sideToMove]);
  const isAnalysisLineKept = useCallback((moves: string[]) => {
    if (!hasMoveTreeLine(treeNodes, currentNodeId, moves)) return false;
    const first = treeNodes[currentNodeId]?.childrenIds.find(id => treeNodes[id]?.record?.uci === moves[0]);
    return sameStudyAnalysis(first ? treeNodes[first]?.record?.analysis : undefined, analysisForLine(moves));
  }, [analysisForLine, currentNodeId, treeNodes]);
  const canKeepBestLine = isReady && canPlayBestMove && reviewStatus !== 'running' && !isAnalysisLineKept(topAnalysisPv?.moves ?? []);


  const liveEvalScore = currentAnalysisPvLines[0]?.score ?? null;
  const displayEvalScore = useMemo(
    () => typeof liveEvalScore === 'number' ? normalizeEvalForSide(liveEvalScore, sideToMove) : null,
    [liveEvalScore, sideToMove]
  );
  const displayEvalScoreKind = liveEvalScore === null ? undefined
    : evaluationKindOverride(liveEvalScore, currentAnalysisPvLines[0]?.scoreStr.includes('M') ? 'mate' : 'cp');
  // WDL from the same position-tagged PV as the eval, so a stale search cannot paint
  // the new position's bar.
  const displayWdl = useMemo(
    () => (threatActive || candidateActive ? null : normalizeWdlForSide(topAnalysisPv?.wdl ?? null, sideToMove)),
    [candidateActive, sideToMove, threatActive, topAnalysisPv]
  );
  const shouldShowWdlBar = engineEnabled && !candidateActive && (engineDetailEnabled || displayWdl !== null);
  const currentEvalText = topAnalysisPv
    ? formatRedPovEngineScore(topAnalysisPv, sideToMove)
    : null;
  const redPerspectiveEvalText = currentEvalText ? `Red POV ${currentEvalText}` : null;
  const displayEvalBound = normalizeScoreBoundForSide(topAnalysisPv?.bound, sideToMove);
  const displayEvalBoundText = topAnalysisPv?.bounded
    ? `${displayEvalBound === 'lower' ? 'Lower bound' : displayEvalBound === 'upper' ? 'Upper bound' : 'Bound'}, not an exact score`
    : undefined;
  // With no live line (mate, idle after review), fall back to the stored eval; not while
  // comparing candidates or showing a threat, where "—" is intentional.
  const currentNodeRecord = treeNodes[currentNodeId]?.record;
  const storedEvalScore = !topAnalysisPv && !candidateActive && !threatActive
    && typeof currentNodeRecord?.evalScore === 'number'
    ? currentNodeRecord.evalScore : null;
  // Cloud PV: also requested while the local engine is still downloading (see below).
  const engineStillLoading = engineEnabled && !isReady;
  const cloudPvReading = useCloudPv(currentFen, cloudBookEnabled && !bookHelpHidden && (cloudPanelVisible || (engineStillLoading && isPageVisible)));
  const cloudPv = cloudPvReading.fen === currentFen || cloudPvReading.status === 'off'
    ? cloudPvReading
    : { status: 'loading' as const, line: null, fen: currentFen };
  // While the engine downloads, an opted-in cloud line stands in for the eval (marked
  // as the cloud's) until the engine reports.
  const cloudStandIn = engineStillLoading && displayEvalScore === null && storedEvalScore === null
    && cloudPv.status === 'ok' && cloudPv.line ? cloudPv.line : null;
  const cloudStandInScore = cloudStandIn ? (sideToMove === 'b' ? -cloudStandIn.score : cloudStandIn.score) : null;
  const evalBarScore = displayEvalScore ?? storedEvalScore ?? cloudStandInScore;
  const evalBarText = currentEvalText
    ?? (storedEvalScore !== null ? formatEvaluationText(storedEvalScore, 1, currentNodeRecord?.evalScoreKind)
      : cloudStandInScore !== null ? formatEvaluationText(cloudStandInScore, 1) : null);
  const evalBarSource = cloudStandIn ? 'Cloud' : undefined;
  const liveEvalLabel = currentEvalText
    ? `Live engine evaluation, ${redPerspectiveEvalText}${displayEvalBoundText ? `, ${displayEvalBoundText}` : ''}`
    : cloudStandIn && evalBarText ? `${CLOUD_BOOK_SITE_NAME} evaluation while the engine loads, Red POV ${evalBarText}`
    : evalBarText ? `Engine evaluation, Red POV ${evalBarText}` : undefined;
  // Only where the board leaves a gutter; phones show the eval elsewhere.
  const engineHashChoices = useMemo(() => hashChoicesForTier(deviceProfile.tier), [deviceProfile.tier]);
  const deepDiveBudget = useMemo(() => resolveDeepDiveBudget(deviceProfile.tier), [deviceProfile.tier]);
  const engineThreadChoices = useMemo(
    () => threadChoicesForProfile(deviceProfile, engineCapabilities.allowThreads),
    [deviceProfile, engineCapabilities]
  );
  const showEvalBar = engineEnabled && !isMobile;
  // Phone equivalent under the board; hidden in AI games, where the best line is a hint.
  const showPhoneEngineStrip = engineEnabled && isMobile && mobileView === 'board' && !aiPlayActive;
  const phoneStripPv = threatActive || candidateActive ? null : topAnalysisPv?.moves ?? null;
  // Waiting for the engine (AI play needs the same download).
  const mobileEngineLoading = engineRequired && !isReady && (!engineEnabled || displayEvalScore === null);

  const displayEvalClass = evalBarScore === null
    ? ''
    : evalBarScore > 0
      ? 'eval-positive'
      : evalBarScore < 0
        ? 'eval-negative'
        : '';

  // English names for sentences not yet translated.
  const sideToMoveLabel = sideToMove === 'w' ? 'Red' : 'Black';
  const sideToMoveText = sideToMove === 'w' ? t('side.red') : t('side.black');
  const selectedPieceRaw = selected ? board[selected.rank][selected.file] : '';
  const selectedPiece = selectedPieceRaw && isPieceCode(selectedPieceRaw) ? selectedPieceRaw : null;
  const legalCaptureCount = useMemo(
    () => validTargets.filter((target) => target.capture).length,
    [validTargets]
  );
  const selectedSquareText = selected ? formatSquare(selected) : '';
  const selectedPieceText = selectedPiece
    ? `${PIECE_NAMES[selectedPiece]} on ${selectedSquareText}`
    : t('dock.noPiece');
  const legalMoveCountText = `${validTargets.length} ${validTargets.length === 1 ? 'move' : 'moves'}${legalCaptureCount > 0 ? ` · ${legalCaptureCount} ${legalCaptureCount === 1 ? 'capture' : 'captures'}` : ''}`;
  const legalMoveText = selectedPiece
    ? `${assistMode === 'coach' ? `${PIECE_MOVE_HINTS[selectedPiece]} · ` : ''}${legalMoveCountText}`
    : t('dock.toMove', { side: sideToMoveText });

  // The live region announces the held piece, otherwise the move now in view.
  const boardAnnouncement = useMemo(() => {
    if (selectedPiece) return `${selectedPieceText}. ${legalMoveText}.`;
    const record = currentMoveIndex >= 0 ? moveHistory[currentMoveIndex] : null;
    const move = record ? `${formatMoveRecordTitle(record)}.` : 'Start position.';
    // After game end there is no side to move; read the outcome as the modal does.
    if (gameResult) {
      if (gameResult === 'draw') return `${move} Draw.`;
      const winner = gameResult === 'red-wins' ? 'Red' : 'Black';
      const how = hasAnyLegalMove(board, sideToMove)
        ? ''
        : inCheck ? ' Checkmate.' : ' No legal moves.';
      return `${move}${how} ${winner} wins.`;
    }
    return `${move}${inCheck ? ' Check.' : ''} ${sideToMoveLabel} to move.`;
  }, [
    selectedPiece, selectedPieceText, legalMoveText,
    currentMoveIndex, moveHistory, inCheck, sideToMoveLabel,
    gameResult, board, sideToMove,
  ]);

  // Captures are counted from the start position, not the standard set, for FEN games.
  const rootBoardSnapshot = useMemo(() => {
    try {
      return parseFenBoard(rootFen.split(/\s+/)[0]);
    } catch {
      return parseFenBoard(START_FEN);
    }
  }, [rootFen]);
  const materialSummary = useMemo(
    () => summarizeMaterial(board, rootBoardSnapshot),
    [board, rootBoardSnapshot]
  );

  const materialText = materialSummary.deltaTenths > 0
    ? t('dock.materialAhead', { side: t('sideShort.red'), amount: formatMaterialValue(materialSummary.deltaTenths) })
    : materialSummary.deltaTenths < 0
      ? t('dock.materialAhead', { side: t('sideShort.black'), amount: formatMaterialValue(Math.abs(materialSummary.deltaTenths)) })
      : t('dock.materialEven');
  const rootComment = treeNodes[rootNodeId]?.comment;
  const rootResult = treeNodes[rootNodeId]?.recordedResult;
  const selectedRecordedResult = treeNodes[currentNodeId]?.record?.recordedResult ?? (currentNodeId === rootNodeId ? rootResult : undefined);
  const automaticPositionResult = useMemo(() => hasAnyLegalMove(board, sideToMove) ? undefined
    : sideToMove === 'w' ? 'black-wins' : 'red-wins', [board, sideToMove]);
  const lineRecordedResult = activeLineNodeIds.length ? treeNodes[activeLineNodeIds.at(-1)!]?.record?.recordedResult : rootResult;
  const mainLinePinned = treeNodes[rootNodeId]?.mainLinePinned;
  const studyMainLineNodeIds = useMemo(() => mainLinePinned ? getStudyMainLine(moveStructure, rootNodeId) : [], [mainLinePinned, moveStructure, rootNodeId]);
  const viewingStudyMainLine = Boolean(mainLinePinned) && activeLineNodeIds.length === studyMainLineNodeIds.length
    && activeLineNodeIds.every((id, index) => id === studyMainLineNodeIds[index]);
  const canPinStudyMainLine = hasMoveTreeMoves && !studyControlsDisabled && !viewingStudyMainLine;
  const hasGameMetadata = Boolean(normalizeGameMetadata(gameMetadata));
  const canShareCurrentPosition = (currentMoveIndex >= 0 && moveHistory.length > 0) || hasMoveTreeMoves || Boolean(rootComment || rootResult) || rootFen !== START_POSITION_FEN;
  const canExportCurrentLine = canShareCurrentPosition || hasGameMetadata;
  const canPlayFromHere = !gameResult && (currentMoveIndex >= 0 || rootFen !== START_POSITION_FEN);


  const gameOverKey = gameResult ? `${gameResult}:${currentFen}:${moveHistory.length}` : null;
  const [dismissedGameOverKey, setDismissedGameOverKey] = useState<string | null>(null);
  const visibleGameResult = gameResult && gameOverKey !== dismissedGameOverKey ? gameResult : null;
  // Lead the tab title with what wants the reader back (engine reply, game over).
  useEffect(() => {
    const prefix = gameResult === 'draw' ? 'Draw'
      : gameResult === 'red-wins' ? 'Red wins'
        : gameResult === 'black-wins' ? 'Black wins'
          : aiPlayActive && gameMode !== 'AIvAI' && !isAiTurn ? 'Your move'
            : null;
    document.title = prefix ? `${prefix} · ${DOCUMENT_TITLE}` : DOCUMENT_TITLE;
  }, [aiPlayActive, gameMode, gameResult, isAiTurn]);
  const visibleGameOverReason = useMemo(() => {
    if (!visibleGameResult || visibleGameResult === 'draw') return undefined;
    if (gameClock.flagged && visibleGameResult === (gameClock.flagged === 'w' ? 'black-wins' : 'red-wins')) return 'timeout';
    if (hasAnyLegalMove(board, sideToMove)) return 'result';
    return inCheck ? 'checkmate' : 'stalemate';
  }, [board, gameClock.flagged, inCheck, sideToMove, visibleGameResult]);
  const aiMoveSearchActive = isAiTurn && (isSearching || isSearchQueued);
  const boardAiStatusText = aiMoveError
    ?? (paused
      ? 'AI paused'
      : aiMoveSearchActive && applyBestMoveRef.current
        ? 'AI thinking'
        // Say the AI is waiting for the engine, or the game looks stalled.
        : isAiTurn && !isReady
          ? 'Waiting for engine'
          : '');
  const analysisActivity = resolveAnalysisActivity({
    engineEnabled,
    isReady,
    pageVisible: isPageVisible,
    deepSearchRunning: deepDiveActive,
    reviewRunning: reviewStatus === 'running',
    isSearchQueued,
    isSearching,
  });
  const analysisIsStalled = isAnalysisActivityStalled(analysisActivity);
  // A boot failure message is more specific than "Loading engine".
  const bottomEngineStatus = !isReady
    ? engineNotice?.text ?? formatAnalysisActivity(analysisActivity)
    : formatAnalysisActivity(analysisActivity);
  const engineRecoveryNotice = !isReady ? engineNotice : null;
  const engineRecoveryHint = engineRecoveryNotice?.tone === 'danger'
    ? 'Select Restart to try again.'
    : 'Analysis resumes when the engine is ready.';
  /** Download progress from the worker, so a slow engine load is not mistaken for a hang. */
  const engineDownloadText = formatEngineDownload(assetProgress);
  const engineDownloadShortText = formatEngineDownloadShort(assetProgress);
  const topEngineStatusText = engineNotice?.text ?? (
    isReady
      ? 'Engine ready'
      : engineDownloadText
        ? `Loading engine · ${engineDownloadText}`
        : 'Loading engine'
  );
  const topEngineStatusLabel = isReady
    ? `${topEngineStatusText}, runtime ${engineVariant}`
    : topEngineStatusText;
  /**
   * One move of the reviewed line in the reader's notation; key moments carry node ids,
   * so the board is looked up here.
   */
  const formatReviewMoveText = useCallback((nodeId: string, uci: string) => {
    if (notationStyle === 'uci') return formatUciMove(uci);
    const record = moveStructure[nodeId]?.record;
    const before = record ? boardBeforeRecord(record) : null;
    return before ? formatMoveInStyle(before, uci, notationStyle) : formatUciMove(uci);
  }, [notationStyle, moveStructure]);

  /** The engine's line from the position before a move, in the reader's notation. */
  const formatReviewLineText = useCallback((nodeId: string, moves: string[]) => {
    if (notationStyle === 'uci') return moves.map((uci) => formatUciMove(uci)).join(' ');
    const record = moveStructure[nodeId]?.record;
    const before = record ? boardBeforeRecord(record) : null;
    if (!before) return moves.map((uci) => formatUciMove(uci)).join(' ');
    return formatLineInStyle(before, moves, notationStyle, moves.length);
  }, [notationStyle, moveStructure]);

  /** Repetition status of this position, read off the played line (not explored variations). */
  const analyzeRepetition = useMemo(createRepetitionAnalyzer, []);
  const repetition = useMemo(() => {
    const line = moveHistory.slice(0, currentMoveIndex + 1);
    const sideChar = rootFen.trim().split(/\s+/)[1];
    return analyzeRepetition(rootBoardSnapshot, sideChar === 'b' ? 'b' : 'w', line);
  }, [analyzeRepetition, currentMoveIndex, moveHistory, rootBoardSnapshot, rootFen]);
  /** chessdb.cn's repetition ruling, which covers chases that `describeRepetition` cannot. */
  const repetitionLineMoves = useMemo(
    () => moveHistory.slice(0, currentMoveIndex + 1).map((record) => record.uci),
    [currentMoveIndex, moveHistory]
  );
  const cloudRule = useCloudRule(rootFen, repetitionLineMoves, repetition.occurrences >= 2,
    cloudBookEnabled && isPageVisible && (!isMobile || mobileView === 'board' || mobileAnalysisTab === 'graph'));
  const repetitionNoticeRef = useRef<HTMLDivElement>(null);
  const cloudRuleHasVerdict = cloudRule.status === 'ok' && (cloudRule.banned.length > 0 || cloudRule.drawing.length > 0);
  // Report a forbidden move at the first repetition.
  const visibleRepetition = shouldReportRepetition(repetition) || cloudRuleHasVerdict ? repetition : null;
  /**
   * Offer the cloud ruling for an unforced repetition when the cloud book is off. A button,
   * not an automatic lookup, because enabling it sends the position off the machine.
   */
  const canAskCloudAboutChase = visibleRepetition?.verdict === 'unforced' && !cloudBookEnabled;
  /** Why a won ending reads level (the halfmove clock is in the FEN). */
  const captureFree = useMemo(
    () => describeCaptureFree(readCaptureFreePlies(currentFen)),
    [currentFen]
  );
  const cloudRuleText = useMemo(() => {
    if (cloudRule.status === 'loading') return `${CLOUD_BOOK_SITE_NAME}: checking the repetition ruling…`;
    if (cloudRule.status === 'error') return `${CLOUD_BOOK_SITE_NAME}: repetition ruling unavailable. Perpetual chase has not been checked.`;
    // No ruling is not a failure, but chase still went unchecked.
    if (cloudRule.status === 'unknown') return `${CLOUD_BOOK_SITE_NAME} has no ruling for this repetition. Perpetual chase has not been checked.`;
    if (!cloudRuleHasVerdict) return null;
    const name = (uci: string) => formatMoveInStyle(board, uci, notationStyle);
    const parts: string[] = [];
    if (cloudRule.banned.length > 0) {
      parts.push(`${cloudRule.banned.map(name).join(', ')} ${cloudRule.banned.length === 1 ? 'is' : 'are'} forbidden: repeating it loses.`);
    }
    if (cloudRule.drawing.length > 0) {
      parts.push(`${cloudRule.drawing.map(name).join(', ')} would be ruled a draw.`);
    }
    return `${CLOUD_BOOK_SITE_NAME}: ${parts.join(' ')}`;
  }, [board, cloudRule.status, cloudRule.banned, cloudRule.drawing, cloudRuleHasVerdict, notationStyle]);

  const canStartReview = engineEnabled && isReady && moveHistory.length > 0 && !aiMoveSearchActive;
  const engineUnavailableReviewTitle = engineNotice?.text ?? 'Engine is still loading';
  const engineUnavailableReviewLabel = engineNotice?.text === 'Engine paused after crashes'
    ? 'Engine Paused'
    : engineNotice?.text === 'Recovering engine'
      ? 'Recovering Engine'
      : 'Engine Loading';
  const reviewStartTitle = !engineEnabled
    ? 'Start engine analysis to review this line'
    : moveHistory.length === 0
      ? 'Play or import moves before running review'
      : !isReady
        ? engineUnavailableReviewTitle
        : aiMoveSearchActive
          ? 'AI is finishing its move'
          : 'Analyze all moves in the current line';
  const reviewStartLabel = canStartReview
    ? 'Run Review'
    : !engineEnabled
      ? 'Analysis Off'
      : moveHistory.length === 0
        ? 'No Moves Yet'
        : !isReady
          ? engineUnavailableReviewLabel
          : aiMoveSearchActive
            ? 'AI Thinking'
            : 'No Moves Yet';

  useEffect(() => {
    if (!gameResult) {
      setDismissedGameOverKey(null);
    }
  }, [gameResult]);

  const lastMoveUci = treeNodes[currentNodeId]?.record?.uci ?? null;
  const lastMoveFrom = useMemo(() => lastMoveUci ? uciToSquare(lastMoveUci.substring(0, 2)) : null, [lastMoveUci]);
  const lastMoveTo   = useMemo(() => lastMoveUci ? uciToSquare(lastMoveUci.substring(2, 4)) : null, [lastMoveUci]);

  const lastMoveArrowColor = useMemo(() => {
    const record = treeNodes[currentNodeId]?.record;
    const currentEval = record?.evalScore;
    const parentId    = treeNodes[currentNodeId]?.parentId;
    // The root holds no record, so a first move is compared against 0.
    const parentIsRoot = !parentId || parentId === rootNodeId;
    const parentEval  = parentIsRoot ? 0 : treeNodes[parentId]?.record?.evalScore;
    if (!record || typeof currentEval !== 'number' || typeof parentEval !== 'number') return '#94a3b8';
    const side = getReviewSideForRecord(record, record.ply - 1);
    const delta = getEvalLossForMove(parentEval, currentEval, side);
    return getQualityArrowColor(classifyMoveQualityForEval(delta, parentEval, currentEval, side));
  }, [currentNodeId, rootNodeId, treeNodes]);

  // Opening recognition from the root FEN: the same moves from another setup are not
  // that opening.
  const detectedOpening = useMemo(() => {
    return matchOpening(currentLineMoves, rootFen);
  }, [currentLineMoves, rootFen]);
  const exportOpeningName = useMemo(() => mainLinePinned
    ? matchOpening(studyMainLineNodeIds.map(id => moveStructure[id].record!.uci), rootFen)?.name
    : detectedOpening?.name, [mainLinePinned, studyMainLineNodeIds, moveStructure, rootFen, detectedOpening]);
  const openingCandidates = useMemo(() => {
    return getOpeningCandidates(currentLineMoves, assistMode === 'pro' ? 6 : 4, rootFen);
  }, [assistMode, currentLineMoves, rootFen]);

  const cloudBookReading = useCloudBook(currentFen, cloudBookEnabled && !bookHelpHidden && cloudPanelVisible);
  // Treat a reply for another position (the frame after navigation) as loading.
  const cloudBook = cloudBookReading.fen === currentFen || cloudBookReading.status === 'off'
    ? cloudBookReading
    : { status: 'loading' as const, moves: [], fen: currentFen };
  const cloudBookMoveLimit = assistMode === 'pro' ? 6 : 4;
  const cloudPvTokens = useMemo(
    () => (cloudPv.line ? formatLineTokensInStyle(board, cloudPv.line.moves, notationStyle, 8) : null),
    [board, cloudPv.line, notationStyle]
  );

  const { games: savedGames, loading: libraryLoading, save: saveGameToLibrary, update: updateGameInLibrary, saveError: librarySaveError, libraryState, refresh: refreshGameLibrary, remove: deleteGameFromLibrary, restore: restoreGameToLibrary, rename: renameGameInLibrary } = useGameLibrary();

  const { report: libraryPositionReport, status: loadedLibraryExplorerStatus, skipped: libraryExplorerSkipped, retry: retryLibraryExplorer } =
    useLibraryExplorer(savedGames, board, sideToMove, !libraryLoading && !bookHelpHidden && graphVisible && leftPanelTab === 'graph');
  const libraryExplorerStatus = libraryLoading ? 'loading' : loadedLibraryExplorerStatus;

  const [copiedToast, setCopiedToast] = useState(false);
  const [copiedFenToast, setCopiedFenToast] = useState(false);
  const [copiedRecordToast, setCopiedRecordToast] = useState(false);
  const copiedRecordToastTimerRef = useRef<number | null>(null);
  const [copiedShareToast, setCopiedShareToast] = useState(false);
  const [downloadedPgnToast, setDownloadedPgnToast] = useState(false);
  const [engineHashFeedback, setEngineHashFeedback] = useState<EngineHashFeedback>(null);
  const [copiedPvIndex, setCopiedPvIndex] = useState<number | null>(null);
  const [exportFailureKey, setExportFailureKey] = useState<ExportFailureKey | null>(null);
  // Clipboard requests can resolve out of order; only the latest export reports.
  const exportRequestRef = useRef(0);
  const [savedToast, setSavedToast] = useState(false);
  const [saveFailedToast, setSaveFailedToast] = useState(false);
  const savedToastTimerRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (savedToastTimerRef.current !== null) window.clearTimeout(savedToastTimerRef.current);
    savedToastTimerRef.current = null;
    setSavedToast(false);
    setSaveFailedToast(false);
  }, [gameIdentity]);
  const copiedToastTimerRef = useRef<number | null>(null);
  const copiedFenToastTimerRef = useRef<number | null>(null);
  const copiedShareToastTimerRef = useRef<number | null>(null);
  const downloadedPgnTimerRef = useRef<number | null>(null);
  const clearedHashTimerRef = useRef<number | null>(null);
  /**
   * Short visible text plus a full label for screen readers; the slot fits about 25
   * characters.
   */
  const [importNotice, setImportNotice] = useState<{ text: string; label: string } | null>(null);
  const importNoticeTimerRef = useRef<number | null>(null);
  const showImportNotice = useCallback((text: string | null, label?: string) => {
    if (importNoticeTimerRef.current !== null) {
      window.clearTimeout(importNoticeTimerRef.current);
      importNoticeTimerRef.current = null;
    }
    setImportNotice(text ? { text, label: label ?? text } : null);
    if (!text) return;
    importNoticeTimerRef.current = window.setTimeout(() => {
      importNoticeTimerRef.current = null;
      setImportNotice(null);
    }, 12000);
  }, []);
  useEffect(() => () => {
    if (importNoticeTimerRef.current !== null) window.clearTimeout(importNoticeTimerRef.current);
  }, []);
  const copiedPvTimerRef = useRef<number | null>(null);
  const exportFailureTimerRef = useRef<number | null>(null);
  const fenErrorTimerRef = useRef<number | null>(null);
  const moveLineFileInputRef = useRef<HTMLInputElement | null>(null);
  const shareLinkLoadedRef = useRef(false);
  const directImportGenerationRef = useRef(0);
  const directImportControllerRef = useRef<AbortController | null>(null);
  const directImportFocusRef = useRef<HTMLElement | null>(null);
  const directImportCancelRef = useRef<HTMLButtonElement | null>(null);
  const cancelDirectImport = useCallback(() => {
    directImportGenerationRef.current++;
    directImportControllerRef.current?.abort();
    directImportControllerRef.current = null;
    setDirectImportBusy(false);
  }, [setDirectImportBusy]);
  useLayoutEffect(() => {
    cancelDirectImport();
    setMoveLineFileDragActive(false);
  }, [cancelDirectImport, gameIdentity, setMoveLineFileDragActive, showNewGameMenu]);
  useEffect(() => () => { directImportGenerationRef.current++; directImportControllerRef.current?.abort(); }, []);
  const showMobilePgnAction =
    canExportCurrentLine ||
    downloadedPgnToast ||
    exportFailureKey === 'download-pgn';
  const showMobileShareAction =
    canShareCurrentPosition ||
    copiedShareToast ||
    exportFailureKey === 'copy-share';

  useEffect(() => {
    return () => {
      if (savedToastTimerRef.current !== null) {
        window.clearTimeout(savedToastTimerRef.current);
      }
      if (copiedToastTimerRef.current !== null) {
        window.clearTimeout(copiedToastTimerRef.current);
      }
      if (copiedFenToastTimerRef.current !== null) {
        window.clearTimeout(copiedFenToastTimerRef.current);
      }
      if (copiedRecordToastTimerRef.current !== null) {
        window.clearTimeout(copiedRecordToastTimerRef.current);
      }
      if (copiedShareToastTimerRef.current !== null) {
        window.clearTimeout(copiedShareToastTimerRef.current);
      }
      if (downloadedPgnTimerRef.current !== null) {
        window.clearTimeout(downloadedPgnTimerRef.current);
      }
      if (clearedHashTimerRef.current !== null) {
        window.clearTimeout(clearedHashTimerRef.current);
      }
      if (copiedPvTimerRef.current !== null) {
        window.clearTimeout(copiedPvTimerRef.current);
      }
      if (moveRuleHintTimerRef.current !== null) {
        window.clearTimeout(moveRuleHintTimerRef.current);
      }
      if (exportFailureTimerRef.current !== null) {
        window.clearTimeout(exportFailureTimerRef.current);
      }
      if (fenErrorTimerRef.current !== null) {
        window.clearTimeout(fenErrorTimerRef.current);
      }
    };
  }, []);

  const clearExportFailure = useCallback(() => {
    if (exportFailureTimerRef.current !== null) {
      window.clearTimeout(exportFailureTimerRef.current);
      exportFailureTimerRef.current = null;
    }
    setExportFailureKey(null);
  }, []);

  const showExportFailure = useCallback((key: ExportFailureKey) => {
    if (exportFailureTimerRef.current !== null) {
      window.clearTimeout(exportFailureTimerRef.current);
    }
    setExportFailureKey(key);
    exportFailureTimerRef.current = window.setTimeout(() => {
      exportFailureTimerRef.current = null;
      setExportFailureKey(null);
    }, 2400);
  }, []);

  const clearFenError = useCallback(() => {
    if (fenErrorTimerRef.current !== null) {
      window.clearTimeout(fenErrorTimerRef.current);
      fenErrorTimerRef.current = null;
    }
    setFenError(null);
  }, [setFenError]);

  const closeSettings = useCallback(() => {
    setShowSettings(false);
  }, []);

  const toggleSettings = useCallback(() => {
    setShowMobileBoardActionMenu(false);
    setShowNewGameMenu(false);
    setMoveLineFileUndo(null);
    clearFenError();
    setMoveLineError(null);
    setShowSettings((open) => !open);
  }, [clearFenError, setMoveLineError, setMoveLineFileUndo]);

  const closeNewGameMenu = useCallback(() => {
    cancelDirectImport();
    setMoveLineFileUndo(null);
    setShowNewGameMenu(false);
    setShowMobileBoardActionMenu(false);
    clearFenError();
    setMoveLineError(null);
  }, [cancelDirectImport, setMoveLineFileUndo, clearFenError, setMoveLineError]);

  const openNewGameMenu = useCallback(() => {
    newGameInitialFocus.current = 'default';
    cancelDirectImport();
    setShowMobileBoardActionMenu(false);
    setShowSettings(false);
    setPendingGameMode(gameMode);
    setFenInput('');
    setMoveLineInput('');
    setMoveLineFileName('');
    setMoveLineFileUndo(null);
    clearFenError();
    setMoveLineError(null);
    setShowNewGameMenu(true);
  }, [cancelDirectImport, setPendingGameMode, gameMode, setFenInput, setMoveLineInput, setMoveLineFileName, setMoveLineFileUndo, clearFenError, setMoveLineError]);

  const beginnerGuide = showBeginnerGuide ? (
    <BeginnerGuide
      compact={isMobile && viewportSize.height < 700}
      letters={pieceStyle === 'letters'}
      onToggleLetters={() => setPieceStyle(style => style === 'letters' ? 'traditional' : 'letters')}
      onPlay={() => { setAiStrength(1); setAiSpeed('normal'); playFromHere(); }}
      onImport={() => {
        openNewGameMenu();
        newGameInitialFocus.current = 'import';
      }}
      onLibrary={openLibraryPanel}
      onLearn={() => setShowRuleLessons(true)}
      onDismiss={() => { setGuideDismissed(true); writeStorage(BEGINNER_GUIDE_STORAGE_KEY, 'true'); focusBoard(); }}
    />
  ) : null;

  const toggleNewGameMenu = useCallback(() => {
    if (showNewGameMenu) {
      closeNewGameMenu();
      return;
    }
    openNewGameMenu();
  }, [closeNewGameMenu, openNewGameMenu, showNewGameMenu]);

  const startNewGameFromMenu = useCallback(() => {
    const mode = newGameForm.getSnapshot().pendingGameMode;
    if (applyMode(mode)) armForNewGame(mode === 'AIvAI' ? null : parseTimeControl(timeControlChoice));
    closeNewGameMenu();
  }, [applyMode, armForNewGame, closeNewGameMenu, newGameForm, timeControlChoice]);

  const buildCurrentPgn = useCallback(() => {
    if (hasMoveTreeMoves && (mainLinePinned || hasStudyBranches || currentMoveIndex < 0)) {
      return exportPgnTree(treeNodes, rootNodeId, {
        mainLineNodeIds: activeLineNodeIds,
        gameMode,
        metadata: gameMetadata,
        opening: exportOpeningName,
        // A tree export includes moves past the cursor, so the result cannot come from an
        // earlier board.
        result: currentMoveIndex === activeLineNodeIds.length - 1 ? gameResult : undefined,
        startFen: rootFen,
      });
    }

    const moves = activeLineNodeIds
      .slice(0, currentMoveIndex + 1)
      .map(id => treeNodes[id]?.record)
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (moves.length === 0 && !rootComment && !rootResult && rootFen === START_POSITION_FEN && !hasGameMetadata) return null;
    return exportPgn(moves, {
      gameMode,
      metadata: gameMetadata,
      opening: exportOpeningName,
      result: gameResult,
      startFen: rootFen,
      rootComment,
      rootResult,
    });
  }, [activeLineNodeIds, currentMoveIndex, treeNodes, rootNodeId, gameMetadata, hasGameMetadata, gameMode, exportOpeningName, gameResult, rootFen, rootComment, rootResult, mainLinePinned, hasMoveTreeMoves, hasStudyBranches]);

  const handleCopyPgn = useCallback(async () => {
    const request = ++exportRequestRef.current;
    clearToastTimer(copiedToastTimerRef);
    setCopiedToast(false);
    const pgn = buildCurrentPgn();
    if (!pgn) return;
    const ok = await copyToClipboard(pgn);
    if (request !== exportRequestRef.current) return;
    if (!ok) {
      showExportFailure('copy-pgn');
      return;
    }
    clearExportFailure();
    if (copiedToastTimerRef.current !== null) {
      window.clearTimeout(copiedToastTimerRef.current);
    }
    setCopiedToast(true);
    copiedToastTimerRef.current = window.setTimeout(() => {
      copiedToastTimerRef.current = null;
      setCopiedToast(false);
    }, 2000);
  }, [buildCurrentPgn, clearExportFailure, showExportFailure]);

  const handleDownloadPgn = useCallback(() => {
    exportRequestRef.current++;
    clearToastTimer(downloadedPgnTimerRef);
    setDownloadedPgnToast(false);
    const pgn = buildCurrentPgn();
    if (!pgn) return;
    const ok = downloadTextFile(
      pgnDownloadFilename(exportOpeningName),
      pgn,
      'application/x-chess-pgn;charset=utf-8'
    );
    if (!ok) {
      showExportFailure('download-pgn');
      return;
    }

    clearExportFailure();
    if (downloadedPgnTimerRef.current !== null) {
      window.clearTimeout(downloadedPgnTimerRef.current);
    }
    setDownloadedPgnToast(true);
    downloadedPgnTimerRef.current = window.setTimeout(() => {
      downloadedPgnTimerRef.current = null;
      setDownloadedPgnToast(false);
    }, 2000);
  }, [buildCurrentPgn, clearExportFailure, exportOpeningName, showExportFailure]);

  const handleCopyShareLink = useCallback(async () => {
    const request = ++exportRequestRef.current;
    clearToastTimer(copiedShareToastTimerRef);
    setCopiedShareToast(false);
    // Notes travel with the link. Move notes share the tree's 8000-character budget; the
    // start-position note has its own URL parameter.
    const moveTree = hasMoveTreeMoves && (mainLinePinned || hasStudyBranches || hasAnnotatedStudyMoves || currentLineMoves.length === 0)
      ? serializeSavedMoveTree(treeNodes, rootNodeId)
      : undefined;
    let share: ReturnType<typeof buildShareUrl>;
    try {
      share = buildShareUrl(window.location.href, rootFen, currentLineMoves, gameMode, moveTree, rootComment, mainLinePinned, rootResult,
        distinctMoveTreePath(moveStructure, rootNodeId, activeLineNodeIds.slice(0, currentMoveIndex + 1)));
    } catch {
      setShareLinkNotice({ tone: 'warning', text: 'Link not copied', detail: 'This study is too large for a share link. Export PGN to keep all of it.' });
      return;
    }
    if (!share || !canShareCurrentPosition) return;
    const ok = await copyToClipboard(share.url);
    if (request !== exportRequestRef.current) return;
    if (!ok) {
      showExportFailure('copy-share');
      return;
    }

    clearExportFailure();
    setShareLinkNotice(share.treeOmitted
      ? {
          tone: 'warning',
          text: 'Variations omitted',
          detail: 'The link was copied. This study is larger than a link can hold, so only the line on screen went with it -- its variations, move notes, and saved analysis stayed behind.',
          positionKey: shareNoticePositionKey,
        }
      : null
    );
    if (copiedShareToastTimerRef.current !== null) {
      window.clearTimeout(copiedShareToastTimerRef.current);
    }
    setCopiedShareToast(true);
    copiedShareToastTimerRef.current = window.setTimeout(() => {
      copiedShareToastTimerRef.current = null;
      setCopiedShareToast(false);
    }, 2000);
  }, [canShareCurrentPosition, clearExportFailure, currentLineMoves, gameMode, hasAnnotatedStudyMoves, hasMoveTreeMoves, hasStudyBranches, rootFen, rootComment, rootResult, mainLinePinned, rootNodeId, shareNoticePositionKey, showExportFailure, treeNodes, moveStructure, activeLineNodeIds, currentMoveIndex]);

  const handlePickMoveLineFile = useCallback(() => {
    moveLineFileInputRef.current?.click();
  }, []);

  /** An already-read XQF file, loaded straight onto the board with variations and notes. */
  const handleImportXqf = useCallback((record: XqfRecord, nextGameMode: GameMode = newGameForm.getSnapshot().pendingGameMode) => {
    showImportNotice(null);
    const recordedResult = record.mainLineComplete && record.result !== 'unknown'
      ? recordedResultFromSavedResult(record.result) ?? null : null;
    const metadata = normalizeGameMetadata(record);
    const reportRecovery = () => {
      if (!record.mainLineComplete) {
        showImportNotice('Incomplete XQF main line', 'The original main line could not be recovered completely. Available legal moves were imported without the file\'s game result.');
      } else if (record.refused > 0) {
        showImportNotice(
          `Skipped ${record.refused} ${record.refused === 1 ? 'move' : 'moves'}`,
          `The file holds ${record.refused} ${record.refused === 1 ? 'move' : 'moves'} the rules refuse; each branch stops at the first one.`
        );
      }
    };
    if (record.moves.length === 0 && !record.startFen && !normalizeMoveComment(record.rootComment) && !recordedResult) {
      setMoveLineError('This XQF file holds no moves and no position.');
      return;
    }
    if (record.moves.length === 0) {
      if (handleLoadFenRef.current?.(record.startFen || START_POSITION_FEN, nextGameMode, record.rootComment)) {
        restoreRecordedResult(rootNodeId, recordedResult);
        setGameMetadata(metadata);
        reportRecovery();
      }
      return;
    }

    if (!checkpointBeforeReplaceRef.current()) return;
    stopAnalysis();
    handleCancelReview();
    resetReview();
    setAiMoveError(null);
    const nextWorkspace = workspaceForNewGame(nextGameMode, gameMode);
    if (nextWorkspace) setWorkspaceMode(nextWorkspace);
    setGameMode(nextGameMode);
    const facing = orientationForHuman(nextGameMode);
    if (facing) setOrientation(facing);

    setLoadedSavedStudy(null);
    const loadedNodeIds = loadMoveTree(record.moveTree, record.moves, record.startFen, undefined, record.rootComment);
    restoreRecordedResult(loadedNodeIds[record.moves.length - 1] ?? rootNodeId, recordedResult);
    setGameMetadata(metadata);
    reportRecovery();
    setFenInput('');
    clearFenError();
    setMoveLineInput('');
    setMoveLineFileName('');
    setMoveLineError(null);
    setGraphLoadSweepToken((token) => token + 1);
    closeNewGameMenu();
  }, [newGameForm, showImportNotice, stopAnalysis, handleCancelReview, resetReview, gameMode, loadMoveTree, restoreRecordedResult, rootNodeId, setGameMetadata, setFenInput, clearFenError, setMoveLineInput, setMoveLineFileName, setMoveLineError, closeNewGameMenu]);

  const readMoveLineFile = useCallback(async (file: File) => {
    cancelDirectImport();
    const generation = directImportGenerationRef.current;
    const { moveLineInput, moveLineFileName } = newGameForm.getSnapshot();
    const previous = { text: moveLineInput, name: moveLineFileName };

    if (file.size > MAX_MOVE_IMPORT_TEXT_LENGTH) {
      setMoveLineError('File is too large for direct import. For an annotated PGN, use Library → Import PGN collection, then Open on board.');
      return;
    }

    try {
      setMoveLineError(null);
      setDirectImportBusy(true);
      const bytes = await file.arrayBuffer();
      if (generation !== directImportGenerationRef.current) return;
      const controller = new AbortController();
      directImportControllerRef.current = controller;
      const response = await readDirectImport({ kind: 'file', bytes, name: file.name }, controller.signal);
      if (generation !== directImportGenerationRef.current) return;
      setDirectImportBusy(false);
      if (response.kind === 'xqf') {
        handleImportXqf(response.record);
        return;
      }
      if (response.kind !== 'text') return;
      const text = response.text;
      if (!text.trim()) throw new Error('The file is empty. Choose a game record with moves or a position.');
      if (isMoveImportTextTooLarge(text)) {
        setMoveLineError('File is too large for direct import. For an annotated PGN, use Library → Import PGN collection, then Open on board.');
        return;
      }
      setMoveLineInput(text);
      setMoveLineFileName(file.name);
      if (text !== previous.text || file.name !== previous.name) setMoveLineFileUndo(previous);
      setMoveLineError(null);
    } catch (error) {
      if (generation !== directImportGenerationRef.current) return;
      setDirectImportBusy(false);
      setMoveLineError(error instanceof Error ? error.message : 'Could not read file');
    }
  }, [cancelDirectImport, newGameForm, setMoveLineError, setDirectImportBusy, setMoveLineInput, setMoveLineFileName, setMoveLineFileUndo, handleImportXqf]);

  const handleUndoMoveLineFile = useCallback(() => {
    const { moveLineFileUndo } = newGameForm.getSnapshot();
    if (!moveLineFileUndo) return;
    const source = document.activeElement;
    directImportFocusRef.current = document.getElementById('new-game-line-input');
    cancelDirectImport();
    const generation = directImportGenerationRef.current;
    setMoveLineInput(moveLineFileUndo.text);
    setMoveLineFileName(moveLineFileUndo.name);
    setMoveLineError(null);
    setMoveLineFileUndo(null);
    // The Undo button leaves the DOM; refocus after layout unless superseded.
    requestAnimationFrame(() => {
      if (generation !== directImportGenerationRef.current) return;
      const input = document.getElementById('new-game-line-input');
      if (document.activeElement === document.body || document.activeElement === input || document.activeElement === source) input?.focus();
    });
  }, [cancelDirectImport, newGameForm, setMoveLineError, setMoveLineFileName, setMoveLineFileUndo, setMoveLineInput]);

  const handleMoveLineFileChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) void readMoveLineFile(file);
  }, [readMoveLineFile]);

  const handleMoveLineFileDrop = useCallback((event: React.DragEvent<HTMLTextAreaElement>) => {
    setMoveLineFileDragActive(false);
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.currentTarget.focus();
    const file = event.dataTransfer.files[0];
    if (event.dataTransfer.files.length !== 1 || !file) {
      cancelDirectImport();
      setMoveLineError('Drop one game file at a time.');
      return;
    }
    void readMoveLineFile(file);
  }, [cancelDirectImport, readMoveLineFile, setMoveLineError, setMoveLineFileDragActive]);

  const handleCopyFen = useCallback(async () => {
    const request = ++exportRequestRef.current;
    clearToastTimer(copiedFenToastTimerRef);
    setCopiedFenToast(false);
    const ok = await copyToClipboard(currentFen);
    if (request !== exportRequestRef.current) return;
    if (!ok) {
      showExportFailure('copy-fen');
      return;
    }
    clearExportFailure();
    if (copiedFenToastTimerRef.current !== null) {
      window.clearTimeout(copiedFenToastTimerRef.current);
    }
    setCopiedFenToast(true);
    copiedFenToastTimerRef.current = window.setTimeout(() => {
      copiedFenToastTimerRef.current = null;
      setCopiedFenToast(false);
    }, 2000);
  }, [clearExportFailure, currentFen, showExportFailure]);

  // The numbered record is formatted on Copy, not on every navigation step.
  const canCopyRecord = currentMoveIndex >= 0 && moveHistory.length > 0;

  /**
   * Draft of the current move's note, committed on blur, on navigation and 600ms after
   * typing stops, so keystrokes do not re-render the tree or rewrite storage.
   */
  const [moveCommentDraft, setMoveCommentDraft] = useState('');
  const [moveCommentRestoreVersion, setMoveCommentRestoreVersion] = useState(0);
  const moveCommentEditRef = useRef<{ gameIdentity: object; nodeId: string; draft: string } | null>(null);
  const moveCommentTimerRef = useRef<number | null>(null);
  const treeNodesRef = useRef(treeNodes);
  // Synced in a layout effect declared before its reader, so a new move's tree is
  // visible when the note below loads.
  useLayoutEffect(() => {
    treeNodesRef.current = treeNodes;
  }, [treeNodes]);

  const commitMoveComment = useCallback(() => {
    if (moveCommentTimerRef.current !== null) {
      window.clearTimeout(moveCommentTimerRef.current);
      moveCommentTimerRef.current = null;
    }
    const pending = moveCommentEditRef.current;
    if (pending?.gameIdentity === gameIdentity) setNodeComment(pending.nodeId, pending.draft);
  }, [gameIdentity, setNodeComment]);

  const handleMoveCommentChange = useCallback((value: string) => {
    // Keep an opponent reply from changing the selected note mid-sentence.
    if (isAiTurn && !paused) {
      const editor = document.getElementById('move-comment-input');
      pause();
      // Pausing can resize the bottom bar; re-reveal the field after layout.
      requestAnimationFrame(() => {
        if (editor && editor === document.activeElement) editor.scrollIntoView({ block: 'center', inline: 'nearest' });
      });
    }
    setMoveCommentDraft(value);
    if (moveCommentEditRef.current) moveCommentEditRef.current.draft = value;
    if (moveCommentTimerRef.current !== null) window.clearTimeout(moveCommentTimerRef.current);
    moveCommentTimerRef.current = window.setTimeout(() => {
      moveCommentTimerRef.current = null;
      const pending = moveCommentEditRef.current;
      if (pending?.gameIdentity === gameIdentity) setNodeComment(pending.nodeId, pending.draft);
    }, 600);
  }, [gameIdentity, isAiTurn, pause, paused, setNodeComment]);

  // Flush the edited note before loading the next one. The tree is read via a ref so
  // typing does not re-run this. Layout effect: a passive one could erase a quick paste.
  useLayoutEffect(() => {
    const previous = moveCommentEditRef.current;
    if (moveCommentTimerRef.current !== null) {
      window.clearTimeout(moveCommentTimerRef.current);
      moveCommentTimerRef.current = null;
    }
    // Node IDs restart on load. Never write an old game's draft into a new
    // tree, even if both games happen to select the same node ID.
    if (previous?.gameIdentity === gameIdentity && previous.nodeId !== currentNodeId) {
      setNodeComment(previous.nodeId, previous.draft);
    }
    const editableNodeId = currentNodeId;
    const stored = editableNodeId === rootNodeId ? treeNodesRef.current[rootNodeId]?.comment ?? ''
      : editableNodeId ? treeNodesRef.current[editableNodeId]?.record?.comment ?? '' : '';
    moveCommentEditRef.current = editableNodeId ? { gameIdentity, nodeId: editableNodeId, draft: stored } : null;
    setMoveCommentDraft(stored);
  }, [currentNodeId, gameIdentity, moveCommentRestoreVersion, rootNodeId, setNodeComment]);

  useEffect(() => () => {
    if (moveCommentTimerRef.current !== null) window.clearTimeout(moveCommentTimerRef.current);
  }, []);

  // While a game is being played, notes, game details and the result editor wait until it
  // ends or the reader switches to Analysis; no target means no note can be opened.
  const noteEditorsHidden = workspaceMode === 'play' && !gameResult;
  const moveCommentTarget = noteEditorsHidden ? null : currentNodeId === rootNodeId ? 'starting position'
    : currentNodeId ? nodeLabel(currentNodeId, rootNodeId, treeNodes, notationStyle, rootFen) : null;
  const canSaveCurrentPosition = !libraryWritePending && (moveHistory.length > 0 || rootFen !== START_POSITION_FEN
    || hasMoveTreeMoves || Boolean(rootResult || (currentNodeId === rootNodeId ? normalizeMoveComment(moveCommentDraft) : rootComment)) || hasGameMetadata);
  const studyNotes = useMemo(() => collectStudyNotes(treeNodes, rootNodeId), [treeNodes, rootNodeId]);
  const studyNotesViewRef = useRef<{ identity: object; state: StudyNotesViewState } | null>(null);
  const rememberStudyNotesView = useCallback((identity: object, state: StudyNotesViewState) => {
    studyNotesViewRef.current = { identity, state };
  }, []);
  const handleCopyRecord = useCallback(async () => {
    const request = ++exportRequestRef.current;
    clearToastTimer(copiedRecordToastTimerRef);
    setCopiedRecordToast(false);
    const recordText = formatRecordText(moveHistory.slice(0, currentMoveIndex + 1), rootFen, notationStyle);
    if (!recordText) return;
    const ok = await copyToClipboard(recordText);
    if (request !== exportRequestRef.current) return;
    if (!ok) {
      showExportFailure('copy-record');
      return;
    }
    clearExportFailure();
    if (copiedRecordToastTimerRef.current !== null) {
      window.clearTimeout(copiedRecordToastTimerRef.current);
    }
    setCopiedRecordToast(true);
    copiedRecordToastTimerRef.current = window.setTimeout(() => {
      copiedRecordToastTimerRef.current = null;
      setCopiedRecordToast(false);
    }, 2000);
  }, [clearExportFailure, currentMoveIndex, moveHistory, notationStyle, rootFen, showExportFailure]);

  const handleCopyPvLine = useCallback(async (lineIndex: number, moves: string[]) => {
    const request = ++exportRequestRef.current;
    clearToastTimer(copiedPvTimerRef);
    setCopiedPvIndex(null);
    const rawLine = moves.filter(Boolean).join(' ').trim();
    if (!rawLine) return;
    const ok = await copyToClipboard(rawLine);
    if (request !== exportRequestRef.current) return;
    if (!ok) {
      showExportFailure(`copy-pv-${lineIndex}`);
      return;
    }

    clearExportFailure();
    if (copiedPvTimerRef.current !== null) {
      window.clearTimeout(copiedPvTimerRef.current);
    }
    setCopiedPvIndex(lineIndex);
    copiedPvTimerRef.current = window.setTimeout(() => {
      copiedPvTimerRef.current = null;
      setCopiedPvIndex(null);
    }, 1800);
  }, [clearExportFailure, showExportFailure]);

  /**
   * Search this position as deep as a bounded wait allows. Shares the live searches' queue
   * and tag, so changing position cancels it.
   */
  // Deep dive and threat are mutually exclusive (see `canShowThreat`): otherwise stopping
  // the threat would queue a primary search over the deep one.
  const canDeepDive = isReady && engineEnabled && !isAiTurn
    && reviewStatus !== 'running' && !threatActive && (!candidatePickerOpen || candidateActive);

  /**
   * Pass the move and let the engine answer: what is the threat? Unavailable in check
   * (`passMoveFen` refuses). Bare `position fen`: no move reaches this position, so there
   * is no repetition history to send.
   */
  const threatFen = useMemo(() => passMoveFen(currentFen), [currentFen]);
  // A background tab cancels searches, so hide the threat card rather than leave it on
  // "Searching…".
  const canShowThreat = isReady && engineEnabled && !isAiTurn && isPageVisible
    && reviewStatus !== 'running' && !deepDiveActive && !candidatePickerOpen && Boolean(threatFen);

  const stopThreat = useCallback(() => {
    // Live analysis restarts only from `idle`; without this the eval bar and candidates
    // stay blank after a threat. Kept outside the state updater (dev runs updaters twice).
    analysisStageRef.current = 'idle';
    setThreatActive(false);
  }, []);

  const runThreatSearch = useCallback(() => {
    if (!canShowThreat || !threatFen) return;
    analysisStageRef.current = 'settled';
    setThreatActive(true);
    queueSearch(
      `position fen ${threatFen}`,
      liveAnalysisPolicy.primary.goCmd,
      0,
      makeThreatTag(analysisRequestKey),
    );
  }, [analysisRequestKey, canShowThreat, liveAnalysisPolicy.primary.goCmd, queueSearch, threatFen]);

  // Session identity too: a fast restart can skip the isReady=false render.
  useEffect(() => {
    setThreatActive(false);
  }, [analysisRequestKey, engineBootKey, readySessionId]);

  // Anything that takes the engine away also ends the threat, which lets live analysis
  // restart.
  useEffect(() => {
    if (threatActive && !canShowThreat) stopThreat();
  }, [canShowThreat, stopThreat, threatActive]);

  const canCompareCandidates = isReady && engineEnabled && !isAiTurn && !gameResult && isPageVisible
    && reviewStatus !== 'running' && !deepDiveActive && !threatActive;
  const candidateBudgetLabel = `Up to ${liveAnalysisPolicy.primary.moveTimeMs / 1000}s · target depth ${liveAnalysisPolicy.primary.depth}`;

  const leaveCandidateSearch = useCallback(() => {
    if (!candidateActiveKeyRef.current) return;
    candidateActiveKeyRef.current = '';
    setCandidateSearch(null);
    setDeepDiveActive(false);
    analysisStageRef.current = 'idle';
    activeAnalysisRequestRef.current = '';
    clearAnalysisDeepenTimer();
    clearQueuedSearch();
    clearPvLines();
    if (parseCandidateTag(getActiveSearchTag())) stopSearch();
  }, [clearAnalysisDeepenTimer, clearPvLines, clearQueuedSearch, getActiveSearchTag, setDeepDiveActive, stopSearch]);

  const closeCandidatePicker = useCallback(() => {
    leaveCandidateSearch();
    setCandidatePickerOpen(false);
    candidateButtonRef.current?.focus({ preventScroll: true });
  }, [leaveCandidateSearch]);

  const openCandidatePicker = useCallback(() => {
    if (!canCompareCandidates) return;
    setAnalysisTab('engine');
    setMobileAnalysisTab('engine');
    setMobileView('analysis');
    setCandidatePickerOpen(true);
  }, [canCompareCandidates]);

  const compareCandidateMoves = useCallback((moves: string[], deep = false) => {
    if (!canCompareCandidates) return;
    const go = deep ? deepSearchMode === 'infinite' ? 'go infinite' : deepDiveBudget.goCmd : liveAnalysisPolicy.primary.goCmd;
    const goCmd = candidateGoCommand(go, moves, board, sideToMove);
    if (!goCmd) return;
    const key = `${analysisRequestKey}::candidates:${moves.join(',')}::run:${++candidateRunRef.current}`;
    candidateActiveKeyRef.current = key;
    candidateRequestKeyRef.current = analysisRequestKey;
    activeAnalysisRequestRef.current = '';
    analysisStageRef.current = 'settled';
    applyBestMoveRef.current = false;
    clearAnalysisDeepenTimer();
    clearPvLines();
    clearWdl();
    setDeepDiveActive(deep);
    const budgetLabel = deep
      ? deepSearchMode === 'infinite' ? 'Until stopped' : `Up to ${deepDiveBudget.moveTimeMs / 1000}s · target depth ${deepDiveBudget.depth}`
      : candidateBudgetLabel;
    setCandidateSearch({ requestKey: analysisRequestKey, key, moves: [...moves], completed: false, backgroundAllowed: deep, budgetLabel });
    // Options before the search, so the predecessor stops before MultiPV changes.
    currentMultiPvRef.current = moves.length;
    currentShowWdlRef.current = false;
    setOption('MultiPV', moves.length);
    setOption('UCI_ShowWDL', false);
    queueSearch(currentPositionCommand, goCmd, 0, makeCandidateTag(key));
  }, [analysisRequestKey, board, canCompareCandidates, candidateBudgetLabel, clearAnalysisDeepenTimer, clearPvLines, clearWdl,
    currentPositionCommand, deepDiveBudget, deepSearchMode, liveAnalysisPolicy.primary.goCmd, queueSearch, setDeepDiveActive, setOption, sideToMove]);

  useEffect(() => {
    candidateActiveKeyRef.current = '';
    setCandidateSearch(null);
  }, [analysisRequestKey, engineRestartToken, readySessionId]);
  useEffect(() => { setCandidatePickerOpen(false); }, [currentPositionCommand]);
  useEffect(() => {
    if (!engineEnabled || !isReady || isAiTurn || gameResult || reviewStatus === 'running' || (!isPageVisible && !retainCandidateInBackground)) {
      leaveCandidateSearch();
    }
  }, [engineEnabled, gameResult, isAiTurn, isPageVisible, isReady, leaveCandidateSearch, retainCandidateInBackground, reviewStatus]);

  const stopDeepDive = useCallback(() => {
    // Also cancel a search still waiting on its predecessor's bestmove.
    clearQueuedSearch();
    stopSearch();
    setDeepDiveActive(false);
    analysisStageRef.current = 'settled';
    setCandidateSearch(previous => previous ? { ...previous, completed: true } : previous);
  }, [clearQueuedSearch, setDeepDiveActive, stopSearch]);

  const runDeepDive = useCallback(() => {
    if (!isReady || !engineEnabled || isAiTurn || reviewControllerRef.current.active) return;
    if (candidateActive && candidateSearch) {
      compareCandidateMoves(candidateSearch.moves, true);
      return;
    }
    analysisStageRef.current = 'deep-pending';
    setDeepDiveActive(true);
    queueSearch(
      currentPositionCommand,
      deepSearchMode === 'infinite' ? 'go infinite' : deepDiveBudget.goCmd,
      0,
      makeAnalysisTag('deep', analysisRequestKey),
    );
  }, [analysisRequestKey, candidateActive, candidateSearch, compareCandidateMoves, currentPositionCommand, deepDiveBudget.goCmd, deepSearchMode, engineEnabled, isAiTurn, isReady, queueSearch, setDeepDiveActive]);
  const deepSearchLimitText = deepSearchMode === 'infinite'
    ? 'until stopped'
    : `for up to ${Math.round(deepDiveBudget.moveTimeMs / 1000)}s`;

  /**
   * Ask the engine for the human's move in an AI game. Shares the opponent's queue, and
   * it is the human's turn, so they cannot collide.
   */
  const canHint = aiPlayActive && !isAiTurn && !gameResult && isReady && !paused
    && !isSearching && !isSearchQueued && !hintPending;
  const runHint = useCallback(() => {
    if (!canHint) return;
    setHintMove(null);
    setHintUnavailable(false);
    setHintPending(true);
    queueSearch(currentPositionCommand, HINT_GO_CMD, 0, makeHintTag(currentPositionCommand));
  }, [canHint, currentPositionCommand, queueSearch]);

  useEffect(() => {
    // Hints belong to this position and engine session; a dead worker never clears
    // hintPending.
    setHintMove(null);
    setHintPending(false);
    setHintUnavailable(false);
  }, [currentNodeId, aiPlayActive, engineBootKey, readySessionId, isReady]);

  const hintText = useMemo(() => {
    if (hintPending) return 'Thinking of a hint…';
    if (hintUnavailable) return 'No hint available. Try again.';
    if (!hintMove) return null;
    return `Hint: ${formatLineInStyle(board, [hintMove], notationStyle, 1)}`;
  }, [board, hintMove, hintPending, hintUnavailable, notationStyle]);

  const handleClearEngineHash = useCallback(() => {
    if (clearedHashTimerRef.current !== null) {
      window.clearTimeout(clearedHashTimerRef.current);
      clearedHashTimerRef.current = null;
    }
    if (isSearching || isSearchQueued) {
      setEngineHashFeedback('queued');
      return;
    }
    setOption('Clear Hash');
    setEngineHashFeedback('cleared');
    clearedHashTimerRef.current = window.setTimeout(() => {
      clearedHashTimerRef.current = null;
      setEngineHashFeedback(null);
    }, 1800);
  }, [isSearchQueued, isSearching, setOption]);

  useEffect(() => {
    if (engineHashFeedback !== 'queued') return;
    if (!isReady) {
      setEngineHashFeedback(null);
      return;
    }
    if (isSearching || isSearchQueued) return;

    if (clearedHashTimerRef.current !== null) {
      window.clearTimeout(clearedHashTimerRef.current);
    }
    setOption('Clear Hash');
    setEngineHashFeedback('cleared');
    clearedHashTimerRef.current = window.setTimeout(() => {
      clearedHashTimerRef.current = null;
      setEngineHashFeedback(null);
    }, 1800);
  }, [engineHashFeedback, isReady, isSearchQueued, isSearching, setOption]);

  const handleRestartEngine = useCallback(() => {
    applyBestMoveRef.current = false;
    activeAnalysisRequestRef.current = '';
    analysisStageRef.current = 'idle';
    engineRecoveryTimestampsRef.current = [];
    clearAnalysisDeepenTimer();
    clearQueuedSearch();
    setEngineSafetyBootLevel(0);
    setEngineNotice({ tone: 'warning', text: 'Restarting engine' });
    restartEngine();
  }, [clearAnalysisDeepenTimer, clearQueuedSearch, restartEngine]);

  const handlePlayPvMove = useCallback((uci: string | undefined) => {
    if (!uci || gameResult) return;
    clearBoardMarkers();
    applyUciMove(uci);
    setAnalysisTab('tree');
    setMobileAnalysisTab('moves');
  }, [applyUciMove, clearBoardMarkers, gameResult]);

  /**
   * Play an engine line up to the chosen move. The panel stays, since the next line to
   * click is the one reported for the new position.
   */
  const handlePlayPvLine = useCallback((moves: string[], count: number) => {
    if (gameResult || isAiTurn || count <= 0) return;
    clearBoardMarkers();
    applyUciLineAtNode(currentNodeId, moves.slice(0, count));
  }, [applyUciLineAtNode, clearBoardMarkers, currentNodeId, gameResult, isAiTurn]);

  const openPhoneEngineLines = useCallback(() => {
    setMobileAnalysisTab('engine');
    setMobileView('analysis');
  }, []);

  const handleKeepPvLine = useCallback((moves: string[]) => {
    if (!isReady || gameResult || isAiTurn || reviewStatus === 'running') return;
    const result = keepUciLineAtNode(currentNodeId, moves, analysisForLine(moves));
    showImportNotice(result === 'kept'
      ? 'Engine line kept in the move tree.'
      : result === 'full'
        ? `Study limit reached (${MAX_SAVED_TREE_NODES.toLocaleString('en-US')} moves). Remove a variation before keeping another line.`
        : result === 'line-full'
          ? 'Line limit reached (1,024 moves). Step back before keeping another engine line.'
        : 'The complete engine line is not legal here. Nothing was added.');
  }, [analysisForLine, currentNodeId, gameResult, isAiTurn, isReady, keepUciLineAtNode, reviewStatus, showImportNotice]);

  const handlePlayBookMove = useCallback((uci: string) => {
    if (!uci || gameResult || isAiTurn) return;
    clearBoardMarkers();
    applyUciMove(uci);
    setAnalysisTab('tree');
    setMobileAnalysisTab('moves');
  }, [applyUciMove, clearBoardMarkers, gameResult, isAiTurn]);

  const handlePlayReviewBestMove = useCallback((nodeId: string, bestMove: string) => {
    const parentNodeId = treeNodes[nodeId]?.parentId;
    if (!parentNodeId || !bestMove || gameResult) return;
    clearBoardMarkers();
    const moved = applyUciMoveAtNode(parentNodeId, bestMove);
    if (moved) {
      setAnalysisTab('tree');
      setMobileAnalysisTab('moves');
    }
  }, [applyUciMoveAtNode, clearBoardMarkers, gameResult, treeNodes]);

  const handlePracticeReviewMoment = useCallback((nodeId: string) => {
    const parentNodeId = treeNodes[nodeId]?.parentId;
    if (!parentNodeId) return;
    const practiceMoves = getNodeMoves(parentNodeId);
    const practiceSide = getNodeFen(parentNodeId).trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';

    if (!checkpointBeforeReplaceRef.current()) return;
    stopAnalysis();
    handleCancelReview();
    resetReview();
    setGameResult(null);
    setAiMoveError(null);
    setPaused(false);
    setGameMode(practiceSide === 'w' ? 'PvAI-Black' : 'PvAI-Red');
    setOrientation(practiceSide === 'w' ? 'red' : 'black');
    setWorkspaceMode('play');
    setLoadedSavedStudy(null);
    loadMoves(practiceMoves, rootFen, undefined, treeNodes[rootNodeId]?.comment);
    setGameMetadata(gameMetadata);
    setAnalysisTab('tree');
    setMobileAnalysisTab('moves');
    setGraphLoadSweepToken((token) => token + 1);
    setMobileView('board');
  }, [gameMetadata, setGameMetadata, getNodeFen, getNodeMoves, handleCancelReview, loadMoves, resetReview, rootFen, rootNodeId, setGameResult, stopAnalysis, treeNodes]);

  /**
   * Learn from mistakes: walk the key moments, put the position before each on the board
   * with engine arrows hidden, and grade the reader's move on the review's scale.
   * Attempts stay in the tree as variations.
   */
  const [drill, setDrill] = useState<MistakeDrillState | null>(null);
  const drillMoments = useMemo(
    () => (reviewStatus === 'done' && reviewSummary ? orderDrillMoments(reviewSummary.keyMoments) : []),
    [reviewStatus, reviewSummary]
  );
  const canStartDrill = engineEnabled && drillMoments.length > 0;
  const drillMoment = drill && !drill.finished ? drill.moments[drill.index] ?? null : null;
  const drillParentNodeId = !drillMoment ? null
    : drill?.source === 'queue' ? rootNodeId
    : treeNodes[drillMoment.nodeId]?.parentId ?? null;
  const [puzzleSession, setPuzzleSession] = useState<{ cardIds: string[]; index: number; found: number } | null>(null);
  const drillAsking = Boolean(drillMoment && !drill?.verdict);

  const askDrillMoment = useCallback((moment: ReviewKeyMoment) => {
    jumpToNode(treeNodes[moment.nodeId]?.parentId ?? rootNodeId);
  }, [jumpToNode, rootNodeId, treeNodes]);

  const startMistakeDrill = useCallback(() => {
    if (drillMoments.length === 0) return;
    setDrill({ moments: drillMoments, index: 0, attempt: null, verdict: null, found: 0, finished: false });
    askDrillMoment(drillMoments[0]);
    setMobileView('board');
  }, [askDrillMoment, drillMoments]);

  const nextDrillMoment = useCallback(() => {
    if (!drill) return;
    const found = drill.found + (isDrillSuccess(drill.verdict) ? 1 : 0);
    const index = drill.index + 1;
    if (index >= drill.moments.length) {
      setDrill({ ...drill, found, index, attempt: null, verdict: null, finished: true });
      return;
    }
    setDrill({ ...drill, found, index, attempt: null, verdict: null });
    askDrillMoment(drill.moments[index]);
  }, [askDrillMoment, drill]);

  // The engine's and the game's moves grade immediately; others wait for the evaluation
  // via drillJudgeRef.
  useEffect(() => {
    if (!drill || drill.finished || drill.verdict || drill.attempt || !drillMoment || !drillParentNodeId) return;
    if (currentNodeId === drillParentNodeId) return;
    const node = treeNodes[currentNodeId];
    if (!node?.record || node.parentId !== drillParentNodeId) return;
    const uci = node.record.uci;
    setDrill({ ...drill, attempt: { nodeId: currentNodeId, uci }, verdict: judgeDrillAttempt(drillMoment, uci, null) });
  }, [currentNodeId, drill, drillMoment, drillParentNodeId, treeNodes]);

  drillJudgeRef.current = (evalScore, hasExactEvaluation) => {
    if (!drill || drill.finished || (drill.verdict && drill.verdict.kind !== 'unavailable') || !drill.attempt || !drillMoment) return;
    if (currentNodeId !== drill.attempt.nodeId) return;
    const verdict = judgeCompletedDrillAttempt(drillMoment, drill.attempt.uci, evalScore, hasExactEvaluation);
    setDrill({ ...drill, verdict });
  };

  const canRetryDrillAnalysis = canDeepDive && !candidatePickerOpen && currentNodeId === drill?.attempt?.nodeId;
  const retryDrillAnalysis = useCallback(() => {
    if (!drill || !canRetryDrillAnalysis) return;
    setDrill({ ...drill, verdict: null });
    runDeepDive();
  }, [canRetryDrillAnalysis, drill, runDeepDive]);

  // Review drills end with the review; queue drills load their own position.
  useEffect(() => {
    if (drill && drill.source !== 'queue' && reviewStatus !== 'done') setDrill(null);
  }, [drill, reviewStatus]);

  const drillCopy = useMemo(() => {
    if (!drill) return null;
    const fromQueue = drill.source === 'queue';
    if (drill.finished) {
      return fromQueue && puzzleSession
        ? {
            headline: t('drill.done', { found: puzzleSession.found, total: puzzleSession.cardIds.length }),
            detail: t('drill.doneQueue'),
          }
        : {
            headline: t('drill.done', { found: drill.found, total: drill.moments.length }),
            detail: t('drill.doneReview'),
          };
    }
    if (!drillMoment) return null;
    const side = drillMoment.side === 'red' ? t('side.red') : t('side.black');
    // Queue drills are asked from the root, so format from that board.
    const formatDrillMove = (uci: string) => fromQueue
      ? notationStyle === 'uci' ? formatUciMove(uci) : formatMoveInStyle(rootBoardSnapshot, uci, notationStyle)
      : formatReviewMoveText(drillMoment.nodeId, uci);
    const bestText = drillMoment.bestMove ? formatDrillMove(drillMoment.bestMove) : '';
    const attemptText = drill.attempt ? formatDrillMove(drill.attempt.uci) : '';
    const verdict = drill.verdict;
    if (!verdict) {
      return drill.attempt
        ? { headline: t('drill.checking'), detail: t('drill.played', { side, move: attemptText }) }
        : fromQueue
          ? {
              headline: t('drill.askQueue', { side }),
              detail: t('drill.askQueueDetail', {
                source: drillMoment.note,
                move: formatDrillMove(drillMoment.playedMove),
                quality: t(`qualityArticle.${drillMoment.quality}`),
              }),
            }
          : {
              headline: t('drill.askGame', { side }),
              detail: t('drill.askGameDetail', { ply: drillMoment.ply, quality: t(`qualityArticle.${drillMoment.quality}`) }),
            };
    }
    switch (verdict.kind) {
      case 'unavailable':
        return {
          headline: t('drill.notGraded'),
          detail: verdict.reason === 'bound' ? t('drill.notGradedBound') : t('drill.notGradedMissing'),
        };
      case 'best':
        return { headline: t('drill.best', { move: attemptText }), detail: '' };
      case 'good':
        return {
          headline: t('drill.good', { move: attemptText }),
          detail: t('drill.goodDetail', { loss: formatWinPercentLoss(verdict.winPercentLoss), move: bestText }),
        };
      case 'wrong':
        return {
          headline: t('drill.wrong', { move: attemptText }),
          detail: t('drill.wrongDetail', { quality: t(`quality.${verdict.quality}`), loss: formatWinPercentLoss(verdict.winPercentLoss) }),
        };
      case 'repeat':
        return { headline: t(fromQueue ? 'drill.repeatQueue' : 'drill.repeatGame', { move: attemptText }), detail: t('drill.repeatDetail') };
      case 'shown':
        return { headline: t('drill.shown', { move: bestText }), detail: '' };
    }
  }, [drill, drillMoment, formatReviewMoveText, notationStyle, puzzleSession, rootBoardSnapshot, t]);
  const drillVerdictKind = drill
    ? drill.finished ? 'finished' : drill.verdict?.kind ?? (drill.attempt ? 'pending' : 'asking')
    : null;
  const drillIsLast = drill?.source === 'queue'
    ? Boolean(puzzleSession && puzzleSession.index >= puzzleSession.cardIds.length - 1)
    : Boolean(drill && drill.index >= drill.moments.length - 1);

  const handleApplyEditedPosition = useCallback((fen: string) => {
    setShowBoardEditor(false);
    setEditorSeed(null);
    // The editor only offers Done for a legal position. Mode: New Game choice, else current.
    handleLoadFenRef.current?.(fen, editorGameMode ?? gameMode);
  }, [editorGameMode, gameMode]);


  const handleLoadFen = useCallback((fen: string, nextGameMode: GameMode = gameMode, note?: string, options?: { skipCheckpoint?: boolean }) => {
    if (!options?.skipCheckpoint && !describeFenProblem(fen.trim()) && !checkpointBeforeReplaceRef.current()) return false;
    const ok = loadFen(fen.trim(), note);
    if (!ok) {
      // No timer: the specific message stays until the reader edits the field or the dialog
      // opens or closes.
      if (fenErrorTimerRef.current !== null) {
        window.clearTimeout(fenErrorTimerRef.current);
        fenErrorTimerRef.current = null;
      }
      setFenError(
        describeFenProblem(fen.trim())
          ?? 'FEN must describe a legal Xiangqi position with both generals and a side to move.'
      );
      return false;
    }
    setLoadedSavedStudy(null);
    stopAnalysis();
    handleCancelReview();
    resetReview();
    setAiMoveError(null);
    const nextWorkspace = workspaceForNewGame(nextGameMode, gameMode);
    if (nextWorkspace) setWorkspaceMode(nextWorkspace);
    setGameMode(nextGameMode);
    const facing = orientationForHuman(nextGameMode);
    if (facing) setOrientation(facing);
    setFenInput('');
    clearFenError();
    closeNewGameMenu();
    return true;
  }, [clearFenError, closeNewGameMenu, gameMode, handleCancelReview, loadFen, resetReview, setFenError, setFenInput, stopAnalysis]);

  const handleLoadFenRef = useRef<typeof handleLoadFen | null>(null);
  handleLoadFenRef.current = handleLoadFen;

  /**
   * Saved mistakes (utils/mistakeQueue): fed by finished reviews, drawn by the Train tab,
   * asked through the drill banner from the root.
   */
  const { cards: mistakeCards, update: updateMistakeQueue } = useMistakeQueue();
  const trainVisible = leftPanelTab === 'train' && (isMobile ? mobileView === 'analysis' && mobileAnalysisTab === 'train' : leftPanelOpen);
  const [queueClock, setQueueClock] = useState(() => Date.now());
  useEffect(() => {
    if (!trainVisible) return;
    setQueueClock(Date.now());
    const timer = window.setInterval(() => setQueueClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [trainVisible]);
  const dueMistakeCount = useMemo(() => dueMistakes(mistakeCards, queueClock).length, [mistakeCards, queueClock]);
  const nextMistakeDueAt = useMemo(() => nextDueAt(mistakeCards), [mistakeCards]);

  const previousReviewStatusRef = useRef(reviewStatus);
  useEffect(() => {
    const previous = previousReviewStatusRef.current;
    previousReviewStatusRef.current = reviewStatus;
    // Only a review that just ran adds cards; reopening a saved one does not.
    if (previous !== 'running' || reviewStatus !== 'done' || !reviewSummary || gameMode === 'AIvAI') return;
    const humanSide = gameMode === 'PvAI-Black' ? 'red' : gameMode === 'PvAI-Red' ? 'black' : null;
    const reviewedOn = new Date(reviewSummary.reviewedAt).toLocaleDateString(i18n.locale === 'en' ? undefined : i18n.locale, { day: 'numeric', month: 'short' });
    const mistakes: NewMistake[] = [];
    for (const moment of reviewSummary.keyMoments) {
      if (moment.quality === 'inaccuracy' || !moment.bestMove) continue;
      if (humanSide && moment.side !== humanSide) continue;
      const parentId = treeNodes[moment.nodeId]?.parentId;
      if (!parentId) continue;
      mistakes.push({
        fen: getNodeFen(parentId),
        side: moment.side,
        bestMove: moment.bestMove,
        playedMove: moment.playedMove,
        quality: moment.quality,
        evalBefore: moment.evalBefore,
        source: t('train.source', { date: reviewedOn, move: Math.ceil(moment.ply / 2) }),
      });
    }
    if (mistakes.length > 0) updateMistakeQueue((cards) => addMistakes(cards, mistakes, Date.now()));
  }, [gameMode, getNodeFen, i18n.locale, reviewStatus, reviewSummary, t, treeNodes, updateMistakeQueue]);

  const askPuzzleCard = useCallback((card: MistakeCard, first: boolean) => {
    if (!handleLoadFen(card.fen, 'PvP', undefined, { skipCheckpoint: !first })) return false;
    startEngineAnalysis();
    const moment: ReviewKeyMoment = {
      nodeId: '',
      moveIndex: 0,
      jumpTarget: 0,
      ply: 0,
      side: card.side,
      quality: card.quality === 'blunder' ? 'blunder' : card.quality === 'inaccuracy' ? 'inaccuracy' : 'mistake',
      swing: 0,
      evalBefore: card.evalBefore,
      evalAfter: card.evalBefore,
      bestMove: card.bestMove,
      playedMove: card.playedMove,
      note: card.source || 'A saved mistake',
    };
    setDrill({ moments: [moment], index: 0, attempt: null, verdict: null, found: 0, finished: false, source: 'queue' });
    setMobileView('board');
    return true;
  }, [handleLoadFen, startEngineAnalysis]);

  const startPuzzleSession = useCallback(() => {
    const cards = dueMistakes(mistakeCards, Date.now(), PUZZLE_SESSION_SIZE);
    if (cards.length === 0) return;
    if (!askPuzzleCard(cards[0], true)) return;
    setPuzzleSession({ cardIds: cards.map((card) => card.id), index: 0, found: 0 });
  }, [askPuzzleCard, mistakeCards]);

  const nextPuzzleCard = useCallback(() => {
    if (!drill || drill.source !== 'queue' || !puzzleSession) return;
    const verdict = drill.verdict;
    const found = isDrillSuccess(verdict);
    const cardId = puzzleSession.cardIds[puzzleSession.index];
    // A skip, or an ungradable move, leaves the card in place.
    const graded = verdict !== null && verdict.kind !== 'unavailable';
    if (graded) {
      const now = Date.now();
      updateMistakeQueue((cards) => {
        const card = cards.find((entry) => entry.id === cardId);
        return card ? replaceCard(cards, gradeMistake(card, found, now)) : cards;
      });
    }
    const session = { ...puzzleSession, found: puzzleSession.found + (found ? 1 : 0) };
    let index = session.index + 1;
    while (index < session.cardIds.length) {
      const card = mistakeCards.find((entry) => entry.id === session.cardIds[index]);
      if (card && askPuzzleCard(card, false)) {
        setPuzzleSession({ ...session, index });
        return;
      }
      index += 1;
    }
    setPuzzleSession({ ...session, index: session.cardIds.length });
    setDrill({ ...drill, attempt: null, verdict: null, found: session.found, finished: true });
  }, [askPuzzleCard, drill, mistakeCards, puzzleSession, updateMistakeQueue]);

  // A queue drill ends when another position is loaded.
  useEffect(() => {
    if (drill?.source !== 'queue' || drill.finished || !puzzleSession) return;
    const cardId = puzzleSession.cardIds[puzzleSession.index];
    const card = mistakeCards.find((entry) => entry.id === cardId);
    if (!card || card.fen.split(' ').slice(0, 2).join(' ') !== rootFen.split(' ').slice(0, 2).join(' ')) {
      setDrill(null);
      setPuzzleSession(null);
    }
  }, [drill, mistakeCards, puzzleSession, rootFen]);

  const playClassicEndgame = useCallback((endgame: ClassicEndgame) => {
    if (!handleLoadFen(endgame.fen, 'PvAI-Black', `${endgame.chinese} ${endgame.name}: ${endgame.lesson}`)) return;
    setLeftPanelTab('graph');
    setMobileView('board');
  }, [handleLoadFen]);

  const handleImportMoveLine = useCallback(async (text: string, nextGameMode: GameMode = newGameForm.getSnapshot().pendingGameMode) => {
    cancelDirectImport();
    showImportNotice(null);
    setMoveLineError(null);
    const generation = directImportGenerationRef.current;
    const controller = new AbortController();
    directImportControllerRef.current = controller;
    setDirectImportBusy(true);
    let response;
    try { response = await readDirectImport({ kind: 'plan', text, fen: newGameForm.getSnapshot().fenInput }, controller.signal); }
    catch (error) {
      if (generation !== directImportGenerationRef.current) return;
      setDirectImportBusy(false);
      setMoveLineError(error instanceof Error ? error.message : 'Could not read this game.');
      return;
    }
    if (generation !== directImportGenerationRef.current || response.kind !== 'plan') return;
    setDirectImportBusy(false);
    const { plan, metadata } = response;
    if (plan.kind === 'error') {
      setMoveLineError(plan.message);
      return;
    }
    if (plan.kind === 'diagram') {
      if (handleLoadFen(plan.startFen, nextGameMode, plan.rootComment)) {
        restoreRecordedResult(rootNodeId, plan.rootResult);
        setGameMetadata(metadata);
      }
      return;
    }
    const { moves, startFen, importedFromNotation, notationRejected } = plan;

    if (!checkpointBeforeReplaceRef.current()) return;
    stopAnalysis();
    handleCancelReview();
    resetReview();
    setAiMoveError(null);
    const nextWorkspace = workspaceForNewGame(nextGameMode, gameMode);
    if (nextWorkspace) setWorkspaceMode(nextWorkspace);
    setGameMode(nextGameMode);
    const facing = orientationForHuman(nextGameMode);
    if (facing) setOrientation(facing);
    setLoadedSavedStudy(null);
    const loadedNodeIds = (!importedFromNotation && plan.moveTree.length > 0)
      ? loadMoveTree(plan.moveTree, moves, startFen, undefined, plan.rootComment, plan.mainLinePinned)
      : loadMoves(moves, startFen, undefined, plan.rootComment, plan.mainLinePinned);
    restoreRecordedResult(rootNodeId, plan.rootResult);
    restoreRecordedResult(loadedNodeIds[moves.length - 1] ?? rootNodeId, plan.recordedResult, true);
    setGameMetadata(metadata);
    if (notationRejected.length > 0) {
      // Takes precedence over the first-game notice.
      showImportNotice(
        `Stopped at ${notationRejected[0]}`,
        `Imported ${moves.length} ${moves.length === 1 ? 'move' : 'moves'}. The record then reads ${notationRejected[0]}, which names no legal move in the position it had reached, so the rest was not imported.`
      );
    } else if (plan.hadMoreGames) {
      showImportNotice(
        'Imported first game',
        'Imported the first game only. To save several games, open Library → Import PGN collection.'
      );
    }

    // PGN annotations already arrived with plan.moveTree; DhtmlXQ notes are move-indexed.
    if (plan.dhtmlComments.length > 0) {
      const comments = plan.dhtmlComments
        .map(([moveNumber, comment]) => {
          const nodeId = loadedNodeIds[moveNumber - 1];
          return moveNumber >= 1 && nodeId ? { nodeId, comment } : null;
        })
        .filter((update): update is { nodeId: string; comment: string } => Boolean(update));
      if (comments.length > 0) setNodeComments(comments);
    }

    setFenInput('');
    clearFenError();
    setMoveLineInput('');
    setMoveLineFileName('');
    setMoveLineError(null);
    setGraphLoadSweepToken((token) => token + 1);
    closeNewGameMenu();
  }, [newGameForm, cancelDirectImport, showImportNotice, setMoveLineError, setDirectImportBusy, stopAnalysis, handleCancelReview, resetReview, gameMode, loadMoveTree, loadMoves, restoreRecordedResult, rootNodeId, setGameMetadata, setFenInput, clearFenError, setMoveLineInput, setMoveLineFileName, closeNewGameMenu, handleLoadFen, setNodeComments]);

  useEffect(() => {
    if (shareLinkLoadedRef.current || typeof window === 'undefined') return;
    shareLinkLoadedRef.current = true;

    /** Tell the recipient why the link failed; they cannot see the sender's console. */
    const failShareLink = (failure: ShareLinkFailure) => {
      setShareLinkNotice({
        tone: 'warning',
        text: shareLinkHeadline(failure),
        detail: describeShareLinkFailure(failure),
      });
    };

    const params = readShareParams(window.location);
    const rawFen = params.get('fen')?.trim() || undefined;
    const rawMoves = params.get('moves') || '';
    const rawTree = params.get('tree');
    const sharedMoveTree = decodeSavedMoveTreeParam(rawTree);
    const rawMode = params.get('mode');
    const sharedRootComment = normalizeMoveComment(params.get('note'));
    const sharedRootResult = normalizeRecordedResult(params.get('rootResult'));
    if (isMoveImportTextTooLarge(rawMoves)) {
      failShareLink({ kind: 'too-long' });
      logDiagnosticWarning('Ignored oversized shared Xiangqi line.');
      return;
    }
    const moves = extractUciMoveLine(rawMoves);
    const mode = isGameMode(rawMode) ? rawMode : 'PvP';
    // Check the raw text: extraction stops at the cap, so its length cannot tell.
    if (hasTooManyUciMoves(rawMoves)) {
      failShareLink({ kind: 'too-many-moves' });
      logDiagnosticWarning('Ignored oversized shared Xiangqi line.');
      return;
    }
    // Share-link moves are machine-written UCI, so any non-move token means the link was
    // damaged; refuse rather than silently drop moves. Commas and semicolons separate too,
    // for hand-typed links.
    const sharedMoveTokens = rawMoves.trim().split(/[\s,;|]+/).filter(Boolean);
    const unreadableToken = sharedMoveTokens.find((token) => !/^[a-i][0-9][a-i][0-9]$/i.test(token));
    if (unreadableToken !== undefined) {
      failShareLink({ kind: 'unreadable-move', token: unreadableToken.slice(0, 12) });
      logDiagnosticWarning('Ignored shared Xiangqi link with unreadable moves:', rawMoves.slice(0, 80));
      return;
    }
    if (!rawFen && moves.length === 0 && !sharedMoveTree?.length && !sharedRootComment && !sharedRootResult) {
      // Every token parsed, so only an undecodable `tree` parameter remains.
      if (rawTree || rawMoves.trim()) {
        failShareLink({ kind: 'variations-only' });
      }
      return;
    }

    const validation = validateMoveSequence(moves, rawFen);
    if (!validation.ok) {
      failShareLink(validation.reason === 'Invalid start FEN'
        ? { kind: 'bad-start-position', reason: describeFenProblem(rawFen ?? '') ?? undefined }
        : { kind: 'illegal-move', moveNumber: (validation.failedIndex ?? 0) + 1, reason: validation.reason });
      logDiagnosticWarning('Ignored invalid shared Xiangqi link:', validation);
      return;
    }

    const treeValidation = sharedMoveTree?.length ? validateMoveTree(sharedMoveTree, rawFen) : null;
    const sharedTreeContainsLine = sharedMoveTree?.length ? moveTreeContainsLine(sharedMoveTree, moves) : false;
    const canLoadSharedTree = sharedMoveTree?.length ? treeValidation?.ok === true && sharedTreeContainsLine : false;
    const sharedTreePath = decodeSavedTreePathParam(params.get('path'), sharedMoveTree ?? undefined, moves);
    if (params.has('path') && (!canLoadSharedTree || !sharedTreePath)) {
      failShareLink({ kind: 'study-location' });
      return;
    }
    if (sharedMoveTree?.length && treeValidation && !treeValidation.ok && moves.length === 0 && !rawFen) {
      failShareLink({ kind: 'variations-only' });
      logDiagnosticWarning('Ignored invalid shared Xiangqi variation tree:', treeValidation);
      return;
    }

    if (rawTree && !canLoadSharedTree) {
      failShareLink({ kind: 'variations' });
    } else {
      setShareLinkNotice(null);
    }
    if (sharedMoveTree?.length && treeValidation && !treeValidation.ok) {
      logDiagnosticWarning('Ignored invalid shared Xiangqi variation tree:', treeValidation);
    } else if (sharedMoveTree?.length && treeValidation?.ok && !sharedTreeContainsLine) {
      logDiagnosticWarning('Ignored shared Xiangqi variation tree whose main line is missing:', moves.join(' '));
    }
    stopAnalysis();
    handleCancelReview();
    resetReview();
    setAiMoveError(null);
    setGameMode(mode);
    setLoadedSavedStudy(null);
    if (sharedMoveTree?.length && canLoadSharedTree) {
      loadMoveTree(sharedMoveTree, moves, rawFen, undefined, sharedRootComment, params.get('main') === '1', undefined,
        { saved: sharedTreePath });
    } else if (moves.length > 0) {
      loadMoves(moves, rawFen, undefined, sharedRootComment);
    } else if (rawFen || sharedRootComment || sharedRootResult) {
      loadFen(rawFen || START_POSITION_FEN, sharedRootComment);
    }
    restoreRecordedResult(rootNodeId, sharedRootResult);
    setWorkspaceMode('analysis');
    setAnalysisTab('tree');
    setMobileAnalysisTab('moves');
    setMobileView('board');
    setGraphLoadSweepToken((token) => token + 1);
  }, [restoreRecordedResult, rootNodeId, handleCancelReview, loadFen, loadMoves, loadMoveTree, resetReview, stopAnalysis, validateMoveSequence, validateMoveTree]);

  const savedReviewSnapshot = useMemo(() => {
    if (!reviewSummary) return undefined;
    return {
      summary: reviewSummary,
      annotations: reviewedHistory.map((record, moveIndex) => ({
        moveIndex,
        evalScore: record.evalScore,
        evalScoreKind: record.evalScoreKind,
        bestMove: record.bestMove,
        bestLine: record.bestLine,
        quality: record.quality,
        swing: record.swing,
        winPercentLoss: record.winPercentLoss,
        reviewNote: record.reviewNote,
      })),
    };
  }, [reviewedHistory, reviewSummary]);

  /**
   * Live eval read through a ref at write time, not as a memo dep, so streaming info does
   * not rebuild the snapshot or keep resetting the auto-save debounce.
   */
  // While a bound is live, keep the position's stored exact reading.
  const storedCurrentEval = treeNodes[currentNodeId]?.record;
  const snapshotEval = {
    score: topAnalysisPv?.bounded ? storedCurrentEval?.evalScore : displayEvalScore ?? undefined,
    kind: topAnalysisPv?.bounded ? storedCurrentEval?.evalScoreKind : displayEvalScoreKind,
  };
  const snapshotEvalRef = useRef(snapshotEval);
  snapshotEvalRef.current = snapshotEval;
  // Serialize only when the tree changes or a compact line needs its continuation.
  const savedLineLength = reviewMatchesActiveLine ? activeLineNodeIds.length : currentMoveIndex + 1;
  const needsSnapshotTree = hasMoveTreeMoves && Boolean(mainLinePinned || hasStudyBranches || hasAnnotatedStudyMoves
    || savedLineLength === 0 || savedLineLength < activeLineNodeIds.length);
  // Recovery and the saved-study indicator share one serialization.
  const [serializeStudyTree] = useState(createSavedMoveTreeSerializer);
  const fullStudyTree = useMemo(() => {
    if (needsSnapshotTree || loadedSavedStudy) return serializeStudyTree(treeNodes, rootNodeId);
    serializeStudyTree.clear();
    return undefined;
  }, [needsSnapshotTree, loadedSavedStudy, treeNodes, rootNodeId, serializeStudyTree]);
  const snapshotMoveTree = needsSnapshotTree ? fullStudyTree : undefined;
  const snapshotMoveTreePath = useMemo(() => needsSnapshotTree
    ? distinctMoveTreePath(moveStructure, rootNodeId, activeLineNodeIds.slice(0, savedLineLength)) : undefined,
  [needsSnapshotTree, moveStructure, rootNodeId, activeLineNodeIds, savedLineLength]);
  const currentGameSnapshot = useMemo(() => {
    // The whole line when it is the reviewed one; otherwise up to the cursor and no
    // review, so annotations are never attached to the wrong moves.
    const saveNodeIds = reviewMatchesActiveLine
      ? activeLineNodeIds
      : activeLineNodeIds.slice(0, currentMoveIndex + 1);
    const moves = saveNodeIds
      .map(id => treeNodes[id]?.record?.uci)
      .filter((uci): uci is string => Boolean(uci));
    return {
      gameMode,
      sourceLibrary: loadedSavedStudy ? librarySource(loadedSavedStudy) : undefined,
      metadata: gameMetadata,
      rootComment,
      rootResult,
      mainLinePinned,
      moves,
      cursorPly: currentMoveIndex + 1,
      ...(snapshotMoveTreePath ? { moveTreePath: snapshotMoveTreePath } : {}),
      opening: exportOpeningName,
      startFen: rootFen !== START_POSITION_FEN ? rootFen : undefined,
      result: ((gameResult ?? selectedRecordedResult) === 'red-wins' ? 'red' : (gameResult ?? selectedRecordedResult) === 'black-wins' ? 'black' : (gameResult ?? selectedRecordedResult) === 'draw' ? 'draw' : 'ongoing') as SavedGame['result'],
      moveTree: snapshotMoveTree,
      review: reviewMatchesActiveLine && reviewSummary
        ? {
            ...savedReviewSnapshot!,
            summary: {
              ...reviewSummary,
              lineSignature: makeReviewLineSignatureFromMoves(moves),
            },
          }
        : undefined,
    };
  }, [loadedSavedStudy, selectedRecordedResult, activeLineNodeIds, currentMoveIndex, exportOpeningName, gameMetadata, gameMode, gameResult, snapshotMoveTree, snapshotMoveTreePath, reviewMatchesActiveLine, reviewSummary, rootFen, rootComment, rootResult, mainLinePinned, savedReviewSnapshot, treeNodes]);

  const currentStudyMoveContent = useMemo(() => loadedSavedStudy
    ? studyMoveContent({ moves: [], moveTree: fullStudyTree }) : null, [loadedSavedStudy, fullStudyTree]);
  const currentStudyDetailsContent = useMemo(() => studyDetailsContent({ gameMode,
    startFen: rootFen, rootComment, rootResult, mainLinePinned, metadata: gameMetadata,
    review: currentGameSnapshot.review }), [gameMode, rootFen, rootComment, rootResult, mainLinePinned, gameMetadata, currentGameSnapshot.review]);
  const savedStudyContent = useMemo(() => loadedSavedStudy ? studyContentParts(loadedSavedStudy) : null, [loadedSavedStudy]);
  const commentStillPending = normalizeMoveComment(moveCommentDraft) !== normalizeMoveComment(
    currentNodeId === rootNodeId ? treeNodes[rootNodeId]?.comment : treeNodes[currentNodeId]?.record?.comment);
  const studyModified = Boolean(loadedSavedStudy && (currentStudyMoveContent !== savedStudyContent?.moves
    || currentStudyDetailsContent !== savedStudyContent?.details || commentStillPending));
  const emptySavedStudy = Boolean(loadedSavedStudy && studyModified && !canSaveCurrentPosition && !libraryWritePending);
  const studySaveLabel = libraryWritePending ? t('study.saving') : !loadedSavedStudy ? t('study.unsaved') : studyModified ? t('study.modified') : t('study.saved');
  const mobileStudySaveLabel = libraryWritePending ? t('study.saving') : !loadedSavedStudy ? t('mobile.saveStudy') : studyModified ? t('mobile.saveChanges') : t('study.saved');

  const snapshotForStorage = useCallback((snapshot: typeof currentGameSnapshot) => {
    let stored = {
      ...snapshot,
      finalEval: snapshotEvalRef.current.score,
      finalEvalKind: snapshotEvalRef.current.kind,
    };
    const pending = moveCommentEditRef.current;
    if (pending?.gameIdentity !== gameIdentity) return stored;
    const node = treeNodesRef.current[pending.nodeId];
    const normalized = normalizeMoveComment(pending.draft);
    if (pending.nodeId === rootNodeId) {
      stored = { ...stored, rootComment: normalized };
    } else if (node?.record && normalized !== node.record.comment) {
      const record = { ...node.record };
      if (normalized) record.comment = normalized;
      else delete record.comment;
      const patched = { ...treeNodesRef.current, [pending.nodeId]: { ...node, record } };
      stored = { ...stored, moveTree: serializeSavedMoveTree(patched, rootNodeId) };
    }
    return stored;
  }, [gameIdentity, rootNodeId]);

  const reportSaveResult = useCallback((saved: SavedGame | null) => {
    if (saved) setLoadedSavedStudy(saved);
    if (savedToastTimerRef.current !== null) {
      window.clearTimeout(savedToastTimerRef.current);
      savedToastTimerRef.current = null;
    }
    setSavedToast(Boolean(saved));
    setSaveFailedToast(!saved);
    // Recovery instructions persist until dismissed, saved or replaced; success fades.
    if (saved) savedToastTimerRef.current = window.setTimeout(() => {
      savedToastTimerRef.current = null;
      setSavedToast(false);
    }, 1800);
  }, []);

  const currentSaveIdentityRef = useRef(gameIdentity);
  useLayoutEffect(() => { currentSaveIdentityRef.current = gameIdentity; }, [gameIdentity]);
  const saveCurrentStudy = useCallback(async (update: boolean) => {
    if (libraryWritePendingRef.current || (update && !loadedSavedStudy)) return;
    libraryWritePendingRef.current = true;
    setLibraryWritePending(true);
    commitMoveComment();
    const snapshot = snapshotForStorage(currentGameSnapshot);
    setLastSaveWasUpdate(update);
    try {
      const { gameMode: mode, moves, ...rest } = snapshot;
      const saved = update && loadedSavedStudy
        ? await updateGameInLibrary(loadedSavedStudy, snapshot)
        : await saveGameToLibrary(mode, moves, rest);
      // A queued save belongs to the study that requested it.
      if (currentSaveIdentityRef.current === gameIdentity) reportSaveResult(saved);
    } finally {
      libraryWritePendingRef.current = false;
      setLibraryWritePending(false);
    }
  }, [commitMoveComment, currentGameSnapshot, gameIdentity, loadedSavedStudy, reportSaveResult, saveGameToLibrary, snapshotForStorage, updateGameInLibrary]);
  const handleSaveGame = useCallback(() => saveCurrentStudy(false), [saveCurrentStudy]);
  const handleUpdateSavedStudy = useCallback(() => saveCurrentStudy(true), [saveCurrentStudy]);


  /** Deletions are undoable for a few seconds instead of confirmed up front. */
  const [deleteUndo, setDeleteUndo] = useState<{ snapshot: MoveTreeSnapshot; removed: number; nodeId: string } | null>(null);
  const deleteUndoTimeout = useUndoTimeout(10000, () => setDeleteUndo(null));
  const dismissDeleteUndo = useCallback(() => {
    deleteUndoTimeout.cancel();
    setDeleteUndo(null);
  }, [deleteUndoTimeout]);
  // A new game may share the root FEN; identity changes on reset, import and load.
  useEffect(() => { dismissDeleteUndo(); }, [dismissDeleteUndo, gameIdentity]);

  const handleDeleteNode = useCallback((nodeId: string) => {
    if (nodeId === rootNodeId) return;
    if (reviewStatus === 'running') handleCancelReview();
    clearBoardMarkers();
    const snapshot = captureTreeSnapshot();
    let removed = 0;
    const stack = [nodeId];
    while (stack.length > 0) {
      const id = stack.pop()!;
      removed += 1;
      stack.push(...(treeNodes[id]?.childrenIds ?? []));
    }
    if (!deleteNode(nodeId)) return;
    setDeleteUndo({ snapshot, removed, nodeId });
    deleteUndoTimeout.start();
  }, [captureTreeSnapshot, clearBoardMarkers, deleteNode, deleteUndoTimeout, handleCancelReview, reviewStatus, rootNodeId, treeNodes]);

  /**
   * Deleting a saved study gets the same undo toast as deleting a move. The record is
   * captured first and restored under its own id, so references to it stay valid.
   */
  const [libraryUndo, setLibraryUndo] = useState<{
    game: SavedGame; failed?: boolean; pending?: boolean; downloadFailed?: boolean;
  } | null>(null);
  const libraryUndoTimeout = useUndoTimeout(10000, () => setLibraryUndo(null));
  const libraryUndoVersionRef = useRef(0);
  const libraryUndoButtonRef = useRef<HTMLButtonElement>(null);
  const focusUndoRetryRef = useRef(false);
  useLayoutEffect(() => {
    if (!focusUndoRetryRef.current || libraryUndo?.pending) return;
    focusUndoRetryRef.current = false;
    // Disabling the pending button can blur it; refocus only if focus did not move on.
    if (libraryUndo?.failed && (document.activeElement === document.body || document.activeElement === libraryUndoButtonRef.current)) {
      libraryUndoButtonRef.current?.focus({ preventScroll: true });
      libraryUndoButtonRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [libraryUndo]);
  const dismissLibraryUndo = useCallback(() => {
    libraryUndoVersionRef.current += 1;
    libraryUndoTimeout.cancel();
    setLibraryUndo(null);
  }, [libraryUndoTimeout]);

  const handleDeleteSavedGame = useCallback(async (id: string): Promise<boolean> => {
    const removed = savedGames.find((game) => game.id === id);
    if (!await deleteGameFromLibrary(id)) return false;
    if (!removed) return true;
    libraryUndoVersionRef.current += 1;
    setLibraryUndo({ game: removed });
    libraryUndoTimeout.start();
    return true;
  }, [deleteGameFromLibrary, libraryUndoTimeout, savedGames]);

  const handleUndoLibraryDelete = useCallback(async () => {
    if (!libraryUndo || libraryUndo.pending) return;
    // Undo outlives its expiry while another tab holds the library lock.
    const version = libraryUndoVersionRef.current;
    const hadFocus = document.activeElement === libraryUndoButtonRef.current;
    libraryUndoTimeout.cancel();
    setLibraryUndo({ ...libraryUndo, pending: true });
    const restored = await restoreGameToLibrary(libraryUndo.game);
    if (version !== libraryUndoVersionRef.current) return;
    if (restored) {
      dismissLibraryUndo();
      return;
    }
    // Storage can refuse; keep the toast up and say so.
    focusUndoRetryRef.current = hadFocus;
    setLibraryUndo({ game: libraryUndo.game, failed: true });
  }, [dismissLibraryUndo, libraryUndo, libraryUndoTimeout, restoreGameToLibrary]);

  const handleUndoDelete = useCallback(() => {
    if (!deleteUndo) return;
    if (reviewStatus === 'running') handleCancelReview();
    clearBoardMarkers();
    if (restoreDeletedSubtree(deleteUndo.snapshot, deleteUndo.nodeId)) {
      setMoveCommentRestoreVersion(version => version + 1);
    }
    dismissDeleteUndo();
  }, [clearBoardMarkers, deleteUndo, dismissDeleteUndo, handleCancelReview, restoreDeletedSubtree, reviewStatus]);
  const canDeleteCurrentMove = currentNodeId !== rootNodeId && !isAiTurn;

  /**
   * Take back in an AI game: removes the reader's last move and the reply (or just the
   * move, cancelling the pending search). Uses the tree deletion, undo toast included.
   */
  const takeBackPlies = isAiTurn ? 1 : 2;
  const canTakeBack = aiPlayActive && !gameResult && currentMoveIndex - takeBackPlies >= -1;
  const handleTakeBack = useCallback(() => {
    if (!canTakeBack) return;
    const cutNodeId = activeLineNodeIds[currentMoveIndex - takeBackPlies + 1];
    if (!cutNodeId) return;
    applyBestMoveRef.current = false;
    clearQueuedSearch();
    stopSearch();
    stepPendingRef.current = false;
    setAiMoveError(null);
    handleDeleteNode(cutNodeId);
  }, [activeLineNodeIds, canTakeBack, clearQueuedSearch, currentMoveIndex, handleDeleteNode, stopSearch, takeBackPlies]);

  const studyEditorFocusRequestRef = useRef(0);
  useLayoutEffect(() => { studyEditorFocusRequestRef.current++; }, [gameIdentity]);
  const openMoveCommentEditor = useCallback(() => {
    if (!moveCommentTarget) return;
    const request = ++studyEditorFocusRequestRef.current;
    const source = dialogLauncherRef.current ?? document.activeElement;
    // Stop can still return a bestmove, so pause first.
    if (isAiTurn && !paused) pause();
    openAnalysisPanel('tree');
    window.setTimeout(() => {
      if (request !== studyEditorFocusRequestRef.current
        || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const input = document.getElementById('move-comment-input');
      const active = document.activeElement;
      if (active !== document.body && active !== source && active !== input) return;
      input?.focus();
      if (input && input === document.activeElement) input.scrollIntoView({ block: 'center', inline: 'nearest' });
    }, 0);
  }, [isAiTurn, moveCommentTarget, openAnalysisPanel, pause, paused]);
  const paletteCommands = useMemo<Command[]>(() => [
    { id: 'start-engine-analysis', label: 'Start engine analysis', keywords: ['download', 'pikafish', 'activate'],
      hint: 'Downloads about 53 MB on first use', disabled: engineEnabled, run: startEngineAnalysis },
    { id: 'new-game', label: 'New game', keywords: ['restart', 'reset'], run: () => { resetGame(); } },
    { id: 'library', label: 'Library', hint: 'Saved games', keywords: ['open', 'load'], run: openLibraryPanel },
    { id: 'search-library', label: 'Search library', hint: 'Find saved games, players, moves or notes', keywords: ['find', 'saved', 'filter'], run: () => {
      openLibraryPanel();
      setLibrarySearchRequest({ source: dialogLauncherRef.current });
    } },
    {
      id: 'save-game',
      label: 'Save game',
      hint: canSaveCurrentPosition ? undefined : 'Play a move or set up a position first',
      keywords: ['store', 'keep'],
      shortcut: loadedSavedStudy ? undefined : saveStudyShortcutLabel(),
      disabled: !canSaveCurrentPosition,
      run: handleSaveGame,
    },
    {
      id: 'update-saved-study', label: 'Update saved study',
      hint: loadedSavedStudy ? (savingWouldDropTheReview ? 'Replace the opened study; its different-line review will not be included' : 'Replace the opened study with this board and its variations') : 'Load or save a study first',
      keywords: ['replace', 'overwrite', 'library'], disabled: !loadedSavedStudy || !canSaveCurrentPosition,
      shortcut: loadedSavedStudy ? saveStudyShortcutLabel() : undefined,
      run: handleUpdateSavedStudy,
    },
    {
      id: 'review-game',
      label: 'Review game',
      hint: canStartReview ? undefined : reviewStartTitle,
      keywords: ['accuracy', 'blunders', 'report'],
      disabled: !canStartReview,
      run: startGameReview,
    },
    {
      id: 'copy-pgn',
      label: 'Copy PGN',
      hint: canExportCurrentLine ? undefined : 'Play or import a line first',
      keywords: ['clipboard', 'export'],
      disabled: !canExportCurrentLine,
      run: () => { void handleCopyPgn(); },
    },
    {
      id: 'download-pgn',
      label: 'Export PGN',
      hint: canExportCurrentLine ? undefined : 'Play or import a line first',
      keywords: ['download', 'file', 'save'],
      disabled: !canExportCurrentLine,
      run: handleDownloadPgn,
    },
    {
      id: 'import-record',
      label: 'Import a game record',
      hint: 'Paste WXF, Chinese or coordinate moves',
      keywords: ['paste', 'load', 'open', 'pgn', 'wxf', 'uci', 'record', 'moves', 'line', 'notation', '\u68cb\u8c31'],
      run: () => {
        openNewGameMenu();
        newGameInitialFocus.current = 'import';
      },
    },
    {
      id: 'setup-position',
      label: 'Set up a position',
      hint: 'Place the pieces by hand',
      keywords: ['editor', 'board', 'compose', 'endgame', 'fen', 'edit'],
      run: () => { setShowSettings(false); setEditorGameMode(null); setShowBoardEditor(true); },
    },
    {
      id: 'learn-rules', label: 'Learn the rules', hint: 'Nine guided board exercises',
      keywords: ['beginner', 'lesson', 'practice', 'learn', 'tutorial'],
      run: () => { setShowSettings(false); setShowRuleLessons(true); },
    },
    {
      id: 'write-note',
      label: 'Write a note on this move',
      hint: moveCommentTarget
        ? `Your own note on ${moveCommentTarget}, kept apart from the review's`
        : noteEditorsHidden ? 'Notes open when the game ends, or in Analysis' : 'Step to a move first',
      keywords: ['comment', 'annotate', 'study', 'remark', '注释'],
      disabled: !moveCommentTarget,
      run: openMoveCommentEditor,
    },
    {
      id: 'find-study-notes',
      label: 'Find study notes',
      hint: studyNotes.length ? 'Search notes in every variation and jump to a position' : 'Write or import a note first',
      keywords: ['search', 'comment', 'annotation', 'variation', '注释'],
      disabled: !studyNotes.length || noteEditorsHidden,
      run: () => {
        const request = ++studyEditorFocusRequestRef.current;
        const source = dialogLauncherRef.current;
        openAnalysisPanel('tree');
        window.setTimeout(() => {
          if (request !== studyEditorFocusRequestRef.current
            || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
          const input = document.getElementById('study-notes-search') as HTMLInputElement | null;
          const active = document.activeElement;
          if (active !== document.body && active !== source && active !== input) return;
          const details = document.getElementById('study-notes') as HTMLDetailsElement | null;
          if (details) details.open = true;
          input?.focus(); input?.select();
        }, 0);
      },
    },
    {
      id: 'copy-record',
      label: `Copy record in ${NOTATION_STYLE_LABELS[notationStyle]}`,
      hint: canCopyRecord ? 'Numbered moves, one pair per line' : 'Play or import a line first',
      keywords: ['notation', 'chinese', 'wxf', 'text', 'clipboard', '棋谱', 'export'],
      disabled: !canCopyRecord,
      run: () => { void handleCopyRecord(); },
    },
    {
      id: 'keep-best-line',
      label: 'Keep best engine line',
      hint: canKeepBestLine ? 'Add the full line without moving the board' : 'Wait for a new engine line to keep',
      keywords: ['variation', 'study', 'store', 'retain', 'analysis'],
      disabled: !canKeepBestLine,
      run: () => { if (topAnalysisPv) handleKeepPvLine(topAnalysisPv.moves); },
    },
    {
      id: 'copy-link',
      label: 'Copy link',
      hint: canShareCurrentPosition ? undefined : 'Play a move or set up a position first',
      keywords: ['share', 'url'],
      disabled: !canShareCurrentPosition,
      run: () => { void handleCopyShareLink(); },
    },
    {
      id: 'pin-study-main-line', label: 'Set this as study main line',
      hint: 'Keep this line first in saved studies and PGN', keywords: ['promote', 'variation', 'pin', 'mainline'],
      disabled: !canPinStudyMainLine, run: pinActiveStudyLine,
    },
    {
      id: 'open-study-main-line', label: 'Go to study main line',
      keywords: ['mainline', 'return'], disabled: !mainLinePinned || studyControlsDisabled || viewingStudyMainLine,
      run: openStudyMainLine,
    },
    {
      id: 'unpin-study-main-line', label: 'Let PGN follow the selected line',
      hint: 'Clear the fixed main-line choice; keep every move', keywords: ['unpin', 'mainline', 'clear'],
      disabled: !mainLinePinned || studyControlsDisabled, run: unpinMainLine,
    },
    {
      id: 'deep-dive',
      label: deepDiveActive ? 'Stop deep search' : 'Go deep on this position',
      hint: deepDiveActive
        ? undefined
        : canDeepDive ? (deepSearchMode === 'infinite' ? 'Until stopped' : `Up to ${Math.round(deepDiveBudget.moveTimeMs / 1000)}s`) : 'Analysis engine only',
      keywords: ['deep', 'search', 'think', 'analyse', 'analyze', 'depth', 'infinite'],
      shortcut: 'D',
      disabled: !deepDiveActive && !canDeepDive,
      run: () => { if (deepDiveActive) stopDeepDive(); else runDeepDive(); },
    },
    {
      id: 'compare-candidates',
      label: 'Compare candidate moves',
      hint: canCompareCandidates ? 'Choose up to five legal moves to analyze' : 'Available with the analysis engine ready',
      keywords: ['candidate', 'compare', 'searchmoves', 'what if', 'analysis'],
      disabled: !canCompareCandidates,
      run: openCandidatePicker,
    },
    {
      id: 'show-threat',
      label: threatActive ? 'Stop showing the threat' : 'Show the threat',
      hint: threatActive
        ? 'Back to analysing the position as it stands'
        : canShowThreat
          ? `Let ${sideToMove === 'w' ? 'Black' : 'Red'} move first`
          : threatFen ? 'Analysis engine only' : `${sideToMoveLabel} is in check`,
      keywords: ['threat', 'null', 'pass', 'opponent', 'danger', 'attack', 'idea'],
      shortcut: 'X',
      disabled: !threatActive && !canShowThreat,
      run: () => { if (threatActive) stopThreat(); else runThreatSearch(); },
    },
    {
      id: 'hint',
      label: 'Hint',
      hint: aiPlayActive
        ? (canHint ? 'What the engine would play for you' : isAiTurn ? 'Wait for your turn' : 'Not right now')
        : 'Only while playing against the engine',
      keywords: ['help', 'suggest', 'stuck', 'best move', 'coach'],
      shortcut: 'H',
      disabled: !canHint,
      run: runHint,
    },
    {
      id: 'play-best-move',
      label: "Play the engine's move",
      hint: canPlayBestMove && topAnalysisPv?.moves[0]
        ? formatLineInStyle(board, [topAnalysisPv.moves[0]], notationStyle, 1)
        : engineEnabled ? 'No engine move yet' : 'Analysis engine only',
      keywords: ['best', 'engine', 'first', 'line', 'space'],
      shortcut: 'Space',
      disabled: !canPlayBestMove,
      run: () => { if (topAnalysisPv) handlePlayPvLine(topAnalysisPv.moves, 1); },
    },
    {
      id: 'learn-from-mistakes',
      label: 'Learn from your mistakes',
      hint: canStartDrill
        ? `${drillMoments.length} ${drillMoments.length === 1 ? 'moment' : 'moments'} to find a better move for`
        : reviewStatus === 'done' ? 'The review found nothing to learn from' : 'Run a review first',
      keywords: ['drill', 'quiz', 'practice', 'blunder', 'train', 'puzzle', 'find'],
      disabled: !canStartDrill,
      run: () => { setAnalysisTab('review'); startMistakeDrill(); },
    },
    {
      id: 'take-back',
      label: 'Take back',
      hint: aiPlayActive
        ? (canTakeBack ? (takeBackPlies === 1 ? 'Your last move, before the engine answers it' : 'Your last move and the engine\'s reply') : 'Nothing to take back')
        : 'Only while playing against the engine',
      keywords: ['undo', 'retract', 'oops', 'back'],
      disabled: !canTakeBack,
      run: handleTakeBack,
    },
    {
      id: 'play-from-here',
      label: 'Play from this position',
      hint: canPlayFromHere ? 'You take the side to move' : 'Play a move or set up a position first',
      keywords: ['practice', 'try', 'again', 'continue', 'engine', 'opponent', 'retry'],
      disabled: !canPlayFromHere,
      run: playFromHere,
    },
    {
      id: 'cloud-book',
      label: cloudBookEnabled ? 'Turn the cloud book off' : 'Turn the cloud book on',
      hint: cloudBookEnabled ? undefined : `Looks each position up on ${CLOUD_BOOK_SITE_NAME}`,
      keywords: ['chessdb', 'opening', 'database', 'online', 'book', '云库'],
      run: () => setCloudBookEnabled((enabled) => !enabled),
    },
    { id: 'flip-board', label: 'Flip board', keywords: ['orientation', 'turn', 'rotate', 'side'], shortcut: 'F', run: () => setOrientation((side) => side === 'red' ? 'black' : 'red') },
    {
      id: 'toggle-arrows',
      label: showArrows ? 'Hide arrows and markers' : 'Show arrows and markers',
      hint: showArrows
        ? 'Leaves the board bare: no engine suggestions, no last move, none of your own drawings'
        : 'The engine\'s suggestions, the last move, and anything you have drawn',
      keywords: ['arrow', 'marker', 'overlay', 'highlight', 'draw', 'annotation', 'clutter', 'clean', '\u7bad\u5934'],
      run: () => setShowArrows((shown) => !shown),
    },
    {
      id: 'clear-board-markers',
      label: 'Clear drawn arrows and highlights',
      hint: userArrows.length || userHighlights.length
        ? 'Remove your drawings; keep engine arrows and the last move'
        : 'No drawings to clear',
      keywords: ['erase', 'remove', 'marker', 'annotation', 'drawing', 'clean'],
      disabled: !userArrows.length && !userHighlights.length,
      run: clearBoardMarkers,
    },
    /** One command per notation, named so it is findable; the one in use is listed disabled. */
    ...NOTATION_STYLES.map((style) => ({
      id: `notation-${style}`,
      label: NOTATION_PALETTE_LABELS[style],
      hint: notationStyle === style
        ? `Already in use. ${NOTATION_STYLE_DESCRIPTIONS[style]}`
        : NOTATION_STYLE_DESCRIPTIONS[style],
      keywords: ['notation', 'moves', 'record', 'style', 'write', ...NOTATION_STYLE_KEYWORDS[style]],
      disabled: notationStyle === style,
      run: () => setNotationStyle(style),
    })),
    {
      id: 'piece-style',
      label: pieceStyle === 'letters' ? 'Draw the pieces as characters' : 'Draw the pieces as letters',
      hint: pieceStyle === 'letters' ? PIECE_STYLE_DESCRIPTIONS.traditional : PIECE_STYLE_DESCRIPTIONS.letters,
      keywords: ['pieces', 'glyph', 'chinese', 'wxf', 'beginner', 'set', 'style'],
      run: () => setPieceStyle((style) => (style === 'letters' ? 'traditional' : 'letters')),
    },
    {
      id: 'toggle-sound',
      label: soundEnabled ? 'Turn sound off' : 'Turn sound on',
      hint: soundEnabled
        ? 'Moves, captures and checks stop making a noise'
        : 'A click for a move, a knock for a capture, a chime for check',
      keywords: ['sound', 'audio', 'mute', 'unmute', 'silence', 'quiet', 'volume', 'effects', '\u58f0\u97f3'],
      run: () => handleSoundToggle(!soundEnabled),
    },
    {
      id: 'copy-fen',
      label: 'Copy FEN',
      keywords: ['position', 'clipboard', 'export'],
      run: () => { void handleCopyFen(); },
    },
    {
      id: 'restart-engine',
      label: 'Restart engine',
      hint: engineRequired ? undefined : 'Analysis engine only',
      keywords: ['pikafish', 'reload', 'reboot', 'stuck'],
      disabled: !engineRequired,
      run: handleRestartEngine,
    },
    {
      id: 'clear-hash',
      label: 'Clear engine hash',
      hint: isReady ? undefined : 'Engine is not ready',
      keywords: ['transposition', 'table', 'cache', 'reset'],
      disabled: !isReady,
      run: handleClearEngineHash,
    },
    {
      id: 'delete-from-here',
      label: 'Delete this move and what follows',
      hint: canDeleteCurrentMove ? 'Every branch under it goes too' : 'Nothing to delete at the start position',
      keywords: ['remove', 'cut', 'prune', 'variation', 'truncate', 'undo'],
      disabled: !canDeleteCurrentMove,
      run: () => handleDeleteNode(currentNodeId),
    },
    {
      id: 'tab-tree', label: 'Move tree', keywords: ['moves', 'variations'], shortcut: 'T',
      run: () => openAnalysisPanel('tree'),
    },
    {
      id: 'tab-review', label: 'Review panel', keywords: ['accuracy'], shortcut: 'R',
      run: () => openAnalysisPanel('review'),
    },
    {
      id: 'tab-engine', label: 'Engine panel', hint: engineEnabled ? undefined : 'Start analysis; about 53 MB on first use',
      keywords: ['pikafish', 'depth', 'pv'], shortcut: 'E',
      run: () => { startEngineAnalysis(); openAnalysisPanel('engine'); },
    },
    { id: 'panel-graph', label: 'Evaluation graph', keywords: ['chart', 'swing'], run: openGraphPanel },
    { id: 'go-first', label: 'Go to start', keywords: ['first', 'beginning'], shortcut: '↑', run: goToFirstMove },
    { id: 'go-last', label: 'Go to latest move', keywords: ['end', 'last'], shortcut: '↓', run: goToLatestMove },
    { id: 'settings', label: 'Settings', keywords: ['preferences', 'engine', 'options'], run: () => setShowSettings(true) },
  ], [startEngineAnalysis, openAnalysisPanel, studyControlsDisabled, canPinStudyMainLine, mainLinePinned, openStudyMainLine, pinActiveStudyLine, unpinMainLine, viewingStudyMainLine, canCompareCandidates, openCandidatePicker, canKeepBestLine, handleKeepPvLine, aiPlayActive, board, canCopyRecord, showArrows, soundEnabled, handleSoundToggle, canDeepDive, canPlayBestMove, canStartDrill, canTakeBack, drillMoments.length, handlePlayPvLine, handleTakeBack, pieceStyle, takeBackPlies, topAnalysisPv, moveCommentTarget, canDeleteCurrentMove, canExportCurrentLine, canHint, canPlayFromHere, canShowThreat, canStartReview, cloudBookEnabled, currentNodeId, handleCopyRecord, handleDeleteNode, isAiTurn, notationStyle, playFromHere, reviewStartTitle, reviewStatus, runHint, startMistakeDrill, canSaveCurrentPosition, canShareCurrentPosition, deepDiveActive, deepSearchMode,
      runThreatSearch, sideToMove, sideToMoveLabel, stopThreat, threatActive, threatFen,
      deepDiveBudget.moveTimeMs, engineEnabled, engineRequired, goToFirstMove, goToLatestMove, handleClearEngineHash,
      handleCopyFen, handleCopyPgn, handleCopyShareLink, handleDownloadPgn, handleRestartEngine,
      handleSaveGame, handleUpdateSavedStudy, loadedSavedStudy, savingWouldDropTheReview, isReady, openGraphPanel, openLibraryPanel, openNewGameMenu, resetGame, runDeepDive, startGameReview,
      stopDeepDive, studyNotes.length, noteEditorsHidden, clearBoardMarkers, userArrows.length, userHighlights.length, openMoveCommentEditor])
  const handleLoadGame = useCallback((game: SavedGame, initialPly?: number, openPrimaryLine = false, selectedMoves?: string[], selectedPath?: number[]) => {
    initialPly ??= selectedMoves?.length === 0 ? 0 : selectedMoves || openPrimaryLine ? undefined : game.cursorPly;
    if (selectedMoves && !moveTreeContainsLine(game.moveTree, selectedMoves)) return false;
    if (selectedMoves && selectedPath && !isSavedTreePath(game.moveTree, selectedMoves, selectedPath)) return false;
    const lineValidation = validateMoveSequence(game.moves, game.startFen);
    if (!lineValidation.ok) {
      logDiagnosticWarning('Ignored invalid saved Xiangqi game:', lineValidation);
      return false;
    }

    if (game.moveTree?.length) {
      const treeValidation = validateMoveTree(game.moveTree, game.startFen);
      if (!treeValidation.ok) {
        logDiagnosticWarning('Ignored saved Xiangqi game with invalid variation tree:', treeValidation);
        return false;
      }
      if (!moveTreeContainsLine(game.moveTree, game.moves)) {
        logDiagnosticWarning('Ignored saved Xiangqi game whose main line is missing from its variation tree:', game.id);
        return false;
      }
    }

    if (!checkpointBeforeReplaceRef.current()) return false;
    stopAnalysis();
    handleCancelReview();
    resetReview();
    setAiMoveError(null);
    setGameMode(game.gameMode);
    setWorkspaceMode('analysis');
    setLeftPanelTab('graph');
    const navigation = selectedMoves ? { moves: selectedMoves, result: undefined } : openPrimaryLine ? savedGameLine(game) : undefined;
    const loadedNodeIds = game.moveTree?.length
      ? loadMoveTree(game.moveTree, game.moves, game.startFen, initialPly, game.rootComment, game.mainLinePinned, navigation?.moves,
        { saved: game.moveTreePath, navigation: selectedPath ?? (openPrimaryLine && !game.mainLinePinned ? game.moveTreePath : undefined) })
      : loadMoves(game.moves, game.startFen, initialPly, game.rootComment, game.mainLinePinned);
    setLoadedSavedStudy(savedGames.some(saved => saved.id === game.id) ? game : null);
    restoreRecordedResult(rootNodeId, game.rootResult);
    restoreRecordedResult(loadedNodeIds[game.moves.length - 1] ?? rootNodeId, recordedResultFromSavedResult(game.result));
    setGameMetadata(game.metadata);
    if (!selectedMoves && (initialPly === undefined || initialPly >= (navigation?.moves.length ?? game.moves.length))) {
      // The loader already derived mate/stalemate from the board; saved metadata only fills
      // results the position cannot prove (resignation, agreed draw).
      setGameResult(loadedResult => loadedResult ?? recordedResultFromSavedResult(navigation ? navigation.result : savedGamePositionResult(game)) ?? null);
    }
    if (game.review) {
      setNodeReviewDataBulk(
        game.review.annotations
          .map((annotation) => {
            const nodeId = loadedNodeIds[annotation.moveIndex];
            if (!nodeId) return null;
            return {
              nodeId,
              evalScore: annotation.evalScore,
              evalScoreKind: annotation.evalScoreKind,
              bestMove: annotation.bestMove,
              bestLine: annotation.bestLine,
              quality: annotation.quality,
              swing: annotation.swing,
              winPercentLoss: annotation.winPercentLoss,
              reviewNote: annotation.reviewNote,
            };
          })
          .filter((annotation): annotation is NonNullable<typeof annotation> => Boolean(annotation))
      );
      // Rebuilt from annotations, so summaries saved under an older scoring stay comparable.
      hydrateReview(remapReviewSummaryToLine({
        ...rebuildSummaryFromAnnotations(game.review.annotations, game.review.summary, reviewSideFromStartFen(game.startFen)),
        lineSignature: makeReviewLineSignatureFromMoves(game.moves),
      }, loadedNodeIds));
      setReviewedLineNodeIds(loadedNodeIds.slice(0, game.moves.length));
      setAnalysisTab('review');
      setMobileAnalysisTab('review');
    }
    if (!game.review || selectedMoves) {
      setAnalysisTab('tree');
      setMobileAnalysisTab('moves');
    }
    setMobileView('analysis');
    setGraphLoadSweepToken((token) => token + 1);
    return true;
  }, [restoreRecordedResult, rootNodeId, handleCancelReview, hydrateReview, loadMoves, loadMoveTree, resetReview, savedGames, setGameMetadata, setGameResult, setNodeReviewDataBulk, stopAnalysis, validateMoveSequence, validateMoveTree]);

  // Auto-save: offer the last draft once, before the first write, so a fresh board
  // cannot overwrite it.
  const autoSaveCheckedRef = useRef(false);
  // The board's roving tab stop marks the square to focus.
  const focusBoard = useCallback(() => {
    if (typeof document === 'undefined') return;
    setMobileView('board');
    // Focus only after the mobile board has returned to the layout.
    window.requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>('.xiangqi-board [tabindex="0"]')
        ?? document.querySelector<HTMLElement>('.xiangqi-board [data-file][data-rank]');
      target?.focus();
    });
  }, []);

  const handleStartBoardAnalysis = useCallback(() => {
    startEngineAnalysis();
    focusBoard();
  }, [focusBoard, startEngineAnalysis]);

  const stopMistakeDrill = useCallback(() => {
    setDrill(null);
    setPuzzleSession(null);
    focusBoard();
  }, [focusBoard]);
  const advanceDrill = drill?.source === 'queue' ? nextPuzzleCard : nextDrillMoment;

  const retryDrillMoment = useCallback(() => {
    if (!drill || !drillMoment) return;
    setDrill({ ...drill, attempt: null, verdict: null });
    askDrillMoment(drillMoment);
    focusBoard();
  }, [askDrillMoment, drill, drillMoment, focusBoard]);

  const showDrillAnswer = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    if (!drill || !drillMoment?.bestMove || !drillParentNodeId) return;
    if (!applyUciMoveAtNode(drillParentNodeId, drillMoment.bestMove)) {
      showImportNotice('Answer unavailable', 'The saved answer could not be played here. Try another move or skip this question.');
      const button = event.currentTarget;
      requestAnimationFrame(() => {
        if (button === document.activeElement) button.scrollIntoView({ block: 'nearest' });
      });
      return;
    }
    // Batch the verdict with the move so the attempt effect does not grade the answer.
    setDrill({ ...drill, verdict: { kind: 'shown' } });
    clearBoardMarkers();
    focusBoard();
  }, [applyUciMoveAtNode, clearBoardMarkers, drill, drillMoment, drillParentNodeId, focusBoard, showImportNotice]);

  const incomingLink = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const params = readShareParams(window.location);
    const rawMoves = params.get('moves') ?? '';
    const hasLink = Boolean(rawMoves.trim() || params.get('tree') || params.get('fen') || params.get('note') || normalizeRecordedResult(params.get('rootResult')));
    if (!hasLink) return null;
    return { moveCount: extractUciMoveLine(rawMoves).length };
  }, []);

  const [recoveryState, setRecoveryState] = useState(readRecoveryState);
  const { problems: recoveryProblems, drafts: recoveryDrafts } = recoveryState;
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoveryDownloadFailed, setRecoveryDownloadFailed] = useState(false);
  const [autoSaveRecovery, setAutoSaveRecovery] = useState<RecoveryDraft | null>(null);
  /**
   * Dialogs that hold off the game's keyboard shortcuts; shared with WatchControls so the
   * two lists cannot diverge.
   */
  const aDialogIsOpen = Boolean(
    showSettings || showNewGameMenu || showCommandPalette || visibleGameResult || autoSaveRecovery || showBoardEditor || showRuleLessons || practiceStudy
  );
  /**
   * While a dialog is open, make the rest of the page `inert` (aria-modal alone is not
   * honoured everywhere). Children holding an open dialog are skipped, so stacked dialogs
   * stay live. A layout effect so the launcher is no longer inert when dialogs restore
   * focus from their cleanups.
   */
  const dialogLauncherRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    const shell = document.querySelector('.app-shell');
    if (!shell) return;
    const marked: Element[] = [];
    // Inerting the focused element's ancestor blurs it to `body`; remember the launcher
    // first and restore it afterwards.
    const launcher = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (aDialogIsOpen) {
      // Keep the original launcher across palette → dialog transitions.
      if (!dialogLauncherRef.current && launcher && launcher !== document.body
        && !launcher.closest('[role="dialog"]')) {
        dialogLauncherRef.current = launcher;
      }
      const dialogs = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')];
      // Dialog not rendered yet; the next run catches it.
      if (dialogs.length) {
        for (const child of shell.children) {
          if (dialogs.some((dialog) => child.contains(dialog))) continue;
          child.setAttribute('inert', '');
          marked.push(child);
        }
      }
    } else {
      dialogLauncherRef.current = null;
    }
    const originalLauncher = dialogLauncherRef.current;
    return () => {
      for (const child of marked) child.removeAttribute('inert');
      // Only when nothing else claimed focus; dialogs restore from passive cleanups after this.
      if (!marked.length) return;
      if (document.activeElement && document.activeElement !== document.body) return;
      const destination = launcher && launcher !== document.body && launcher.isConnected
        && !launcher.closest('[role="dialog"]') ? launcher : originalLauncher;
      if (destination?.isConnected) {
        destination.focus({ preventScroll: true });
      }
    };
  }, [aDialogIsOpen, showSettings, showNewGameMenu, showCommandPalette, visibleGameResult, autoSaveRecovery, showBoardEditor, showRuleLessons, practiceStudy]);

  const [autoSaveChecked, setAutoSaveChecked] = useState(false);

  useEffect(() => {
    if (autoSaveCheckedRef.current) return;
    autoSaveCheckedRef.current = true;
    // Credentialless previews keep drafts only for the parent page's lifetime.
    const isolatedPreview = (window as Window & { credentialless?: boolean }).credentialless === true;
    if (recoveryDrafts.length && !isolatedPreview) setAutoSaveRecovery(recoveryDrafts[0]);
    setAutoSaveChecked(true);
  }, [recoveryDrafts]);

  const [autoSaveIssue, setAutoSaveIssue] = useState<'failed' | 'too-large' | null>(null);
  const autoSaveJobRef = useRef<AbortController | null>(null);
  const persistAutoSave = useCallback((snapshot: AutoSaveInput) => {
    autoSaveJobRef.current?.abort();
    autoSaveJobRef.current = null;
    const result = writeAutoSaveDraft(snapshot);
    setAutoSaveIssue(result === 'failed' || result === 'too-large' ? result : null);
  }, []);

  // Rewritten as the stored evaluations and opening settle; the live eval is excluded
  // (see the ref above).
  useEffect(() => {
    if (!autoSaveChecked || autoSaveRecovery) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      const snapshot = snapshotForStorage(currentGameSnapshot);
      if (!shouldPrepareAutoSaveInWorker(snapshot)) { persistAutoSave(snapshot); return; }
      autoSaveJobRef.current?.abort();
      autoSaveJobRef.current = controller;
      void prepareAutoSaveInWorker(snapshot, controller.signal).then(prepared => {
        if (controller.signal.aborted || autoSaveJobRef.current !== controller) return;
        autoSaveJobRef.current = null;
        const result = commitPreparedAutoSaveDraft(prepared);
        setAutoSaveIssue(result === 'failed' || result === 'too-large' ? result : null);
      }).catch(() => { /* Cancellation leaves the last durable snapshot intact. */ });
    }, AUTO_SAVE_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
      if (autoSaveJobRef.current === controller) autoSaveJobRef.current = null;
    };
  }, [autoSaveChecked, autoSaveRecovery, currentGameSnapshot, persistAutoSave, snapshotForStorage]);

  const currentGameSnapshotRef = useRef(currentGameSnapshot);
  useLayoutEffect(() => {
    currentGameSnapshotRef.current = currentGameSnapshot;
  }, [currentGameSnapshot]);

  /**
   * Also flush on `pagehide`: mobile browsers can discard a background tab before the
   * debounce fires. The note draft is merged in since it has not reached the tree yet.
   */
  const recoverySnapshot = useCallback(() => snapshotForStorage(currentGameSnapshotRef.current), [snapshotForStorage]);

  const lastCheckpointRef = useRef<{ signature: string; id: string } | null>(null);
  useLayoutEffect(() => {
    checkpointBeforeReplaceRef.current = () => {
      autoSaveJobRef.current?.abort();
      autoSaveJobRef.current = null;
      const snapshot = recoverySnapshot();
      if (!isWorthAutoSaving(snapshot)) return true;
      const signature = JSON.stringify(snapshot);
      if (signature === lastCheckpointRef.current?.signature && readAutoSaveDrafts().some(draft => draft.draftId === lastCheckpointRef.current?.id)) return true;
      const id = `checkpoint-${createSavedGameId()}`;
      const result = writeAutoSaveDraft(snapshot, undefined, Date.now(), id);
      if (result !== 'saved') {
        setAutoSaveIssue(result === 'too-large' ? 'too-large' : 'failed');
        setShowNewGameMenu(false);
        setShowSettings(false);
        return false;
      }
      lastCheckpointRef.current = { signature, id };
      const drafts = readAutoSaveDrafts().filter(draft => draft.draftId !== currentDraftId);
      setRecoveryState(state => ({ ...state, drafts }));
      return true;
    };
  }, [recoverySnapshot]);

  useEffect(() => {
    if (!autoSaveChecked || autoSaveRecovery) return;
    const flush = () => persistAutoSave(recoverySnapshot());
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [autoSaveChecked, autoSaveRecovery, persistAutoSave, recoverySnapshot]);

  /**
   * "Start fresh" discards the only copy of an unfinished game, so keep the snapshot for
   * the length of an undo toast.
   */
  const [discardedAutoSave, setDiscardedAutoSave] = useState<{
    snapshot: AutoSavedGame; failed?: boolean; downloadFailed?: boolean;
  } | null>(null);
  const discardedAutoSaveTimeout = useUndoTimeout(30000, () => setDiscardedAutoSave(null));
  const dismissDiscardedAutoSave = useCallback(() => {
    discardedAutoSaveTimeout.cancel();
    setDiscardedAutoSave(null);
  }, [discardedAutoSaveTimeout]);

  const dismissAutoSaveRecovery = useCallback(() => {
    const discarded = autoSaveRecovery;
    if (discarded) clearAutoSaveDraft(discarded.draftId);
    setRecoveryState(state => ({ ...state, drafts: state.drafts.filter(draft => draft.draftId !== discarded?.draftId) }));
    setAutoSaveRecovery(null);
    if (!discarded || !isWorthAutoSaving(discarded.game)) return;
    setDiscardedAutoSave({ snapshot: discarded });
    // Longer than the other undos: the loss may only sink in after a look at the board.
    discardedAutoSaveTimeout.start();
  }, [autoSaveRecovery, discardedAutoSaveTimeout]);

  const undoDiscardedAutoSave = useCallback(() => {
    if (!discardedAutoSave) return;
    // Same path as Restore.
    if (!handleLoadGame(discardedAutoSave.snapshot.game)) {
      // Keep the toast; it is the only copy of the game.
      discardedAutoSaveTimeout.cancel();
      setDiscardedAutoSave({ snapshot: discardedAutoSave.snapshot, failed: true });
      return;
    }
    // Write back immediately rather than after the debounce, so closing the tab cannot lose
    // the game again; `persistAutoSave` reports storage failures as usual.
    setLoadedSavedStudy(resolveLibrarySource(discardedAutoSave.snapshot.sourceLibrary, libraryLoading ? loadLibraryState().games : savedGames));
    persistAutoSave({ ...discardedAutoSave.snapshot.game, sourceLibrary: discardedAutoSave.snapshot.sourceLibrary });
    dismissDiscardedAutoSave();
  }, [discardedAutoSave, discardedAutoSaveTimeout, dismissDiscardedAutoSave, handleLoadGame, libraryLoading, persistAutoSave, savedGames]);

  const restoreAutoSavedGame = useCallback(() => {
    if (!autoSaveRecovery) return;
    const restored = handleLoadGame(autoSaveRecovery.game);
    if (!restored) {
      setRecoveryError('This draft could not be loaded. Its original data is still kept; download it for repair or decide later.');
      return;
    }
    setRecoveryError(null);
    const source = resolveLibrarySource(autoSaveRecovery.sourceLibrary, libraryLoading ? loadLibraryState().games : savedGames);
    setLoadedSavedStudy(source);
    if (autoSaveRecovery.sourceLibrary && !source) {
      setShareLinkNotice({ tone: 'warning', text: 'Recovered as a separate study', detail: 'The saved library entry changed or was removed. Use Save to keep this draft as another copy.' });
    }
    if (restored && writeAutoSaveDraft({ ...autoSaveRecovery.game, sourceLibrary: source ? librarySource(source) : undefined }) === 'saved') {
      clearAutoSaveDraft(autoSaveRecovery.draftId);
      setRecoveryState(state => ({ ...state, drafts: state.drafts.filter(draft => draft.draftId !== autoSaveRecovery.draftId) }));
    }
    setAutoSaveRecovery(null);
  }, [autoSaveRecovery, handleLoadGame, libraryLoading, savedGames]);

  useEffect(() => {
    const onSaveShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isComposingKey(event) || aDialogIsOpen
        || event.key.toLowerCase() !== 's' || (!event.metaKey && !event.ctrlKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      if (event.repeat || !canSaveCurrentPosition) return;
      void (loadedSavedStudy ? handleUpdateSavedStudy() : handleSaveGame());
    };
    window.addEventListener('keydown', onSaveShortcut);
    return () => window.removeEventListener('keydown', onSaveShortcut);
  }, [aDialogIsOpen, canSaveCurrentPosition, handleSaveGame, handleUpdateSavedStudy, loadedSavedStudy]);

  /**
   * Single-key shortcuts (lichess-style), ignored in text fields, dialogs and with
   * modifiers. X and D open the Engine panel first, which changes the request key, so the
   * request waits in a ref until the panel is up.
   */
  const pendingShortcutRef = useRef<'threat' | 'deep' | null>(null);
  // Layout effect so the shortcut always reads the engine line currently shown.
  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isComposingKey(event)) return;
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (aDialogIsOpen || showMobileBoardActionMenu) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target?.isContentEditable || target?.closest('[role="dialog"]')) {
        return;
      }
      // Space on a focused button already activates it.
      if (event.key === ' ' && (tag === 'BUTTON' || tag === 'A' || target?.closest('[role="button"]'))) {
        return;
      }
      if (event.repeat && ['f', 'd', 'x', 'h', ' ', 'e', 't', 'r'].includes(event.key.toLowerCase())) {
        event.preventDefault();
        return;
      }
      const openEnginePanel = () => {
        openAnalysisPanel('engine');
      };
      switch (event.key.toLowerCase()) {
        case 'f':
          setOrientation((side) => (side === 'red' ? 'black' : 'red'));
          break;
        case 'x':
          if (threatActive) {
            stopThreat();
          } else if (!canShowThreat) {
            return;
          } else if (analysisTab === 'engine') {
            runThreatSearch();
          } else {
            pendingShortcutRef.current = 'threat';
            openEnginePanel();
          }
          break;
        case 'd':
          if (deepDiveActive) {
            stopDeepDive();
          } else if (!canDeepDive) {
            return;
          } else if (analysisTab === 'engine') {
            runDeepDive();
          } else {
            pendingShortcutRef.current = 'deep';
            openEnginePanel();
          }
          break;
        case 'h':
          if (!canHint) return;
          runHint();
          break;
        case ' ':
          // Play the engine's first choice; the panel stays so the next press walks the line.
          if (!canPlayBestMove || !topAnalysisPv?.moves[0]) return;
          handlePlayPvLine(topAnalysisPv.moves, 1);
          break;
        case 'e':
          startEngineAnalysis();
          openEnginePanel();
          break;
        case 't':
          openAnalysisPanel('tree');
          break;
        case 'r':
          openAnalysisPanel('review');
          break;
        default:
          return;
      }
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    startEngineAnalysis, openAnalysisPanel, aDialogIsOpen, showMobileBoardActionMenu, analysisTab, canDeepDive, canHint, canPlayBestMove, canShowThreat, deepDiveActive,
    handlePlayPvLine, runDeepDive, runHint, runThreatSearch, stopDeepDive,
    stopThreat, threatActive, topAnalysisPv,
  ]);

  useEffect(() => {
    const pending = pendingShortcutRef.current;
    if (!pending || analysisTab !== 'engine') return;
    if (pending === 'threat' && canShowThreat) {
      pendingShortcutRef.current = null;
      runThreatSearch();
    } else if (pending === 'deep' && canDeepDive) {
      pendingShortcutRef.current = null;
      runDeepDive();
    } else if (!isReady) {
      return;
    } else {
      pendingShortcutRef.current = null;
    }
  }, [analysisTab, canDeepDive, canShowThreat, isReady, readySessionId, runDeepDive, runThreatSearch]);

  const reviewNarrativeTags = useMemo(
    () => (reviewStatus === 'done'
      ? narrativeTags(reviewedHistory.map(record => record.evalScore), gameResult ?? null)
      : []),
    [reviewStatus, reviewedHistory, gameResult],
  );

  const reviewPhaseByMoveIndex = useMemo(() => {
    if (reviewStatus !== 'done') return [];
    const offset = plyOffsetFromRootFen(rootFen);
    return reviewedHistory.map(record => (record.board
      ? getMovePhaseForRecord({ board: record.board, captured: record.captured }, record.ply + offset)
      : null));
  }, [reviewStatus, reviewedHistory, rootFen]);

  const reviewPhaseAccuracy = useMemo(
    () => (reviewStatus === 'done'
      ? summarizeAccuracyByPhase(reviewedHistory, plyOffsetFromRootFen(rootFen))
      : []),
    [reviewStatus, reviewedHistory, rootFen],
  );

  const handleLoadHistoricalGame = useCallback((game: HistoricalGame) => {
    if (!checkpointBeforeReplaceRef.current()) return;
    stopAnalysis();
    handleCancelReview();
    resetReview();
    setAiMoveError(null);
    setGameMode('PvP');
    setWorkspaceMode('analysis');
    setLeftPanelTab('graph');
    setAnalysisTab('tree');
    setLoadedSavedStudy(null);
    loadMoves(game.moves);
    setMobileView('analysis');
    setMobileAnalysisTab('moves');
    setGraphLoadSweepToken((token) => token + 1);
  }, [handleCancelReview, loadMoves, resetReview, stopAnalysis]);

  // From the game-over dialog: start the review as soon as the engine can.
  const [reviewHandoffPending, setReviewHandoffPending] = useState(false);
  const dismissGameOverForReview = useCallback(() => {
    if (gameOverKey) {
      setDismissedGameOverKey(gameOverKey);
    }
    startEngineAnalysis();
    setAnalysisTab('review');
    setMobileView('analysis');
    setMobileAnalysisTab('review');
    setReviewHandoffPending(true);
  }, [gameOverKey, startEngineAnalysis]);
  useEffect(() => {
    if (!reviewHandoffPending) return;
    if (workspaceMode !== 'analysis' || moveHistory.length === 0) {
      if (workspaceMode !== 'analysis' && !engineRequested) setReviewHandoffPending(false);
      return;
    }
    if (!canStartReview || reviewStatus !== 'idle') return;
    setReviewHandoffPending(false);
    startGameReview();
  }, [canStartReview, engineRequested, moveHistory.length, reviewHandoffPending, reviewStatus, startGameReview, workspaceMode]);

  const selectBoardArrows = useMemo(createBoardArrowSelector, []);
  const allBoardArrows = useMemo(() => !showArrows ? undefined : selectBoardArrows({
    showArrows,
    lastMove: lastMoveFrom && lastMoveTo ? { from: lastMoveFrom, to: lastMoveTo, color: lastMoveArrowColor } : null,
    threatMove,
    hintMove,
    drillAsking,
    engineEnabled,
    analysisPvLines: candidateActive ? candidatePvLines : currentAnalysisPvLines,
    spotlightPvIndex,
    spotlightPvLine,
    // No book arrows in a game against the engine; hints are opt-in there.
    openingCandidates: aiPlayActive || bookHelpHidden ? NO_OPENING_CANDIDATES : openingCandidates,
    assistMode,
    userArrows,
  }), [selectBoardArrows, candidateActive, candidatePvLines, assistMode, drillAsking, hintMove, lastMoveFrom, lastMoveTo, lastMoveArrowColor, currentAnalysisPvLines, engineEnabled, openingCandidates, aiPlayActive, bookHelpHidden, showArrows, spotlightPvIndex, spotlightPvLine, threatMove, userArrows]);
  const boardArrows = useMemo(() => selected
    ? allBoardArrows?.filter((arrow) => arrow.kind === 'last' || arrow.kind === 'user')
    : allBoardArrows, [allBoardArrows, selected]);
  const boardArrowHint = hintMove && boardArrows?.some((arrow) => arrow.kind === 'engine-focus')
    ? t('arrows.hint')
    : boardArrows?.some((arrow) => arrow.kind === 'engine-focus')
    ? t('arrows.focus')
    : boardArrows?.some((arrow) => arrow.kind === 'engine')
      ? t('arrows.engine')
      : boardArrows?.some((arrow) => arrow.kind === 'book')
        ? t('arrows.book')
        : boardArrows?.some((arrow) => arrow.kind === 'last')
          ? t('arrows.last')
          : null;
  const boardDetailText = moveRuleHint ?? (selectedPiece ? legalMoveText : boardArrowHint ?? legalMoveText);

  const recoveryDraftControl = !autoSaveRecovery && recoveryDrafts.length > 0 ? (
    <button type="button" className={isMobile ? 'mobile-action-menu-btn' : 'top-action-btn'}
      role={isMobile ? 'menuitem' : undefined} tabIndex={isMobile ? -1 : undefined} data-testid="recovery-drafts-btn"
      aria-label={`Recovery drafts (${recoveryDrafts.length})`} title="Restore an unfinished study or replacement checkpoint"
      onClick={() => { setShowMobileBoardActionMenu(false); setAutoSaveRecovery(recoveryDrafts[0]); }}>
      <IconRefresh /><span className={isMobile ? undefined : 'btn-label-desktop'}>Recovery drafts ({recoveryDrafts.length})</span>
    </button>
  ) : null;

  const studySaveControl = <button type="button" className={isMobile ? 'mobile-tab-bar-btn study-save-control' : 'gc-pill study-save-control'}
    data-testid="study-save-status" disabled={!canSaveCurrentPosition}
    aria-labelledby={isMobile ? 'study-save-action' : undefined}
    aria-describedby={[isMobile && studySaveLabel !== mobileStudySaveLabel ? 'study-save-state' : undefined,
      emptySavedStudy ? 'empty-study-save-help' : undefined].filter(Boolean).join(' ') || undefined}
    aria-keyshortcuts={SAVE_STUDY_ARIA_KEYSHORTCUTS}
    title={emptySavedStudy ? 'Add a move, note, or game details before saving'
      : `${loadedSavedStudy ? 'Update saved study' : 'Save study'} (${saveStudyShortcutLabel()})`}
    onClick={loadedSavedStudy ? handleUpdateSavedStudy : handleSaveGame}>
    <span id="study-save-state" role="status" className={isMobile ? 'sr-only' : undefined}>{studySaveLabel}</span>
    {isMobile && <span id="study-save-action">{mobileStudySaveLabel}</span>}
  </button>;

  return (
    <I18nContext.Provider value={i18n}>
    <BoardLookContext.Provider value={boardLook}>
    <main
      className="app-shell"
      data-mobile-view={isMobile ? mobileView : undefined}
      data-assist-mode={assistMode}
      data-ui-density={uiDensity}
    >
      <h1 className="sr-only">Web Xiangqi</h1>

      {/* The top bar (and its notice chips) is display:none on phones, so this region is the
         only announcer of notices at every width; the phone's visual copy is aria-hidden. */}
      {/* No role="status": the board announcer is located by `.sr-only[role="status"]`. */}
      <div className="sr-only" aria-live="polite" data-testid="notice-announcement">
        {/* Engine trouble is announced by `.mobile-engine-notice` on phones; adding it here would
           announce it twice. */}
        {importNotice?.label
          ?? (shareLinkNotice ? `${shareLinkNotice.text}. ${shareLinkNotice.detail}` : '')}
      </div>

      {/* Skip link: the board is many tab stops in. */}
      <button type="button" className="skip-link" onClick={focusBoard}>
        {t('app.skipToBoard')}
      </button>

      <TopBar
        topPanelOpen={topPanelOpen}
        workspaceMode={workspaceMode}
        setWorkspaceMode={setWorkspaceMode}
        startEngineAnalysis={startEngineAnalysis}
        isMobile={isMobile}
        studySaveControl={studySaveControl}
        engineRequired={engineRequired}
        handleStartBoardAnalysis={handleStartBoardAnalysis}
        engineNotice={engineNotice}
        topEngineStatusLabel={topEngineStatusLabel}
        isReady={isReady}
        topEngineStatusText={topEngineStatusText}
        engineVariant={engineVariant}
        shareLinkNotice={shareLinkNotice}
        importNotice={importNotice}
        recoveryDraftControl={recoveryDraftControl}
        setOrientation={setOrientation}
        showArrows={showArrows}
        setShowArrows={setShowArrows}
        toggleNewGameMenu={toggleNewGameMenu}
        showNewGameMenu={showNewGameMenu}
        openLibraryPanel={openLibraryPanel}
        setShowCommandPalette={setShowCommandPalette}
        toggleSettings={toggleSettings}
        showSettings={showSettings}
        setTopPanelOpen={setTopPanelOpen}
      />

      {showSettings && <SettingsDialog
        setLocale={setLocaleChoice}
        theme={themeChoice ?? 'dark'}
        setTheme={setThemeChoice}
        closeSettings={closeSettings}
        workspaceMode={workspaceMode}
        startEngineAnalysis={startEngineAnalysis}
        setWorkspaceMode={setWorkspaceMode}
        assistMode={assistMode}
        setAssistMode={setAssistMode}
        guideDismissed={guideDismissed}
        setGuideDismissed={setGuideDismissed}
        notationStyle={notationStyle}
        setNotationStyle={setNotationStyle}
        pieceStyle={pieceStyle}
        setPieceStyle={setPieceStyle}
        boardLook={boardLook}
        setBoardLook={setBoardLook}
        gameMode={gameMode}
        applyMode={applyMode}
        orientation={orientation}
        setOrientation={setOrientation}
        uiDensity={uiDensity}
        setUiDensity={setUiDensity}
        leftPanelOpen={leftPanelOpen}
        rightPanelOpen={rightPanelOpen}
        onToggleLeftPanel={() => setLeftWidth(w => w > 0 ? 0 : initialPanelWidth(DEFAULT_LEFT_PANEL_WIDTH))}
        onToggleRightPanel={() => setRightWidth(w => w > 0 ? 0 : initialPanelWidth(DEFAULT_RIGHT_PANEL_WIDTH))}
        analysisEngineMode={analysisEngineMode}
        setAnalysisEngineMode={setAnalysisEngineMode}
        searchDepth={searchDepth}
        setSearchDepth={setSearchDepth}
        liveAnalysisDepth={liveAnalysisPolicy.primary.depth}
        engineThreadChoices={engineThreadChoices}
        engineHashChoices={engineHashChoices}
        engineBootConfig={engineBootConfig}
        setEngineThreads={setEngineThreads}
        setEngineHashMB={setEngineHashMB}
        aiSpeed={aiSpeed}
        handleSpeedChange={handleSpeedChange}
        soundEnabled={soundEnabled}
        handleSoundToggle={handleSoundToggle}
        resetPreferences={resetPreferences}
        resetGame={resetGame}
      />}

      {/* New game menu */}
      {showNewGameMenu && <NewGameDialog
        closeNewGameMenu={closeNewGameMenu}
        newGameDialogRef={newGameDialogRef}
        aiStrength={aiStrength}
        setAiStrength={setAiStrength}
        handleLoadFen={handleLoadFen}
        clearFenError={clearFenError}
        setEditorGameMode={setEditorGameMode}
        setEditorSeed={setEditorSeed}
        setShowBoardEditor={setShowBoardEditor}
        handleUndoMoveLineFile={handleUndoMoveLineFile}
        directImportCancelRef={directImportCancelRef}
        directImportFocusRef={directImportFocusRef}
        handleImportMoveLine={handleImportMoveLine}
        handleMoveLineFileDrop={handleMoveLineFileDrop}
        cancelDirectImport={cancelDirectImport}
        viewportSize={viewportSize}
        handlePickMoveLineFile={handlePickMoveLineFile}
        moveLineFileInputRef={moveLineFileInputRef}
        handleMoveLineFileChange={handleMoveLineFileChange}
        startNewGameFromMenu={startNewGameFromMenu}
        form={newGameForm}
        initialFocus={newGameInitialFocus.current}
        timeControlChoice={timeControlChoice}
        setTimeControlChoice={setTimeControlChoice}
      />}

      <div className="main-container" data-mobile-tab={isMobile ? mobileAnalysisTab : undefined}>
        <div className="main-workspace">
        <LeftPanel
          startLeftResize={startLeftResize}
          leftWidth={leftWidth}
          setLeftWidth={setLeftWidth}
          handleLeftResizeKeyDown={handleLeftResizeKeyDown}
          leftPanelOpen={leftPanelOpen}
          isMobile={isMobile}
          handleTablistKeyDown={handleTablistKeyDown}
          leftPanelTab={leftPanelTab}
          setLeftPanelTab={setLeftPanelTab}
          focusedPlay={focusedPlay}
          bookHelpHidden={bookHelpHidden}
          dueMistakeCount={dueMistakeCount}
          mistakeCards={mistakeCards}
          nextMistakeDueAt={nextMistakeDueAt}
          queueClock={queueClock}
          startPuzzleSession={startPuzzleSession}
          playClassicEndgame={playClassicEndgame}
          playerSide={playerSide}
          aiStrength={aiStrength}
          isAiTurn={isAiTurn}
          paused={paused}
          gameResult={gameResult}
          currentMoveIndex={currentMoveIndex}
          dismissGameOverForReview={dismissGameOverForReview}
          shouldShowWdlBar={shouldShowWdlBar}
          displayWdl={displayWdl}
          isSearching={isSearching}
          graphVisible={graphVisible}
          moveHistory={moveHistory}
          displayEvalScore={displayEvalScore}
          displayEvalScoreKind={displayEvalScoreKind}
          displayEvalBoundText={displayEvalBoundText}
          analysisActivity={analysisActivity}
          notationStyle={notationStyle}
          graphBranchCounts={graphBranchCounts}
          rootGraphBranchCount={rootGraphBranchCount}
          graphLoadSweepToken={graphLoadSweepToken}
          jumpToMove={jumpToMove}
          assistMode={assistMode}
          openingCandidates={openingCandidates}
          handlePlayBookMove={handlePlayBookMove}
          board={board}
          cloudBook={cloudBook}
          cloudBookEnabled={cloudBookEnabled}
          setCloudBookEnabled={setCloudBookEnabled}
          cloudBookMoveLimit={cloudBookMoveLimit}
          sideToMove={sideToMove}
          sideToMoveLabel={sideToMoveLabel}
          cloudBookReading={cloudBookReading}
          cloudPv={cloudPv}
          cloudPvReading={cloudPvReading}
          cloudPvTokens={cloudPvTokens}
          handlePlayPvLine={handlePlayPvLine}
          goToFirstMove={goToFirstMove}
          canGoBack={canGoBack}
          goToPreviousMove={goToPreviousMove}
          goToNextMove={goToNextMove}
          canGoForward={canGoForward}
          goToLatestMove={goToLatestMove}
          viewedPly={viewedPly}
          libraryExplorerStatus={libraryExplorerStatus}
          libraryExplorerSkipped={libraryExplorerSkipped}
          retryLibraryExplorer={retryLibraryExplorer}
          libraryPositionReport={libraryPositionReport}
          openLibraryPanel={openLibraryPanel}
          savedGames={savedGames}
          handleLoadGame={handleLoadGame}
          setAnalysisTab={setAnalysisTab}
          setMobileAnalysisTab={setMobileAnalysisTab}
          setMobileView={setMobileView}
          libraryLoading={libraryLoading}
          libraryViewState={libraryViewState}
          rememberLibraryViewState={rememberLibraryViewState}
          librarySearchRequest={librarySearchRequest}
          handleLibrarySearchFocused={handleLibrarySearchFocused}
          handleDeleteSavedGame={handleDeleteSavedGame}
          renameGameInLibrary={renameGameInLibrary}
          loadedSavedStudy={loadedSavedStudy}
          canSaveCurrentPosition={canSaveCurrentPosition}
          savingWouldDropTheReview={savingWouldDropTheReview}
          savedToast={savedToast}
          lastSaveWasUpdate={lastSaveWasUpdate}
          handleUpdateSavedStudy={handleUpdateSavedStudy}
          isAiMode={isAiMode}
          stepPendingRef={stepPendingRef}
          pause={pause}
          stopAnalysis={stopAnalysis}
          setPracticeStudy={setPracticeStudy}
          libraryState={libraryState}
          refreshGameLibrary={refreshGameLibrary}
          handleLoadHistoricalGame={handleLoadHistoricalGame}
        />

        <BoardStage
          isMobile={isMobile}
          mobileView={mobileView}
          sideToMove={sideToMove}
          sideToMoveText={sideToMoveText}
          engineRequired={engineRequired}
          workspaceMode={workspaceMode}
          handleStartBoardAnalysis={handleStartBoardAnalysis}
          engineEnabled={engineEnabled}
          evalBarScore={evalBarScore}
          displayEvalClass={displayEvalClass}
          liveEvalLabel={liveEvalLabel}
          evalBarText={evalBarText}
          displayEvalBoundText={displayEvalBoundText}
          evalBarSource={evalBarSource}
          engineNotice={engineNotice}
          mobileEngineLoading={mobileEngineLoading}
          engineDownloadShortText={engineDownloadShortText}
          engineDownloadText={engineDownloadText}
          toggleNewGameMenu={toggleNewGameMenu}
          showNewGameMenu={showNewGameMenu}
          openLibraryPanel={openLibraryPanel}
          aiPlayActive={aiPlayActive}
          paused={paused}
          resume={resume}
          pause={pause}
          mobileMoreActionsButtonRef={mobileMoreActionsButtonRef}
          showMobileBoardActionMenu={showMobileBoardActionMenu}
          mobileActionMenuInitialFocus={mobileActionMenuInitialFocus}
          setShowMobileBoardActionMenu={setShowMobileBoardActionMenu}
          importNotice={importNotice}
          shareLinkNotice={shareLinkNotice}
          detectedOpening={detectedOpening}
          openMoveCommentEditor={openMoveCommentEditor}
          moveCommentTarget={moveCommentTarget}
          isAiTurn={isAiTurn}
          canPlayFromHere={canPlayFromHere}
          playFromHere={playFromHere}
          handleTakeBack={handleTakeBack}
          canTakeBack={canTakeBack}
          runHint={runHint}
          canHint={canHint}
          showMobilePgnAction={showMobilePgnAction}
          copiedToast={copiedToast}
          exportFailureKey={exportFailureKey}
          handleCopyPgn={handleCopyPgn}
          canExportCurrentLine={canExportCurrentLine}
          savedToast={savedToast}
          saveFailedToast={saveFailedToast}
          handleSaveGame={handleSaveGame}
          canSaveCurrentPosition={canSaveCurrentPosition}
          savingWouldDropTheReview={savingWouldDropTheReview}
          recoveryDraftControl={recoveryDraftControl}
          downloadedPgnToast={downloadedPgnToast}
          handleDownloadPgn={handleDownloadPgn}
          showMobileShareAction={showMobileShareAction}
          copiedShareToast={copiedShareToast}
          handleCopyShareLink={handleCopyShareLink}
          canShareCurrentPosition={canShareCurrentPosition}
          copiedFenToast={copiedFenToast}
          handleCopyFen={handleCopyFen}
          showArrows={showArrows}
          setShowArrows={setShowArrows}
          setOrientation={setOrientation}
          setShowCommandPalette={setShowCommandPalette}
          toggleSettings={toggleSettings}
          showSettings={showSettings}
          beginnerGuide={beginnerGuide}
          drill={drill}
          hintText={hintText}
          showEvalBar={showEvalBar}
          orientation={orientation}
          boardAiStatusText={boardAiStatusText}
          aiMoveError={aiMoveError}
          board={board}
          selected={selected}
          validTargets={validTargets}
          handleSquareClick={handleSquareClick}
          handleCancelBoardSelection={handleCancelBoardSelection}
          gameResult={gameResult}
          pieceStyle={pieceStyle}
          notationStyle={notationStyle}
          userHighlights={userHighlights}
          handleToggleHighlight={handleToggleHighlight}
          handleAddUserArrow={handleAddUserArrow}
          boardArrows={boardArrows}
          inCheck={inCheck}
          drillCopy={drillCopy}
          drillVerdictKind={drillVerdictKind}
          puzzleSession={puzzleSession}
          retryDrillAnalysis={retryDrillAnalysis}
          canRetryDrillAnalysis={canRetryDrillAnalysis}
          retryDrillMoment={retryDrillMoment}
          showDrillAnswer={showDrillAnswer}
          stopMistakeDrill={stopMistakeDrill}
          advanceDrill={advanceDrill}
          drillIsLast={drillIsLast}
          showPhoneEngineStrip={showPhoneEngineStrip}
          drillAsking={drillAsking}
          phoneStripPv={phoneStripPv}
          cloudStandIn={cloudStandIn}
          handlePlayPvLine={handlePlayPvLine}
          openPhoneEngineLines={openPhoneEngineLines}
          gameMode={gameMode}
          gameClock={workspaceMode === 'play' ? gameClock.view : null}
          selectedPiece={selectedPiece}
          selectedSquareText={selectedSquareText}
          selectedPieceText={selectedPieceText}
          moveRuleHint={moveRuleHint}
          boardDetailText={boardDetailText}
          materialText={materialText}
          materialSummary={materialSummary}
          visibleRepetition={visibleRepetition}
          repetitionNoticeRef={repetitionNoticeRef}
          cloudRuleText={cloudRuleText}
          canAskCloudAboutChase={canAskCloudAboutChase}
          setCloudBookEnabled={setCloudBookEnabled}
          cloudRule={cloudRule}
          captureFree={captureFree}
          boardAnnouncement={boardAnnouncement}
          goToFirstMove={goToFirstMove}
          canGoBack={canGoBack}
          goToPreviousMove={goToPreviousMove}
          timelineA11yText={timelineA11yText}
          timelineCompactText={timelineCompactText}
          goToNextMove={goToNextMove}
          canGoForward={canGoForward}
          goToLatestMove={goToLatestMove}
        />

        <MobileAnalysisNav
          isMobile={isMobile}
          mobileView={mobileView}
          board={board}
          orientation={orientation}
          pieceStyle={pieceStyle}
          sideToMove={sideToMove}
          timelineCompactText={timelineCompactText}
          focusBoard={focusBoard}
          handleTablistKeyDown={handleTablistKeyDown}
          mobileAnalysisTab={mobileAnalysisTab}
          setAnalysisTab={setAnalysisTab}
          setMobileAnalysisTab={setMobileAnalysisTab}
          workspaceMode={workspaceMode}
          startEngineAnalysis={startEngineAnalysis}
          setLeftPanelTab={setLeftPanelTab}
        />

        <RightPanel
          startRightResize={startRightResize}
          rightWidth={rightWidth}
          setRightWidth={setRightWidth}
          handleRightResizeKeyDown={handleRightResizeKeyDown}
          rightPanelOpen={rightPanelOpen}
          isMobile={isMobile}
          handleTablistKeyDown={handleTablistKeyDown}
          analysisTab={analysisTab}
          setAnalysisTab={setAnalysisTab}
          setMobileAnalysisTab={setMobileAnalysisTab}
          workspaceMode={workspaceMode}
          startEngineAnalysis={startEngineAnalysis}
          breadcrumbVisible={breadcrumbVisible}
          treeNodes={treeNodes}
          rootNodeId={rootNodeId}
          rootFen={rootFen}
          currentNodeId={currentNodeId}
          currentMoveIndex={currentMoveIndex}
          activeLineNodeIds={activeLineNodeIds}
          notationStyle={notationStyle}
          jumpToNode={jumpToNode}
          beginnerGuide={beginnerGuide}
          moveTreeVisible={moveTreeVisible}
          moveStructure={moveStructure}
          handleDeleteNode={handleDeleteNode}
          showMobileBoard={showMobileBoard}
          openLibraryPanel={openLibraryPanel}
          lineRecordedResult={lineRecordedResult}
          hasMoveTreeMoves={hasMoveTreeMoves}
          hasStudyBranches={hasStudyBranches}
          mainLinePinned={mainLinePinned}
          viewingStudyMainLine={viewingStudyMainLine}
          studyControlsDisabled={studyControlsDisabled}
          pinActiveStudyLine={pinActiveStudyLine}
          openStudyMainLine={openStudyMainLine}
          unpinMainLine={unpinMainLine}
          gameMetadata={gameMetadata}
          setGameMetadata={setGameMetadata}
          selectedRecordedResult={selectedRecordedResult}
          automaticPositionResult={automaticPositionResult}
          moveCommentTarget={moveCommentTarget}
          noteEditorsHidden={noteEditorsHidden}
          setNodeRecordedResult={setNodeRecordedResult}
          setGameResult={setGameResult}
          studyNotes={studyNotes}
          gameIdentity={gameIdentity}
          studyNotesViewRef={studyNotesViewRef}
          rememberStudyNotesView={rememberStudyNotesView}
          setNodeGlyphs={setNodeGlyphs}
          moveCommentDraft={moveCommentDraft}
          handleMoveCommentChange={handleMoveCommentChange}
          commitMoveComment={commitMoveComment}
          canCopyRecord={canCopyRecord}
          exportFailureKey={exportFailureKey}
          handleCopyRecord={handleCopyRecord}
          copiedRecordToast={copiedRecordToast}
          reviewStatus={reviewStatus}
          reviewError={reviewError}
          reviewProgress={reviewProgress}
          reviewCompletedSteps={reviewCompletedSteps}
          reviewTotalSteps={reviewTotalSteps}
          reviewMatchesActiveLine={reviewMatchesActiveLine}
          reviewSummary={reviewSummary}
          reviewNarrativeTags={reviewNarrativeTags}
          reviewPhaseAccuracy={reviewPhaseAccuracy}
          reviewPhaseByMoveIndex={reviewPhaseByMoveIndex}
          canStartReview={canStartReview}
          reviewStartLabel={reviewStartLabel}
          reviewStartTitle={reviewStartTitle}
          startGameReview={startGameReview}
          handleCancelReview={handleCancelReview}
          clearCompletedReview={clearCompletedReview}
          handlePlayReviewBestMove={handlePlayReviewBestMove}
          handlePracticeReviewMoment={handlePracticeReviewMoment}
          startMistakeDrill={startMistakeDrill}
          canStartDrill={canStartDrill}
          formatReviewMoveText={formatReviewMoveText}
          formatReviewLineText={formatReviewLineText}
          enginePvLineCount={enginePvLineCount}
          setEnginePvLineCount={setEnginePvLineCount}
          deepDiveActive={deepDiveActive}
          stopDeepDive={stopDeepDive}
          runDeepDive={runDeepDive}
          canDeepDive={canDeepDive}
          deepSearchMode={deepSearchMode}
          deepDiveBudget={deepDiveBudget}
          deepSearchLimitText={deepSearchLimitText}
          setDeepSearchMode={setDeepSearchMode}
          threatActive={threatActive}
          stopThreat={stopThreat}
          runThreatSearch={runThreatSearch}
          canShowThreat={canShowThreat}
          threatFen={threatFen}
          sideToMoveLabel={sideToMoveLabel}
          sideToMove={sideToMove}
          candidateButtonRef={candidateButtonRef}
          candidatePickerOpen={candidatePickerOpen}
          closeCandidatePicker={closeCandidatePicker}
          openCandidatePicker={openCandidatePicker}
          canCompareCandidates={canCompareCandidates}
          handleRestartEngine={handleRestartEngine}
          engineRequired={engineRequired}
          engineHashFeedback={engineHashFeedback}
          handleClearEngineHash={handleClearEngineHash}
          isReady={isReady}
          isSearching={isSearching}
          isSearchQueued={isSearchQueued}
          engineRecoveryNotice={engineRecoveryNotice}
          engineRecoveryHint={engineRecoveryHint}
          currentPositionCommand={currentPositionCommand}
          board={board}
          candidateActive={candidateActive}
          candidateSearch={candidateSearch}
          gameResult={gameResult}
          isAiTurn={isAiTurn}
          candidateBudgetLabel={candidateBudgetLabel}
          compareCandidateMoves={compareCandidateMoves}
          leaveCandidateSearch={leaveCandidateSearch}
          handlePlayPvLine={handlePlayPvLine}
          handleKeepPvLine={handleKeepPvLine}
          isAnalysisLineKept={isAnalysisLineKept}
          currentFen={currentFen}
          copiedPvIndex={copiedPvIndex}
          spotlightPvIndex={spotlightPvIndex}
          setSpotlightPvIndex={setSpotlightPvIndex}
          handlePlayPvMove={handlePlayPvMove}
          handleCopyPvLine={handleCopyPvLine}
          engineCoreDetail={engineCoreDetail}
          engineVariant={engineVariant}
          engineBootConfig={engineBootConfig}
          analysisEngineMode={analysisEngineMode}
          telemetry={telemetry}
          analysisIsStalled={analysisIsStalled}
          analysisActivity={analysisActivity}
          analysisMultiPv={analysisMultiPv}
          analysisWdlEnabled={analysisWdlEnabled}
          assistMode={assistMode}
          liveAnalysisPolicy={liveAnalysisPolicy}
          recommendations={recommendations}
          analysisRequestKey={analysisRequestKey}
          engineEnabled={engineEnabled}
        />
        </div>
        <NoticeStack
          discardedAutoSave={discardedAutoSave}
          discardedAutoSaveTimeout={discardedAutoSaveTimeout}
          setDiscardedAutoSave={setDiscardedAutoSave}
          undoDiscardedAutoSave={undoDiscardedAutoSave}
          dismissDiscardedAutoSave={dismissDiscardedAutoSave}
          libraryUndo={libraryUndo}
          libraryUndoTimeout={libraryUndoTimeout}
          libraryUndoButtonRef={libraryUndoButtonRef}
          handleUndoLibraryDelete={handleUndoLibraryDelete}
          setLibraryUndo={setLibraryUndo}
          dismissLibraryUndo={dismissLibraryUndo}
          deleteUndo={deleteUndo}
          deleteUndoTimeout={deleteUndoTimeout}
          handleUndoDelete={handleUndoDelete}
          dismissDeleteUndo={dismissDeleteUndo}
          moveCapacityError={moveCapacityError}
          dismissMoveCapacityError={dismissMoveCapacityError}
          saveFailedToast={saveFailedToast}
          librarySaveError={librarySaveError}
          setSaveFailedToast={setSaveFailedToast}
          openLibraryPanel={openLibraryPanel}
          recoveryProblems={recoveryProblems}
          autoSaveRecovery={autoSaveRecovery}
          setRecoveryDownloadFailed={setRecoveryDownloadFailed}
          recoveryDownloadFailed={recoveryDownloadFailed}
          setRecoveryState={setRecoveryState}
          autoSaveIssue={autoSaveIssue}
          handleDownloadPgn={handleDownloadPgn}
          exportFailureKey={exportFailureKey}
          persistAutoSave={persistAutoSave}
          snapshotForStorage={snapshotForStorage}
          currentGameSnapshot={currentGameSnapshot}
          emptySavedStudy={emptySavedStudy}
        />
      </div>

      <BottomBar
        bottomPanelOpen={bottomPanelOpen}
        setBottomPanelOpen={setBottomPanelOpen}
        engineEnabled={engineEnabled}
        isSearching={isSearching}
        isSearchQueued={isSearchQueued}
        canExportCurrentLine={canExportCurrentLine}
        toggleNewGameMenu={toggleNewGameMenu}
        showNewGameMenu={showNewGameMenu}
        saveFailedToast={saveFailedToast}
        handleSaveGame={handleSaveGame}
        canSaveCurrentPosition={canSaveCurrentPosition}
        savingWouldDropTheReview={savingWouldDropTheReview}
        savedToast={savedToast}
        exportFailureKey={exportFailureKey}
        handleCopyPgn={handleCopyPgn}
        copiedToast={copiedToast}
        handleDownloadPgn={handleDownloadPgn}
        downloadedPgnToast={downloadedPgnToast}
        handleCopyShareLink={handleCopyShareLink}
        canShareCurrentPosition={canShareCurrentPosition}
        copiedShareToast={copiedShareToast}
        canPlayFromHere={canPlayFromHere}
        playFromHere={playFromHere}
        sideToMove={sideToMove}
        aiPlayActive={aiPlayActive}
        hintMove={hintMove}
        runHint={runHint}
        canHint={canHint}
        isAiTurn={isAiTurn}
        hintPending={hintPending}
        handleTakeBack={handleTakeBack}
        canTakeBack={canTakeBack}
        takeBackPlies={takeBackPlies}
        moveHistory={moveHistory}
        reviewStatus={reviewStatus}
        startGameReview={startGameReview}
        reviewStartTitle={reviewStartTitle}
        canStartReview={canStartReview}
        reviewStartLabel={reviewStartLabel}
        reviewCompletedSteps={reviewCompletedSteps}
        reviewTotalSteps={reviewTotalSteps}
        reviewProgress={reviewProgress}
        handleCancelReview={handleCancelReview}
        reviewSummary={reviewSummary}
        completedReviewSummaryLabel={completedReviewSummaryLabel}
        setAnalysisTab={setAnalysisTab}
        setMobileAnalysisTab={setMobileAnalysisTab}
        clearCompletedReview={clearCompletedReview}
        isAiMode={isAiMode}
        gameMode={gameMode}
        detectedOpening={detectedOpening}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        goToFirstMove={goToFirstMove}
        goToPreviousMove={goToPreviousMove}
        goToNextMove={goToNextMove}
        goToLatestMove={goToLatestMove}
        paused={paused}
        pause={pause}
        resume={resume}
        step={step}
        aiSpeed={aiSpeed}
        handleSpeedChange={handleSpeedChange}
        currentMoveIndex={currentMoveIndex}
        jumpToMove={jumpToMove}
        aDialogIsOpen={aDialogIsOpen}
        showMobileBoardActionMenu={showMobileBoardActionMenu}
        bottomEngineStatus={bottomEngineStatus}
        inCheck={inCheck}
        hintText={hintText}
        workspaceMode={workspaceMode}
        currentFen={currentFen}
        handleCopyFen={handleCopyFen}
        copiedFenToast={copiedFenToast}
      />

      <MobileTabBar
        isMobile={isMobile}
        studySaveControl={studySaveControl}
        mobileView={mobileView}
        showMobileBoard={showMobileBoard}
        setMobileView={setMobileView}
      />

      <CommandPaletteModal
        open={showCommandPalette}
        commands={paletteCommands}
        onClose={() => setShowCommandPalette(false)}
      />

      {visibleGameResult && (
        <GameOverModal
          result={visibleGameResult}
          reason={visibleGameOverReason}
          onNewGame={() => { if (resetGame()) armForNewGame(gameClock.view?.control ?? null); }}
          onReview={dismissGameOverForReview}
        />
      )}

      {showBoardEditor && (
        <BoardEditor
          initialBoard={editorSeed?.board ?? board}
          initialSide={editorSeed?.sideToMove ?? sideToMove}
          pieceStyle={pieceStyle}
          onCancel={() => { setShowBoardEditor(false); setEditorSeed(null); }}
          onApply={handleApplyEditedPosition}
        />
      )}

      {showRuleLessons && <RuleLessons pieceStyle={pieceStyle} onClose={() => setShowRuleLessons(false)} />}

      {practiceStudy && <StudyPracticeDialog game={practiceStudy} pieceStyle={pieceStyle} notationStyle={notationStyle} onClose={() => setPracticeStudy(null)} />}

      {autoSaveRecovery && (
        <AutoSaveRecoveryModal
          error={recoveryError}
          onDownload={() => {
            const raw = readAutoSaveDraftRaw(autoSaveRecovery.draftId) ?? JSON.stringify(autoSaveRecovery);
            if (!downloadTextFile('xiangqi-recovery.json', raw, 'application/json')) setRecoveryError('Download failed. Your recovery data is still kept; try again.');
          }}
          drafts={recoveryDrafts}
          draftId={autoSaveRecovery.draftId}
          onSelectDraft={id => { setRecoveryError(null); setAutoSaveRecovery(recoveryDrafts.find(draft => draft.draftId === id) ?? null); }}
          savedAt={autoSaveRecovery.savedAt}
          moveCount={autoSaveRecovery.game.moves.length}
          /* The link's `moves` only reach where it opens; count the loaded line instead. */
          incomingLink={incomingLink && { moveCount: Math.max(incomingLink.moveCount, moveHistory.length) }}
          onRestore={restoreAutoSavedGame}
          onDismiss={dismissAutoSaveRecovery}
          onLater={() => { setAutoSaveRecovery(null); requestAnimationFrame(focusBoard); }}
        />
      )}
    </main>
    </BoardLookContext.Provider>
    </I18nContext.Provider>
  );
}

App.displayName = 'App';
export default App;
