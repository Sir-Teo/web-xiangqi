/** Copying and saving the game, link, FEN, record and engine lines; bound by `useExportActions`. */
import '../i18n/messages/en/appDeferred';
import type { ExportFailureKey } from '../utils/appUiTypes';
import { START_POSITION_FEN } from '../utils/xiangqi';
import { serializeSavedMoveTree } from '../utils/savedMoveTree';
import { pgnDownloadFilename } from '../utils/pgnFilename';
import { buildShareUrl } from '../utils/shareLink';
import { distinctMoveTreePath } from '../utils/moveTreePath';
import { downloadTextFile } from '../utils/fileOutput';
import { copyToClipboard } from '../utils/clipboard';
import { gameExportModule } from '../utils/lazyModules';
import { formatRecordText } from '../utils/recordText';
import type { ExportActionsContext } from './useExportActions';

function clearToastTimer(timer: { current: number | null }) {
  if (timer.current !== null) window.clearTimeout(timer.current);
  timer.current = null;
}

export function clearExportFailure(ctx: ExportActionsContext) {
  const { setExportFailureKey, exportFailureTimerRef } = ctx;
  if (exportFailureTimerRef.current !== null) {
    window.clearTimeout(exportFailureTimerRef.current);
    exportFailureTimerRef.current = null;
  }
  setExportFailureKey(null);
}

export function showExportFailure(ctx: ExportActionsContext, key: ExportFailureKey) {
  const { setExportFailureKey, exportFailureTimerRef } = ctx;
  if (exportFailureTimerRef.current !== null) {
    window.clearTimeout(exportFailureTimerRef.current);
  }
  setExportFailureKey(key);
  exportFailureTimerRef.current = window.setTimeout(() => {
    exportFailureTimerRef.current = null;
    setExportFailureKey(null);
  }, 2400);
}

/** The PGN, `null` when there is nothing to export, `false` when the exporter failed to load. */
export async function buildCurrentPgn(ctx: ExportActionsContext): Promise<string | null | false> {
  const { gameMode, currentMoveIndex, rootNodeId, gameMetadata, treeNodes, activeLineNodeIds, rootFen, gameResult,
    hasMoveTreeMoves, hasStudyBranches, rootComment, rootResult, mainLinePinned, hasGameMetadata, exportOpeningName } = ctx;
  const exporter = gameExportModule.get() ?? await gameExportModule.load().catch(() => null);
  if (!exporter) return false;
  const { exportPgn, exportPgnTree } = exporter;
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
}

export async function handleCopyPgn(ctx: ExportActionsContext) {
  const { setCopiedToast, exportRequestRef, copiedToastTimerRef } = ctx;
  const request = ++exportRequestRef.current;
  clearToastTimer(copiedToastTimerRef);
  setCopiedToast(false);
  const pgn = await buildCurrentPgn(ctx);
  if (request !== exportRequestRef.current) return;
  if (pgn === false) { showExportFailure(ctx, 'copy-pgn'); return; }
  if (!pgn) return;
  const ok = await copyToClipboard(pgn);
  if (request !== exportRequestRef.current) return;
  if (!ok) {
    showExportFailure(ctx, 'copy-pgn');
    return;
  }
  clearExportFailure(ctx);
  if (copiedToastTimerRef.current !== null) {
    window.clearTimeout(copiedToastTimerRef.current);
  }
  setCopiedToast(true);
  copiedToastTimerRef.current = window.setTimeout(() => {
    copiedToastTimerRef.current = null;
    setCopiedToast(false);
  }, 2000);
}

export async function handleDownloadPgn(ctx: ExportActionsContext) {
  const { exportOpeningName, setDownloadedPgnToast, exportRequestRef, downloadedPgnTimerRef } = ctx;
  const request = ++exportRequestRef.current;
  clearToastTimer(downloadedPgnTimerRef);
  setDownloadedPgnToast(false);
  const pgn = await buildCurrentPgn(ctx);
  if (request !== exportRequestRef.current) return;
  if (pgn === false) { showExportFailure(ctx, 'download-pgn'); return; }
  if (!pgn) return;
  const ok = downloadTextFile(
    pgnDownloadFilename(exportOpeningName),
    pgn,
    'application/x-chess-pgn;charset=utf-8'
  );
  if (!ok) {
    showExportFailure(ctx, 'download-pgn');
    return;
  }

  clearExportFailure(ctx);
  if (downloadedPgnTimerRef.current !== null) {
    window.clearTimeout(downloadedPgnTimerRef.current);
  }
  setDownloadedPgnToast(true);
  downloadedPgnTimerRef.current = window.setTimeout(() => {
    downloadedPgnTimerRef.current = null;
    setDownloadedPgnToast(false);
  }, 2000);
}

export async function handleCopyShareLink(ctx: ExportActionsContext) {
  const { t, gameMode, setShareLinkNotice, currentMoveIndex, rootNodeId, treeNodes, moveStructure, activeLineNodeIds,
    rootFen, currentLineMoves, hasMoveTreeMoves, hasStudyBranches, hasAnnotatedStudyMoves, shareNoticePositionKey,
    rootComment, rootResult, mainLinePinned, canShareCurrentPosition, setCopiedShareToast, exportRequestRef,
    copiedShareToastTimerRef } = ctx;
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
    setShareLinkNotice({ tone: 'warning', text: t('app.share.notCopied'), detail: t('app.share.tooLarge') });
    return;
  }
  if (!share || !canShareCurrentPosition) return;
  const ok = await copyToClipboard(share.url);
  if (request !== exportRequestRef.current) return;
  if (!ok) {
    showExportFailure(ctx, 'copy-share');
    return;
  }

  clearExportFailure(ctx);
  setShareLinkNotice(share.treeOmitted
    ? {
        tone: 'warning',
        text: t('app.share.variationsOmitted'),
        detail: t('app.share.variationsOmittedDetail'),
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
}

export async function handleCopyFen(ctx: ExportActionsContext) {
  const { currentFen, setCopiedFenToast, exportRequestRef, copiedFenToastTimerRef } = ctx;
  const request = ++exportRequestRef.current;
  clearToastTimer(copiedFenToastTimerRef);
  setCopiedFenToast(false);
  const ok = await copyToClipboard(currentFen);
  if (request !== exportRequestRef.current) return;
  if (!ok) {
    showExportFailure(ctx, 'copy-fen');
    return;
  }
  clearExportFailure(ctx);
  if (copiedFenToastTimerRef.current !== null) {
    window.clearTimeout(copiedFenToastTimerRef.current);
  }
  setCopiedFenToast(true);
  copiedFenToastTimerRef.current = window.setTimeout(() => {
    copiedFenToastTimerRef.current = null;
    setCopiedFenToast(false);
  }, 2000);
}

export async function handleCopyRecord(ctx: ExportActionsContext) {
  const { notationStyle, moveHistory, currentMoveIndex, rootFen, setCopiedRecordToast, copiedRecordToastTimerRef,
    exportRequestRef } = ctx;
  const request = ++exportRequestRef.current;
  clearToastTimer(copiedRecordToastTimerRef);
  setCopiedRecordToast(false);
  const recordText = formatRecordText(moveHistory.slice(0, currentMoveIndex + 1), rootFen, notationStyle);
  if (!recordText) return;
  const ok = await copyToClipboard(recordText);
  if (request !== exportRequestRef.current) return;
  if (!ok) {
    showExportFailure(ctx, 'copy-record');
    return;
  }
  clearExportFailure(ctx);
  if (copiedRecordToastTimerRef.current !== null) {
    window.clearTimeout(copiedRecordToastTimerRef.current);
  }
  setCopiedRecordToast(true);
  copiedRecordToastTimerRef.current = window.setTimeout(() => {
    copiedRecordToastTimerRef.current = null;
    setCopiedRecordToast(false);
  }, 2000);
}

export async function handleCopyPvLine(ctx: ExportActionsContext, lineIndex: number, moves: string[]) {
  const { setCopiedPvIndex, exportRequestRef, copiedPvTimerRef } = ctx;
  const request = ++exportRequestRef.current;
  clearToastTimer(copiedPvTimerRef);
  setCopiedPvIndex(null);
  const rawLine = moves.filter(Boolean).join(' ').trim();
  if (!rawLine) return;
  const ok = await copyToClipboard(rawLine);
  if (request !== exportRequestRef.current) return;
  if (!ok) {
    showExportFailure(ctx, `copy-pv-${lineIndex}`);
    return;
  }

  clearExportFailure(ctx);
  if (copiedPvTimerRef.current !== null) {
    window.clearTimeout(copiedPvTimerRef.current);
  }
  setCopiedPvIndex(lineIndex);
  copiedPvTimerRef.current = window.setTimeout(() => {
    copiedPvTimerRef.current = null;
    setCopiedPvIndex(null);
  }, 1800);
}
