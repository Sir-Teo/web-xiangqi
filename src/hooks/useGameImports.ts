import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import { workspaceForNewGame, orientationForHuman } from '../utils/newGameSetup';
import { logDiagnosticWarning } from '../utils/diagnostics';
import type { ShareLinkNotice, WorkspaceMode } from '../utils/appUiTypes';
import type { GameMode } from '../utils/gameModes';
import { recordedResultFromSavedResult } from '../utils/recordedResult';
import { normalizeGameMetadata } from '../utils/gameMetadata';
import { START_POSITION_FEN } from '../utils/xiangqi';
import { importErrorText, importProblemText } from '../utils/importProblem';
import type { SavedGame } from '../utils/savedGameFormat';
import { mayHoldSharedGame, readShareParams } from '../utils/shareUrl';
import { sharedLinkPlanModule } from '../utils/lazyModules';
import type * as SharedLinkPlan from '../utils/sharedLinkPlan';
import { normalizeMoveComment } from '../utils/moveComment';
import type { XqfRecord } from '../utils/xqf';
import { isMoveImportTextTooLarge, MAX_MOVE_IMPORT_TEXT_LENGTH } from '../utils/moveImport';
import { directImportModule } from '../utils/lazyModules';
import type { DirectImportRequest, DirectImportResponse } from '../utils/directImport';
import type { StoreUpdate } from '../utils/selectorStore';
import type { NewGameFormStore } from '../utils/newGameForm';
import type { Locale, Translate } from '../i18n/core';
import type { BoardOrientation } from '../components/Board/Board';
import type { GameMetadata } from '../utils/gameMetadata';
import type { SerializableMoveTreeNode } from './useXiangqi';

/**
 * The import worker's client stays out of startup; once the idle preload has it, the worker
 * starts in the same task as the click.
 */
function readDirectImport(request: DirectImportRequest, signal: AbortSignal): Promise<DirectImportResponse> {
  const loaded = directImportModule.get();
  if (loaded) return loaded.readDirectImport(request, signal);
  return directImportModule.load().then(({ readDirectImport: read }) => read(request, signal));
}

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
  const { newGameForm, setFenInput, setDirectImportBusy, setMoveLineFileDragActive, setMoveLineInput,
    setMoveLineFileName, setMoveLineError, setMoveLineFileUndo, t, setOrientation, locale, translateRef, gameMode,
    setGameMode, setWorkspaceMode, setAnalysisTab, setMobileView, setMobileAnalysisTab, setLoadedSavedStudy,
    setGraphLoadSweepToken, setShareLinkNotice, setAiMoveError, rootNodeId, setGameMetadata, loadMoves, loadMoveTree,
    loadFen, restoreRecordedResult, setNodeComments, resetReview, stopAnalysis, handleCancelReview,
    checkpointBeforeReplaceRef, showImportNotice, directImportGenerationRef, directImportControllerRef,
    directImportFocusRef, cancelDirectImport, clearFenError, closeNewGameMenu, handleLoadFen, handleLoadFenRef } = deps;
  const moveLineFileInputRef = useRef<HTMLInputElement | null>(null);
  const shareLinkLoadedRef = useRef(false);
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
        showImportNotice(t('app.import.xqfIncomplete'), t('app.import.xqfIncompleteDetail'));
      } else if (record.refused > 0) {
        showImportNotice(
          t(record.refused === 1 ? 'app.import.skippedOne' : 'app.import.skippedMany', { count: record.refused }),
          t(record.refused === 1 ? 'app.import.skippedDetailOne' : 'app.import.skippedDetailMany', { count: record.refused })
        );
      }
    };
    if (record.moves.length === 0 && !record.startFen && !normalizeMoveComment(record.rootComment) && !recordedResult) {
      setMoveLineError(t('app.import.xqfEmpty'));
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
  }, [newGameForm, showImportNotice, stopAnalysis, handleCancelReview, resetReview, gameMode, loadMoveTree, restoreRecordedResult, rootNodeId, setGameMetadata, setFenInput, clearFenError, setMoveLineInput, setMoveLineFileName, setMoveLineError, closeNewGameMenu, t, setOrientation, checkpointBeforeReplaceRef, handleLoadFenRef, setAiMoveError, setGameMode, setGraphLoadSweepToken, setLoadedSavedStudy, setWorkspaceMode]);
  const readMoveLineFile = useCallback(async (file: File) => {
    cancelDirectImport();
    const generation = directImportGenerationRef.current;
    const { moveLineInput, moveLineFileName } = newGameForm.getSnapshot();
    const previous = { text: moveLineInput, name: moveLineFileName };

    if (file.size > MAX_MOVE_IMPORT_TEXT_LENGTH) {
      setMoveLineError(t('app.import.fileTooLarge'));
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
      if (!text.trim()) throw new Error(t('app.import.fileEmpty'));
      if (isMoveImportTextTooLarge(text)) {
        setMoveLineError(t('app.import.fileTooLarge'));
        return;
      }
      setMoveLineInput(text);
      setMoveLineFileName(file.name);
      if (text !== previous.text || file.name !== previous.name) setMoveLineFileUndo(previous);
      setMoveLineError(null);
    } catch (error) {
      if (generation !== directImportGenerationRef.current) return;
      setDirectImportBusy(false);
      setMoveLineError(importErrorText(error, t('app.import.couldNotReadFile'), t, locale));
    }
  }, [cancelDirectImport, newGameForm, setMoveLineError, setDirectImportBusy, setMoveLineInput, setMoveLineFileName, setMoveLineFileUndo, handleImportXqf, t, locale, directImportControllerRef, directImportGenerationRef]);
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
      setMoveLineError(importErrorText(error, t('app.import.couldNotReadGame'), t, locale));
      return;
    }
    if (generation !== directImportGenerationRef.current || response.kind !== 'plan') return;
    setDirectImportBusy(false);
    const { plan, metadata } = response;
    if (plan.kind === 'error') {
      setMoveLineError(importProblemText(plan.problem, t, locale));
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
        t('app.import.stoppedAt', { token: notationRejected[0] }),
        t(moves.length === 1 ? 'app.import.stoppedAtDetailOne' : 'app.import.stoppedAtDetailMany', { count: moves.length, token: notationRejected[0] })
      );
    } else if (plan.hadMoreGames) {
      showImportNotice(
        t('app.import.firstGame'),
        t('app.import.firstGameDetail')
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
  }, [newGameForm, cancelDirectImport, showImportNotice, setMoveLineError, setDirectImportBusy, stopAnalysis, handleCancelReview, resetReview, gameMode, loadMoveTree, loadMoves, restoreRecordedResult, rootNodeId, setGameMetadata, setFenInput, clearFenError, setMoveLineInput, setMoveLineFileName, closeNewGameMenu, handleLoadFen, setNodeComments, t, locale, setOrientation, checkpointBeforeReplaceRef, directImportControllerRef, directImportGenerationRef, setAiMoveError, setGameMode, setGraphLoadSweepToken, setLoadedSavedStudy, setWorkspaceMode]);
  // The reader's language for a link's notice, which may arrive after the catalogue loads.
  useEffect(() => {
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
