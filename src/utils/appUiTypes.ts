import type { ReviewKeyMoment } from './review';
import type { DrillVerdict } from './mistakeDrill';
export type EngineNotice = { tone: 'warning' | 'danger'; text: string } | null;
export type EngineHashFeedback = 'queued' | 'cleared' | null;
export type ExportFailureKey = 'copy-pgn' | 'download-pgn' | 'copy-share' | 'copy-fen' | 'copy-record' | `copy-pv-${number}`;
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
  /** Set for a saved mistake from the queue: one question, asked at the root. */
  source?: 'queue';
};
