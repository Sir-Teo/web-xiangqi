import type { ReviewKeyMoment } from './review';
import type { DrillVerdict } from './mistakeDrill';
/** Why the engine is not ready: a failed download, a crash, a recovery in progress, the safer core, or a restart. */
export type EngineNoticeKind = 'crashed' | 'download' | 'recovering' | 'safe' | 'restarting';
/** What App stores; the text is looked up in the current language when it is shown. */
export type EngineNoticeState = { tone: 'warning' | 'danger'; kind: EngineNoticeKind } | null;
export type EngineNotice = { tone: 'warning' | 'danger'; kind: EngineNoticeKind; text: string } | null;
export type EngineHashFeedback = 'queued' | 'cleared' | null;
export type ExportFailureKey = 'copy-pgn' | 'download-pgn' | 'copy-share' | 'copy-fen' | 'copy-record' | `copy-pv-${number}`;
/** A review waiting for the engine; `again` replaces the finished one. */
export type ReviewHandoff = boolean | 'again';
export type WorkspaceMode = 'play' | 'analysis';
export type ShareLinkNotice = { tone: 'warning'; text: string; detail: string; positionKey?: string } | null;

/** A run through the review's key moments as questions (grading: `utils/mistakeDrill`). */
export type MistakeDrillState = {
  moments: ReviewKeyMoment[];
  index: number;
  /** The move the reader played from the position before the mistake. */
  attempt: { nodeId: string; uci: string } | null;
  verdict: DrillVerdict | null;
  found: number;
  finished: boolean;
  /** Goes on with today's practice (`utils/today`) once the sitting is over. */
  onContinue?: () => void;
  /** Set for a saved mistake from the queue: one question, asked at the root. */
  source?: 'queue';
};
