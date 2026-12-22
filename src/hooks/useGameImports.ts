import { useCallback, useLayoutEffect, useRef } from 'react';
import type React from 'react';
import { logDiagnosticWarning } from '../utils/diagnostics';
import type { ShareLinkNotice, WorkspaceMode } from '../utils/appUiTypes';
import type { GameMode } from '../utils/gameModes';
import { START_POSITION_FEN } from '../utils/xiangqi';
import type { SavedGame } from '../utils/savedGameFormat';
import { mayHoldSharedGame, readShareParams } from '../utils/shareUrl';
import { gameImportActionsModule, sharedLinkPlanModule } from '../utils/lazyModules';
import { useLazyActions } from './useLazyActions';
import '../i18n/messages/en/appStartup';
import '../i18n/messages/en/utilsTextStartup';
import type * as SharedLinkPlan from '../utils/sharedLinkPlan';
import type { StoreUpdate } from '../utils/selectorStore';
import type { NewGameFormStore } from '../utils/newGameForm';
import type { Locale, Translate } from '../i18n/core';
import type { BoardOrientation } from '../components/Board/Board';
import type { GameMetadata } from '../utils/gameMetadata';
import type { SerializableMoveTreeNode } from './useXiangqi';

export interface GameImportsDeps {
  newGameForm: NewGameFormStore;
  setFenInput: (update: StoreUpdate<string>) => void;
  setDirectImportBusy: (update: StoreUpdate<boolean>) => void;
  setMoveLineFileDragActive: (update: StoreUpdate<boolean>) => void;
  setMoveLineInput: (update: StoreUpdate<string>) => void;
  setMoveLineFileName: (update: StoreUpdate<string>) => void;
  setMoveLineError: (update: StoreUpdate<string | null>) => void;
  setMoveLineFileUndo: (update: StoreUpdate<{ text: string; name: string; } | null>) => void;
  t: Translate;
  setOrientation: React.Dispatch<React.SetStateAction<BoardOrientation>>;
  locale: Locale;
  translateRef: React.MutableRefObject<Translate>;
  gameMode: GameMode;
  setGameMode: React.Dispatch<React.SetStateAction<GameMode>>;
  setWorkspaceMode: React.Dispatch<React.SetStateAction<WorkspaceMode>>;
  setAnalysisTab: React.Dispatch<React.SetStateAction<"tree" | "review" | "engine">>;
  setMobileView: React.Dispatch<React.SetStateAction<"board" | "analysis">>;
  setMobileAnalysisTab: React.Dispatch<React.SetStateAction<"review" | "engine" | "moves" | "graph" | "library" | "train">>;
  setLoadedSavedStudy: React.Dispatch<React.SetStateAction<SavedGame | null>>;
  setGraphLoadSweepToken: React.Dispatch<React.SetStateAction<number>>;
  setShareLinkNotice: React.Dispatch<React.SetStateAction<ShareLinkNotice>>;
  setAiMoveError: React.Dispatch<React.SetStateAction<string | null>>;
  rootNodeId: string;
  setGameMetadata: React.Dispatch<React.SetStateAction<GameMetadata | undefined>>;
  loadMoves: (moves: string[], startFen?: string, initialPly?: number, rootComment?: string, mainLinePinned?: boolean) => string[];
  loadMoveTree: (moveTree: SerializableMoveTreeNode[], mainLineMoves: string[], startFen?: string, initialPly?: number, rootComment?: string, mainLinePinned?: boolean, navigationMoves?: string[], paths?: { saved?: number[]; navigation?: number[]; }) => string[];
  loadFen: (fen: string, rootComment?: string) => boolean;
  restoreRecordedResult: (nodeId: string, value: unknown, replaceExisting?: boolean) => void;
  setNodeComments: (updates: Array<{ nodeId: string; comment: string; }>) => void;
  resetReview: () => void;
  stopAnalysis: () => void;
  handleCancelReview: () => void;
  checkpointBeforeReplaceRef: React.MutableRefObject<() => boolean>;
  showImportNotice: (text: string | null, label?: string) => void;
  directImportGenerationRef: React.MutableRefObject<number>;
  directImportControllerRef: React.MutableRefObject<AbortController | null>;
  directImportFocusRef: React.MutableRefObject<HTMLElement | null>;
  cancelDirectImport: () => void;
  clearFenError: () => void;
  closeNewGameMenu: () => void;
  handleLoadFen: (fen: string, nextGameMode?: GameMode, note?: string, options?: { skipCheckpoint?: boolean; }) => boolean;
  handleLoadFenRef: React.MutableRefObject<((fen: string, nextGameMode?: GameMode, note?: string, options?: { skipCheckpoint?: boolean; }) => boolean) | null>;
}

/**
 * Bringing games in: the New Game dialog's move-line, PGN, XQF and file imports (read in a
 * worker, cancellable, undoable) and a shared link opened at startup.
 */
export function useGameImports(deps: GameImportsDeps) {
  const { newGameForm, setMoveLineFileDragActive, setMoveLineInput, setMoveLineFileName, setMoveLineError,
    setMoveLineFileUndo, t, translateRef, setGameMode, setWorkspaceMode, setAnalysisTab, setMobileView,
    setMobileAnalysisTab, setLoadedSavedStudy, setGraphLoadSweepToken, setShareLinkNotice, setAiMoveError,
    rootNodeId, loadMoves, loadMoveTree, loadFen, restoreRecordedResult, resetReview, stopAnalysis,
    handleCancelReview, directImportGenerationRef, directImportFocusRef, cancelDirectImport } = deps;
  const moveLineFileInputRef = useRef<HTMLInputElement | null>(null);
  const shareLinkLoadedRef = useRef(false);
  const handlePickMoveLineFile = useCallback(() => {
    moveLineFileInputRef.current?.click();
  }, []);
  const actions = useLazyActions(gameImportActionsModule, () => deps);
  const { readMoveLineFile, handleImportMoveLine } = actions;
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
  }, [cancelDirectImport, newGameForm, setMoveLineError, setMoveLineFileName, setMoveLineFileUndo, setMoveLineInput, directImportFocusRef, directImportGenerationRef]);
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
      setMoveLineError(t('app.import.dropOne'));
      return;
    }
    void readMoveLineFile(file);
  }, [cancelDirectImport, readMoveLineFile, setMoveLineError, setMoveLineFileDragActive, t]);
  // A layout effect, so the shared position is the first one painted: a passive effect runs after
  // the paint, and the board flashed the starting position first.
  useLayoutEffect(() => {
    if (shareLinkLoadedRef.current || typeof window === 'undefined') return;
    shareLinkLoadedRef.current = true;
    // Most visits carry no shared game: the reader below loads only for one that does.
    if (!mayHoldSharedGame(window.location)) return;
    const params = readShareParams(window.location);
    // `main.tsx` loaded the reader before the first render, so the link opens on mount; the
    // fallback only runs if that load failed and a retry is worth it.
    const openLink = ({ planSharedLink, sharedLinkNotice }: typeof SharedLinkPlan) => {
      const plan = planSharedLink(params);
      if (plan.kind === 'none') return;
      if (plan.warning) logDiagnosticWarning(String(plan.warning[0]), ...plan.warning.slice(1));
      // Tell the recipient why the link failed; they cannot see the sender's console.
      setShareLinkNotice(plan.failure ? sharedLinkNotice(plan.failure, translateRef.current) : null);
      if (plan.kind === 'refuse') return;
      stopAnalysis();
      handleCancelReview();
      resetReview();
      setAiMoveError(null);
      setGameMode(plan.mode);
      setLoadedSavedStudy(null);
      if (plan.tree) {
        loadMoveTree(plan.tree.nodes, plan.moves, plan.fen, undefined, plan.rootComment, plan.tree.mainLinePinned, undefined,
          { saved: plan.tree.path });
      } else if (plan.moves.length > 0) {
        loadMoves(plan.moves, plan.fen, undefined, plan.rootComment);
      } else {
        loadFen(plan.fen || START_POSITION_FEN, plan.rootComment);
      }
      restoreRecordedResult(rootNodeId, plan.rootResult);
      setWorkspaceMode('analysis');
      setAnalysisTab('tree');
      setMobileAnalysisTab('moves');
      setMobileView('board');
      setGraphLoadSweepToken((token) => token + 1);
    };
    const reader = sharedLinkPlanModule.get();
    if (reader) { openLink(reader); return; }
    void sharedLinkPlanModule.load().then(openLink, () => {
      const translate = translateRef.current;
      setShareLinkNotice({ tone: 'warning', text: translate('ut.share.linkHeadline'), detail: translate('ut.share.readerUnavailable') });
    });
  }, [restoreRecordedResult, rootNodeId, handleCancelReview, loadFen, loadMoves, loadMoveTree, resetReview, stopAnalysis, translateRef, setAnalysisTab, setMobileAnalysisTab, setMobileView, setAiMoveError, setGameMode, setGraphLoadSweepToken, setLoadedSavedStudy, setShareLinkNotice, setWorkspaceMode]);
  return { moveLineFileInputRef, handlePickMoveLineFile, readMoveLineFile, handleUndoMoveLineFile,
    handleMoveLineFileChange, handleMoveLineFileDrop, handleImportMoveLine };
}
