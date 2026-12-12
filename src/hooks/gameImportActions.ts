/** Reading and loading an imported game; `useGameImports` binds these with `useLazyActions`. */
import { workspaceForNewGame, orientationForHuman } from '../utils/newGameSetup';
import type { GameMode } from '../utils/gameModes';
import { recordedResultFromSavedResult } from '../utils/recordedResult';
import { normalizeGameMetadata } from '../utils/gameMetadata';
import { START_POSITION_FEN } from '../utils/xiangqi';
import { importErrorText, importProblemText } from '../utils/importProblem';
import { normalizeMoveComment } from '../utils/moveComment';
import type { XqfRecord } from '../utils/xqf';
import { isMoveImportTextTooLarge, MAX_MOVE_IMPORT_TEXT_LENGTH } from '../utils/moveImport';
import { directImportModule } from '../utils/lazyModules';
import type { DirectImportRequest, DirectImportResponse } from '../utils/directImport';
import type { GameImportsDeps } from './useGameImports';
import '../i18n/messages/en/appDeferred';

/**
 * The import worker's client stays out of startup; once the idle preload has it, the worker
 * starts in the same task as the click.
 */
function readDirectImport(request: DirectImportRequest, signal: AbortSignal): Promise<DirectImportResponse> {
  const loaded = directImportModule.get();
  if (loaded) return loaded.readDirectImport(request, signal);
  return directImportModule.load().then(({ readDirectImport: read }) => read(request, signal));
}

/** An already-read XQF file, loaded straight onto the board with variations and notes. */
export function handleImportXqf(ctx: GameImportsDeps, record: XqfRecord, nextGameMode: GameMode = ctx.newGameForm.getSnapshot().pendingGameMode) {
  const { setFenInput, setMoveLineInput, setMoveLineFileName, setMoveLineError, t, setOrientation, gameMode,
    setGameMode, setWorkspaceMode, setLoadedSavedStudy, setGraphLoadSweepToken, setAiMoveError, rootNodeId,
    setGameMetadata, loadMoveTree, restoreRecordedResult, resetReview, stopAnalysis, handleCancelReview,
    checkpointBeforeReplaceRef, showImportNotice, clearFenError, closeNewGameMenu, handleLoadFenRef } = ctx;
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
}

export async function readMoveLineFile(ctx: GameImportsDeps, file: File) {
  const { newGameForm, setDirectImportBusy, setMoveLineInput, setMoveLineFileName, setMoveLineError,
    setMoveLineFileUndo, t, locale, directImportGenerationRef, directImportControllerRef, cancelDirectImport } = ctx;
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
      handleImportXqf(ctx, response.record);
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
}

export async function handleImportMoveLine(ctx: GameImportsDeps, text: string, nextGameMode: GameMode = ctx.newGameForm.getSnapshot().pendingGameMode) {
  const { newGameForm, setFenInput, setDirectImportBusy, setMoveLineInput, setMoveLineFileName, setMoveLineError, t,
    setOrientation, locale, gameMode, setGameMode, setWorkspaceMode, setLoadedSavedStudy, setGraphLoadSweepToken,
    setAiMoveError, rootNodeId, setGameMetadata, loadMoves, loadMoveTree, restoreRecordedResult, setNodeComments,
    resetReview, stopAnalysis, handleCancelReview, checkpointBeforeReplaceRef, showImportNotice,
    directImportGenerationRef, directImportControllerRef, cancelDirectImport, clearFenError, closeNewGameMenu,
    handleLoadFen } = ctx;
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
}
