import { useCallback, useEffect, useRef, useState } from 'react';
import '../i18n/messages/en/appStartup';
import type React from 'react';
import type { ExportFailureKey, ShareLinkNotice } from '../utils/appUiTypes';
import type { GameMode } from '../utils/gameModes';
import type { MoveRecord } from './useXiangqi';
import { START_POSITION_FEN } from '../utils/xiangqi';
import { serializeSavedMoveTree } from '../utils/savedMoveTree';
import { pgnDownloadFilename } from '../utils/pgnFilename';
import { buildShareUrl } from '../utils/shareUrl';
import { distinctMoveTreePath } from '../utils/moveTreePath';
import { copyToClipboard, downloadTextFile } from '../utils/fileOutput';
import { gameExportModule } from '../utils/lazyModules';
import { formatRecordText } from '../utils/recordText';
import type { Translate } from '../i18n/core';
import type { XiangqiNotationStyle } from '../utils/xiangqiNotation';
import type { GameMetadata } from '../utils/gameMetadata';
import type { GameResult, MoveTreeNode, MoveTreeStructure } from './useXiangqi';
import type { RecordedResult } from '../utils/recordedResult';

function clearToastTimer(timer: { current: number | null }) {
  if (timer.current !== null) window.clearTimeout(timer.current);
  timer.current = null;
}

export interface ExportActionsDeps {
  t: Translate;
  notationStyle: XiangqiNotationStyle;
  gameMode: GameMode;
  setShareLinkNotice: React.Dispatch<React.SetStateAction<ShareLinkNotice>>;
  moveHistory: MoveRecord[];
  currentMoveIndex: number;
  rootNodeId: string;
  gameMetadata: GameMetadata | undefined;
  treeNodes: Record<string, MoveTreeNode>;
  moveStructure: MoveTreeStructure;
  activeLineNodeIds: string[];
  currentFen: string;
  rootFen: string;
  gameResult: GameResult;
  currentLineMoves: string[];
  hasMoveTreeMoves: boolean;
  hasStudyBranches: boolean;
  hasAnnotatedStudyMoves: boolean;
  shareNoticePositionKey: string;
  rootComment: string | undefined;
  rootResult: RecordedResult | undefined;
  mainLinePinned: true | undefined;
  hasGameMetadata: boolean;
  canShareCurrentPosition: boolean;
  canExportCurrentLine: boolean;
  exportOpeningName: string | undefined;
}

/**
 * Copy PGN, download PGN, copy link, FEN, record and engine line: each copies or saves,
 * then shows its own short confirmation or the export failure. The latest request wins.
 */
export function useExportActions(deps: ExportActionsDeps) {
  const { t, notationStyle, gameMode, setShareLinkNotice, moveHistory, currentMoveIndex, rootNodeId, gameMetadata,
    treeNodes, moveStructure, activeLineNodeIds, currentFen, rootFen, gameResult, currentLineMoves, hasMoveTreeMoves,
    hasStudyBranches, hasAnnotatedStudyMoves, shareNoticePositionKey, rootComment, rootResult, mainLinePinned,
    hasGameMetadata, canShareCurrentPosition, canExportCurrentLine, exportOpeningName } = deps;
  const [copiedToast, setCopiedToast] = useState(false);
  const [copiedFenToast, setCopiedFenToast] = useState(false);
  const [copiedRecordToast, setCopiedRecordToast] = useState(false);
  const copiedRecordToastTimerRef = useRef<number | null>(null);
  const [copiedShareToast, setCopiedShareToast] = useState(false);
  const [downloadedPgnToast, setDownloadedPgnToast] = useState(false);
  const [copiedPvIndex, setCopiedPvIndex] = useState<number | null>(null);
  const [exportFailureKey, setExportFailureKey] = useState<ExportFailureKey | null>(null);
  // Clipboard requests can resolve out of order; only the latest export reports.
  const exportRequestRef = useRef(0);
  const copiedToastTimerRef = useRef<number | null>(null);
  const copiedFenToastTimerRef = useRef<number | null>(null);
  const copiedShareToastTimerRef = useRef<number | null>(null);
  const downloadedPgnTimerRef = useRef<number | null>(null);
  const copiedPvTimerRef = useRef<number | null>(null);
  const exportFailureTimerRef = useRef<number | null>(null);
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
      if (copiedPvTimerRef.current !== null) {
        window.clearTimeout(copiedPvTimerRef.current);
      }
      if (exportFailureTimerRef.current !== null) {
        window.clearTimeout(exportFailureTimerRef.current);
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
  /** The PGN, `null` when there is nothing to export, `false` when the exporter failed to load. */
  const buildCurrentPgn = useCallback(async (): Promise<string | null | false> => {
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
  }, [activeLineNodeIds, currentMoveIndex, treeNodes, rootNodeId, gameMetadata, hasGameMetadata, gameMode, exportOpeningName, gameResult, rootFen, rootComment, rootResult, mainLinePinned, hasMoveTreeMoves, hasStudyBranches]);
  const handleCopyPgn = useCallback(async () => {
    const request = ++exportRequestRef.current;
    clearToastTimer(copiedToastTimerRef);
    setCopiedToast(false);
    const pgn = await buildCurrentPgn();
    if (request !== exportRequestRef.current) return;
    if (pgn === false) { showExportFailure('copy-pgn'); return; }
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
  const handleDownloadPgn = useCallback(async () => {
    const request = ++exportRequestRef.current;
    clearToastTimer(downloadedPgnTimerRef);
    setDownloadedPgnToast(false);
    const pgn = await buildCurrentPgn();
    if (request !== exportRequestRef.current) return;
    if (pgn === false) { showExportFailure('download-pgn'); return; }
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
      setShareLinkNotice({ tone: 'warning', text: t('app.share.notCopied'), detail: t('app.share.tooLarge') });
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
  }, [canShareCurrentPosition, clearExportFailure, currentLineMoves, gameMode, hasAnnotatedStudyMoves, hasMoveTreeMoves, hasStudyBranches, rootFen, rootComment, rootResult, mainLinePinned, rootNodeId, shareNoticePositionKey, showExportFailure, treeNodes, moveStructure, activeLineNodeIds, currentMoveIndex, t, setShareLinkNotice]);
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
  return { copiedToast, copiedFenToast, copiedRecordToast, copiedShareToast, downloadedPgnToast, copiedPvIndex,
    exportFailureKey, showMobilePgnAction, showMobileShareAction, handleCopyPgn, handleDownloadPgn,
    handleCopyShareLink, handleCopyFen, handleCopyRecord, handleCopyPvLine };
}
