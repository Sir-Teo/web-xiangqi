/**
 * The command palette's commands. Built only while the palette is open, from a context App
 * hands over, so their text and wiring load with the palette rather than at startup.
 */
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { Translate } from '../i18n/core';
import type { LiveAnalysisSource } from '../hooks/useLiveAnalysis';
import '../i18n/messages/en/palette';
import '../i18n/messages/en/utilsTextStartup';
import type { BoardOrientation } from './Board/Board';
import type { LibrarySearchFocusRequest } from './Library/LibraryPanel';
import { saveStudyShortcutLabel, type Command } from '../utils/commandPalette';
import { ENGINE_DOWNLOAD_MB } from '../utils/engineAssetProgress';
import { RULE_LESSONS } from '../utils/ruleLessons';
import { CLOUD_BOOK_SITE_NAME } from '../utils/cloudBook';
import type { BoardImageRequest } from '../utils/boardImageCommand';
import { boardImageCommands } from '../utils/boardImagePalette';
import type { GameMode } from '../utils/gameModes';
import { PIECE_STYLES, pieceStyleDescription, type PieceStyle } from '../utils/pieceStyle';
import type { BoardState, Side } from '../utils/xiangqi';
import { NOTATION_STYLES, NOTATION_STYLE_LABELS, formatLineInStyle, notationChoiceOf, type NotationChoice, type XiangqiNotationStyle } from '../utils/xiangqiNotation';

/** Extra search words; the in-use style's hint says "in use" instead, so these keep it findable. */
const NOTATION_STYLE_KEYWORDS: Record<NotationChoice, string[]> = {
  uci: ['coordinates', 'engine', 'h2e2', 'uci', 'algebraic'],
  wxf: ['letters', 'wxf', 'federation', 'english', 'c2=5'],
  chinese: ['chinese', 'characters', 'hanzi', '中文', '炮二平五'],
};

type AnalysisTab = 'tree' | 'review' | 'engine';

/** The commands that depend on the engine's streaming lines. */
export type PaletteEngineFields = 'canKeepBestLine' | 'topAnalysisMoves' | 'canPlayBestMove';

/**
 * What App hands the palette: the engine-dependent fields are read from the line store in
 * the palette (`CommandPaletteHost`), so engine output does not render App while it is open.
 */
export type PaletteHostContext = Omit<PaletteContext, PaletteEngineFields> & {
  liveAnalysis: LiveAnalysisSource;
  /** The engine may play a move now; whether it has one is read from its lines. */
  canPlayEngineMove: boolean;
  isAnalysisLineKept: (moves: string[]) => boolean;
};

/** Everything the commands read or run. App builds it only while the palette is open. */
export interface PaletteContext {
  board: BoardState;
  sideToMove: Side;
  currentNodeId: string;
  notationStyle: XiangqiNotationStyle;
  pieceStyle: PieceStyle;
  showArrows: boolean;
  soundEnabled: boolean;
  cloudBookEnabled: boolean;
  engineEnabled: boolean;
  engineRequired: boolean;
  isReady: boolean;
  aiPlayActive: boolean;
  isAiTurn: boolean;
  loadedSavedStudy: boolean;
  savingWouldDropTheReview: boolean;
  canSaveCurrentPosition: boolean;
  canShareCurrentPosition: boolean;
  canExportCurrentLine: boolean;
  canCopyRecord: boolean;
  canStartReview: boolean;
  reviewStartTitle: string;
  reviewStatus: string;
  moveCommentTarget: string | null;
  studyNoteCount: number;
  canKeepBestLine: boolean;
  topAnalysisMoves: string[] | null;
  canPinStudyMainLine: boolean;
  mainLinePinned: boolean;
  studyControlsDisabled: boolean;
  viewingStudyMainLine: boolean;
  deepDiveActive: boolean;
  canDeepDive: boolean;
  deepSearchInfinite: boolean;
  deepDiveMoveTimeMs: number;
  canCompareCandidates: boolean;
  pieceValuesOn: boolean;
  setPieceValuesOn: (next: boolean) => void;
  threatActive: boolean;
  canShowThreat: boolean;
  hasThreatFen: boolean;
  canHint: boolean;
  canPlayBestMove: boolean;
  canStartDrill: boolean;
  drillMomentCount: number;
  canTakeBack: boolean;
  takeBackPlies: number;
  canPlayFromHere: boolean;
  hasUserMarkers: boolean;
  canDeleteCurrentMove: boolean;

  dialogLauncherRef: MutableRefObject<HTMLElement | null>;
  newGameInitialFocus: MutableRefObject<'default' | 'import'>;
  studyEditorFocusRequestRef: MutableRefObject<number>;

  startEngineAnalysis: () => void;
  resetGame: () => void;
  openLibraryPanel: () => void;
  setLibrarySearchRequest: Dispatch<SetStateAction<LibrarySearchFocusRequest | undefined>>;
  handleSaveGame: () => void;
  handleUpdateSavedStudy: () => void;
  startGameReview: () => void;
  handleCopyPgn: () => Promise<unknown> | void;
  handleDownloadPgn: () => void;
  openNewGameMenu: () => void;
  setShowSettings: Dispatch<SetStateAction<boolean>>;
  setEditorGameMode: Dispatch<SetStateAction<GameMode | null>>;
  setShowBoardEditor: Dispatch<SetStateAction<boolean>>;
  setShowRuleLessons: Dispatch<SetStateAction<boolean>>;
  openMoveCommentEditor: () => void;
  openAnalysisPanel: (tab: AnalysisTab) => void;
  handleCopyRecord: () => Promise<unknown> | void;
  handleKeepPvLine: (moves: string[]) => void;
  handleCopyShareLink: () => Promise<unknown> | void;
  pinActiveStudyLine: () => void;
  openStudyMainLine: () => void;
  unpinMainLine: () => void;
  stopDeepDive: () => void;
  runDeepDive: () => void;
  openCandidatePicker: () => void;
  stopThreat: () => void;
  runThreatSearch: () => void;
  runHint: () => void;
  handlePlayPvLine: (moves: string[], count: number) => void;
  setAnalysisTab: Dispatch<SetStateAction<AnalysisTab>>;
  startMistakeDrill: () => void;
  handleTakeBack: () => void;
  playFromHere: () => void;
  setCloudBookEnabled: Dispatch<SetStateAction<boolean>>;
  setOrientation: Dispatch<SetStateAction<BoardOrientation>>;
  setShowArrows: Dispatch<SetStateAction<boolean>>;
  clearBoardMarkers: () => void;
  setNotationStyle: (style: XiangqiNotationStyle) => void;
  setPieceStyle: Dispatch<SetStateAction<PieceStyle>>;
  workspaceMode: 'play' | 'analysis';
  setWorkspaceMode: (mode: 'play' | 'analysis') => void;
  /** "?" lists the keys instead of the commands. */
  shortcutsOnly: boolean;
  setShowCommandPalette: (open: boolean | 'shortcuts') => void;
  handleSoundToggle: (enabled: boolean) => void;
  handleCopyFen: () => Promise<unknown> | void;
  handleRestartEngine: () => void;
  handleClearEngineHash: () => void;
  handleDeleteNode: (nodeId: string) => void;
  openGraphPanel: () => void;
  goToFirstMove: () => void;
  goToLatestMove: () => void;
  /** The board as shown, for a PNG saved or copied from the palette. */
  boardImage: BoardImageRequest;
  /** Notes wait while a game is played; they open when it ends, or in Analysis. */
  noteEditorsHidden: boolean;
}

/** Opens the move tree and focuses the study-notes search once nothing else has taken focus. */
function findStudyNotes(c: PaletteContext): void {
  const request = ++c.studyEditorFocusRequestRef.current;
  const source = c.dialogLauncherRef.current;
  c.openAnalysisPanel('tree');
  window.setTimeout(() => {
    if (request !== c.studyEditorFocusRequestRef.current
      || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
    const input = document.getElementById('study-notes-search') as HTMLInputElement | null;
    const active = document.activeElement;
    if (active !== document.body && active !== source && active !== input) return;
    const details = document.getElementById('study-notes') as HTMLDetailsElement | null;
    if (details) details.open = true;
    input?.focus(); input?.select();
  }, 0);
}

export function buildPaletteCommands(c: PaletteContext, t: Translate): Command[] {
  const needPosition = t('palette.needPosition');
  const needLine = t('palette.needLine');
  const analysisOnly = t('palette.analysisOnly');
  const otherSide = t(c.sideToMove === 'w' ? 'side.black' : 'side.red');
  const sideToMove = t(c.sideToMove === 'w' ? 'side.red' : 'side.black');
  const topMoves = c.topAnalysisMoves;
  const nextPieceStyle = PIECE_STYLES[(PIECE_STYLES.indexOf(c.pieceStyle) + 1) % PIECE_STYLES.length];
  const studyShortcut = saveStudyShortcutLabel();
  return [
    { id: 'start-engine-analysis', label: t('palette.startEngine'), keywords: ['download', 'pikafish', 'activate'],
      hint: t('palette.startEngineHint', { size: ENGINE_DOWNLOAD_MB }), disabled: c.engineEnabled, run: c.startEngineAnalysis },
    { id: 'play-mode', label: t('palette.playMode'), hint: t('palette.playModeHint'), keywords: ['workspace', 'hide', 'analysis'],
      disabled: c.workspaceMode === 'play', run: () => c.setWorkspaceMode('play') },
    { id: 'new-game', label: t('palette.newGame'), keywords: ['restart', 'start', 'opponent', 'clock'], run: c.openNewGameMenu },
    { id: 'reset-board', label: t('palette.resetBoard'), hint: t('palette.resetBoardHint'), keywords: ['clear', 'restart', 'fresh'], run: () => { c.resetGame(); } },
    { id: 'library', label: t('palette.library'), hint: t('palette.libraryHint'), keywords: ['open', 'load'], run: c.openLibraryPanel },
    { id: 'search-library', label: t('palette.searchLibrary'), hint: t('palette.searchLibraryHint'), keywords: ['find', 'saved', 'filter'], run: () => {
      c.openLibraryPanel();
      c.setLibrarySearchRequest({ source: c.dialogLauncherRef.current });
    } },
    {
      id: 'save-game',
      label: t('palette.saveGame'),
      hint: c.canSaveCurrentPosition ? undefined : needPosition,
      keywords: ['store', 'keep'],
      shortcut: c.loadedSavedStudy ? undefined : studyShortcut,
      disabled: !c.canSaveCurrentPosition,
      run: c.handleSaveGame,
    },
    {
      id: 'update-saved-study', label: t('palette.updateStudy'),
      hint: c.loadedSavedStudy
        ? t(c.savingWouldDropTheReview ? 'palette.updateStudyDropsReview' : 'palette.updateStudyHint')
        : t('palette.updateStudyNone'),
      keywords: ['replace', 'overwrite', 'library'], disabled: !c.loadedSavedStudy || !c.canSaveCurrentPosition,
      shortcut: c.loadedSavedStudy ? studyShortcut : undefined,
      run: c.handleUpdateSavedStudy,
    },
    {
      id: 'review-game',
      label: t('palette.reviewGame'),
      hint: c.canStartReview ? undefined : c.reviewStartTitle,
      keywords: ['accuracy', 'blunders', 'report'],
      disabled: !c.canStartReview,
      run: c.startGameReview,
    },
    {
      id: 'copy-pgn',
      label: t('palette.copyPgn'),
      hint: c.canExportCurrentLine ? undefined : needLine,
      keywords: ['clipboard', 'export'],
      disabled: !c.canExportCurrentLine,
      run: () => { void c.handleCopyPgn(); },
    },
    {
      id: 'download-pgn',
      label: t('palette.exportPgn'),
      hint: c.canExportCurrentLine ? undefined : needLine,
      keywords: ['download', 'file', 'save'],
      disabled: !c.canExportCurrentLine,
      run: c.handleDownloadPgn,
    },
    {
      id: 'import-record',
      label: t('palette.importRecord'),
      hint: t('palette.importRecordHint'),
      keywords: ['paste', 'load', 'open', 'pgn', 'wxf', 'uci', 'record', 'moves', 'line', 'notation', '棋谱'],
      run: () => {
        c.openNewGameMenu();
        c.newGameInitialFocus.current = 'import';
      },
    },
    {
      id: 'setup-position',
      label: t('palette.setupPosition'),
      hint: t('palette.setupPositionHint'),
      keywords: ['editor', 'board', 'compose', 'endgame', 'fen', 'edit'],
      run: () => { c.setShowSettings(false); c.setEditorGameMode(null); c.setShowBoardEditor(true); },
    },
    {
      id: 'learn-rules', label: t('palette.learnRules'), hint: t('palette.learnRulesHint', { count: RULE_LESSONS.length }),
      keywords: ['beginner', 'lesson', 'practice', 'learn', 'tutorial'],
      run: () => { c.setShowSettings(false); c.setShowRuleLessons(true); },
    },
    {
      id: 'write-note',
      label: t('palette.writeNote'),
      hint: c.moveCommentTarget ? t('palette.writeNoteHint', { move: c.moveCommentTarget })
        : t(c.noteEditorsHidden ? 'palette.writeNoteHidden' : 'palette.writeNoteNone'),
      keywords: ['comment', 'annotate', 'study', 'remark', '注释'],
      disabled: !c.moveCommentTarget,
      run: c.openMoveCommentEditor,
    },
    {
      id: 'find-study-notes',
      label: t('palette.findNotes'),
      hint: t(c.studyNoteCount ? 'palette.findNotesHint' : 'palette.findNotesNone'),
      keywords: ['search', 'comment', 'annotation', 'variation', '注释'],
      disabled: !c.studyNoteCount || c.noteEditorsHidden,
      run: () => findStudyNotes(c),
    },
    {
      id: 'copy-record',
      label: t('palette.copyRecord', { style: NOTATION_STYLE_LABELS[c.notationStyle] }),
      hint: c.canCopyRecord ? t('palette.copyRecordHint') : needLine,
      keywords: ['notation', 'chinese', 'wxf', 'text', 'clipboard', '棋谱', 'export'],
      disabled: !c.canCopyRecord,
      run: () => { void c.handleCopyRecord(); },
    },
    {
      id: 'keep-best-line',
      label: t('palette.keepBestLine'),
      hint: t(c.canKeepBestLine ? 'palette.keepBestLineHint' : 'palette.keepBestLineNone'),
      keywords: ['variation', 'study', 'store', 'retain', 'analysis'],
      disabled: !c.canKeepBestLine,
      run: () => { if (topMoves) c.handleKeepPvLine(topMoves); },
    },
    {
      id: 'copy-link',
      label: t('palette.copyLink'),
      hint: c.canShareCurrentPosition ? undefined : needPosition,
      keywords: ['share', 'url'],
      disabled: !c.canShareCurrentPosition,
      run: () => { void c.handleCopyShareLink(); },
    },
    {
      id: 'pin-study-main-line', label: t('palette.pinMainLine'),
      hint: t('palette.pinMainLineHint'), keywords: ['promote', 'variation', 'pin', 'mainline'],
      disabled: !c.canPinStudyMainLine, run: c.pinActiveStudyLine,
    },
    {
      id: 'open-study-main-line', label: t('palette.openMainLine'),
      keywords: ['mainline', 'return'], disabled: !c.mainLinePinned || c.studyControlsDisabled || c.viewingStudyMainLine,
      run: c.openStudyMainLine,
    },
    {
      id: 'unpin-study-main-line', label: t('palette.unpinMainLine'),
      hint: t('palette.unpinMainLineHint'), keywords: ['unpin', 'mainline', 'clear'],
      disabled: !c.mainLinePinned || c.studyControlsDisabled, run: c.unpinMainLine,
    },
    {
      id: 'deep-dive',
      label: t(c.deepDiveActive ? 'palette.deepStop' : 'palette.deepStart'),
      hint: c.deepDiveActive
        ? undefined
        : c.canDeepDive
          ? (c.deepSearchInfinite ? t('palette.deepInfinite') : t('palette.deepSeconds', { seconds: Math.round(c.deepDiveMoveTimeMs / 1000) }))
          : analysisOnly,
      keywords: ['deep', 'search', 'think', 'analyse', 'analyze', 'depth', 'infinite'],
      shortcut: 'D',
      disabled: !c.deepDiveActive && !c.canDeepDive,
      run: () => { if (c.deepDiveActive) c.stopDeepDive(); else c.runDeepDive(); },
    },
    {
      id: 'compare-candidates',
      label: t('palette.compare'),
      hint: t(c.canCompareCandidates ? 'palette.compareHint' : 'palette.compareNone'),
      keywords: ['candidate', 'compare', 'searchmoves', 'what if', 'analysis'],
      disabled: !c.canCompareCandidates,
      run: c.openCandidatePicker,
    },
    {
      id: 'piece-values',
      label: t(c.pieceValuesOn ? 'palette.valuesHide' : 'palette.valuesShow'),
      hint: c.engineEnabled ? t('palette.valuesHint') : analysisOnly,
      keywords: ['value', 'worth', 'piece', 'why', 'evaluation', 'explain', 'material'],
      disabled: !c.pieceValuesOn && !c.engineEnabled,
      run: () => c.setPieceValuesOn(!c.pieceValuesOn),
    },
    {
      id: 'show-threat',
      label: t(c.threatActive ? 'palette.threatStop' : 'palette.threatShow'),
      hint: c.threatActive
        ? t('palette.threatStopHint')
        : c.canShowThreat
          ? t('palette.threatHint', { side: otherSide })
          : c.hasThreatFen ? analysisOnly : t('palette.threatInCheck', { side: sideToMove }),
      keywords: ['threat', 'null', 'pass', 'opponent', 'danger', 'attack', 'idea'],
      shortcut: 'X',
      disabled: !c.threatActive && !c.canShowThreat,
      run: () => { if (c.threatActive) c.stopThreat(); else c.runThreatSearch(); },
    },
    {
      id: 'hint',
      label: t('palette.hint'),
      hint: c.aiPlayActive
        ? t(c.canHint ? 'palette.hintHint' : c.isAiTurn ? 'palette.hintWait' : 'palette.hintNotNow')
        : t('palette.vsEngineOnly'),
      keywords: ['help', 'suggest', 'stuck', 'best move', 'coach'],
      shortcut: 'H',
      disabled: !c.canHint,
      run: c.runHint,
    },
    {
      id: 'play-best-move',
      label: t('palette.playBest'),
      hint: c.canPlayBestMove && topMoves?.[0]
        ? formatLineInStyle(c.board, [topMoves[0]], c.notationStyle, 1)
        : c.engineEnabled ? t('palette.playBestNone') : analysisOnly,
      keywords: ['best', 'engine', 'first', 'line', 'space'],
      shortcut: 'Space',
      disabled: !c.canPlayBestMove,
      run: () => { if (topMoves) c.handlePlayPvLine(topMoves, 1); },
    },
    {
      id: 'learn-from-mistakes',
      label: t('palette.drill'),
      hint: c.canStartDrill
        ? (c.drillMomentCount === 1 ? t('palette.drillOne') : t('palette.drillMany', { count: c.drillMomentCount }))
        : t(c.reviewStatus === 'done' ? 'palette.drillNothing' : 'palette.drillNoReview'),
      keywords: ['drill', 'quiz', 'practice', 'blunder', 'train', 'puzzle', 'find'],
      disabled: !c.canStartDrill,
      run: () => { c.setAnalysisTab('review'); c.startMistakeDrill(); },
    },
    {
      id: 'take-back',
      label: t('palette.takeBack'),
      hint: c.aiPlayActive
        ? t(c.canTakeBack ? (c.takeBackPlies === 1 ? 'palette.takeBackOne' : 'palette.takeBackTwo') : 'palette.takeBackNone')
        : t('palette.vsEngineOnly'),
      keywords: ['undo', 'retract', 'oops', 'back'],
      disabled: !c.canTakeBack,
      run: c.handleTakeBack,
    },
    {
      id: 'play-from-here',
      label: t('palette.playFromHere'),
      hint: c.canPlayFromHere ? t('palette.playFromHereHint') : needPosition,
      keywords: ['practice', 'try', 'again', 'continue', 'engine', 'opponent', 'retry'],
      disabled: !c.canPlayFromHere,
      run: c.playFromHere,
    },
    {
      id: 'cloud-book',
      label: t(c.cloudBookEnabled ? 'palette.cloudOff' : 'palette.cloudOn'),
      hint: c.cloudBookEnabled ? undefined : t('palette.cloudOnHint', { site: CLOUD_BOOK_SITE_NAME }),
      keywords: ['chessdb', 'opening', 'database', 'online', 'book', '云库'],
      run: () => c.setCloudBookEnabled((enabled) => !enabled),
    },
    {
      id: 'flip-board', label: t('palette.flip'), keywords: ['orientation', 'turn', 'rotate', 'side'], shortcut: 'F',
      run: () => c.setOrientation((side) => side === 'red' ? 'black' : 'red'),
    },
    {
      id: 'toggle-arrows',
      label: t(c.showArrows ? 'palette.arrowsHide' : 'palette.arrowsShow'),
      hint: t(c.showArrows ? 'palette.arrowsHideHint' : 'palette.arrowsShowHint'),
      keywords: ['arrow', 'marker', 'overlay', 'highlight', 'draw', 'annotation', 'clutter', 'clean', '箭头'],
      run: () => c.setShowArrows((shown) => !shown),
    },
    {
      id: 'clear-board-markers',
      label: t('palette.clearMarkers'),
      hint: t(c.hasUserMarkers ? 'palette.clearMarkersHint' : 'palette.clearMarkersNone'),
      keywords: ['erase', 'remove', 'marker', 'annotation', 'drawing', 'clean'],
      disabled: !c.hasUserMarkers,
      run: c.clearBoardMarkers,
    },
    /** One command per notation, named so it is findable; the one in use is listed disabled. */
    ...NOTATION_STYLES.map((style): Command => {
      const description = t(`palette.notationAbout.${style}`);
      return {
        id: `notation-${style}`,
        label: t(`palette.notation.${style}`),
        hint: notationChoiceOf(c.notationStyle) === style ? t('palette.notationInUse', { description }) : description,
        keywords: ['notation', 'moves', 'record', 'style', 'write', ...NOTATION_STYLE_KEYWORDS[style]],
        disabled: notationChoiceOf(c.notationStyle) === style,
        run: () => c.setNotationStyle(style),
      };
    }),
    {
      id: 'piece-style',
      label: t(`palette.piecesAs.${nextPieceStyle}`),
      hint: pieceStyleDescription(nextPieceStyle, t),
      keywords: ['pieces', 'glyph', 'chinese', 'wxf', 'beginner', 'set', 'style'],
      run: () => c.setPieceStyle(nextPieceStyle),
    },
    {
      id: 'toggle-sound',
      label: t(c.soundEnabled ? 'palette.soundOff' : 'palette.soundOn'),
      hint: t(c.soundEnabled ? 'palette.soundOffHint' : 'palette.soundOnHint'),
      keywords: ['sound', 'audio', 'mute', 'unmute', 'silence', 'quiet', 'volume', 'effects', '声音'],
      run: () => c.handleSoundToggle(!c.soundEnabled),
    },
    {
      id: 'copy-fen',
      label: t('palette.copyFen'),
      keywords: ['position', 'clipboard', 'export'],
      run: () => { void c.handleCopyFen(); },
    },
    ...boardImageCommands(t, c.boardImage),
    {
      id: 'restart-engine',
      label: t('palette.restartEngine'),
      hint: c.engineRequired ? undefined : analysisOnly,
      keywords: ['pikafish', 'reload', 'reboot', 'stuck'],
      disabled: !c.engineRequired,
      run: c.handleRestartEngine,
    },
    {
      id: 'clear-hash',
      label: t('palette.clearHash'),
      hint: c.isReady ? undefined : t('palette.clearHashNone'),
      keywords: ['transposition', 'table', 'cache', 'reset'],
      disabled: !c.isReady,
      run: c.handleClearEngineHash,
    },
    {
      id: 'delete-from-here',
      label: t('palette.deleteFromHere'),
      hint: t(c.canDeleteCurrentMove ? 'palette.deleteFromHereHint' : 'palette.deleteFromHereNone'),
      keywords: ['remove', 'cut', 'prune', 'variation', 'truncate', 'undo'],
      disabled: !c.canDeleteCurrentMove,
      run: () => c.handleDeleteNode(c.currentNodeId),
    },
    {
      id: 'tab-tree', label: t('palette.tabTree'), keywords: ['moves', 'variations'], shortcut: 'T',
      run: () => c.openAnalysisPanel('tree'),
    },
    {
      id: 'tab-review', label: t('palette.tabReview'), keywords: ['accuracy'], shortcut: 'R',
      run: () => c.openAnalysisPanel('review'),
    },
    {
      id: 'tab-engine', label: t('palette.tabEngine'), hint: c.engineEnabled ? undefined : t('palette.tabEngineHint', { size: ENGINE_DOWNLOAD_MB }),
      keywords: ['pikafish', 'depth', 'pv'], shortcut: 'E',
      run: () => { c.startEngineAnalysis(); c.openAnalysisPanel('engine'); },
    },
    { id: 'panel-graph', label: t('palette.graph'), keywords: ['chart', 'swing'], run: c.openGraphPanel },
    { id: 'go-first', label: t('palette.goFirst'), keywords: ['first', 'beginning'], shortcut: '↑', run: c.goToFirstMove },
    { id: 'go-last', label: t('palette.goLast'), keywords: ['end', 'last'], shortcut: '↓', run: c.goToLatestMove },
    { id: 'shortcuts', label: t('palette.shortcuts'), keywords: ['keyboard', 'keys', 'help'], shortcut: '?', run: () => c.setShowCommandPalette('shortcuts') },
    { id: 'settings', label: t('palette.settings'), keywords: ['preferences', 'engine', 'options'], run: () => c.setShowSettings(true) },
  ];
}
