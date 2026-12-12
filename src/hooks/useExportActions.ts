import { useEffect, useRef, useState } from 'react';
import '../i18n/messages/en/appStartup';
import type React from 'react';
import { exportActionsModule } from '../utils/lazyModules';
import { useLazyActions } from './useLazyActions';
import type { ExportFailureKey, ShareLinkNotice } from '../utils/appUiTypes';
import type { GameMode } from '../utils/gameModes';
import type { MoveRecord } from './useXiangqi';
import type { Translate } from '../i18n/core';
import type { XiangqiNotationStyle } from '../utils/xiangqiNotation';
import type { GameMetadata } from '../utils/gameMetadata';
import type { GameResult, MoveTreeNode, MoveTreeStructure } from './useXiangqi';
import type { RecordedResult } from '../utils/recordedResult';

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

/** What the handlers in `exportActions.ts` read: the deps plus this hook's toasts and timers. */
export interface ExportActionsContext extends ExportActionsDeps {
  setCopiedToast: React.Dispatch<React.SetStateAction<boolean>>;
  setCopiedFenToast: React.Dispatch<React.SetStateAction<boolean>>;
  setCopiedRecordToast: React.Dispatch<React.SetStateAction<boolean>>;
  setCopiedShareToast: React.Dispatch<React.SetStateAction<boolean>>;
  setDownloadedPgnToast: React.Dispatch<React.SetStateAction<boolean>>;
  setCopiedPvIndex: React.Dispatch<React.SetStateAction<number | null>>;
  setExportFailureKey: React.Dispatch<React.SetStateAction<ExportFailureKey | null>>;
  exportRequestRef: React.MutableRefObject<number>;
  copiedToastTimerRef: React.MutableRefObject<number | null>;
  copiedFenToastTimerRef: React.MutableRefObject<number | null>;
  copiedRecordToastTimerRef: React.MutableRefObject<number | null>;
  copiedShareToastTimerRef: React.MutableRefObject<number | null>;
  downloadedPgnTimerRef: React.MutableRefObject<number | null>;
  copiedPvTimerRef: React.MutableRefObject<number | null>;
  exportFailureTimerRef: React.MutableRefObject<number | null>;
}

/**
 * Copy PGN, download PGN, copy link, FEN, record and engine line: each copies or saves,
 * then shows its own short confirmation or the export failure. The latest request wins.
 */
export function useExportActions(deps: ExportActionsDeps) {
  const { canShareCurrentPosition, canExportCurrentLine } = deps;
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
    // The handlers set these timers from `exportActions.ts`.
    const timers = [copiedToastTimerRef, copiedFenToastTimerRef, copiedRecordToastTimerRef, copiedShareToastTimerRef,
      downloadedPgnTimerRef, copiedPvTimerRef, exportFailureTimerRef];
    return () => {
      for (const timer of timers) if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);
  const { handleCopyPgn, handleDownloadPgn, handleCopyShareLink, handleCopyFen, handleCopyRecord, handleCopyPvLine }
    = useLazyActions(exportActionsModule, () => ({ ...deps, setCopiedToast, setCopiedFenToast, setCopiedRecordToast,
      setCopiedShareToast, setDownloadedPgnToast, setCopiedPvIndex, setExportFailureKey, exportRequestRef,
      copiedToastTimerRef, copiedFenToastTimerRef, copiedRecordToastTimerRef, copiedShareToastTimerRef,
      downloadedPgnTimerRef, copiedPvTimerRef, exportFailureTimerRef }));
  return { copiedToast, copiedFenToast, copiedRecordToast, copiedShareToast, downloadedPgnToast, copiedPvIndex,
    exportFailureKey, showMobilePgnAction, showMobileShareAction, handleCopyPgn, handleDownloadPgn,
    handleCopyShareLink, handleCopyFen, handleCopyRecord, handleCopyPvLine };
}
