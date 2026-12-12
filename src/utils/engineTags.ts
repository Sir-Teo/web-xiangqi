/**
 * Search tags, echoed back on every engine reply so replies to stale requests are dropped.
 * Prefixes are distinct so no tag parses as another kind (a threat search is a different
 * position and must never reach the eval bar).
 */
import { type AiStrength } from './aiOpponent';
import { START_FEN } from './xiangqi';

export const ANALYSIS_TAG_PREFIX = 'analysis';
export const AI_TAG_PREFIX = 'ai';
export const REVIEW_TAG_PREFIX = 'review';
export const THREAT_TAG_PREFIX = 'threat';
export const HINT_TAG_PREFIX = 'hint';

export type AnalysisPhase = 'primary' | 'deepen' | 'deep';
export type ReviewPhase = 'base' | 'alternative';

/**
 * The payload is the last field and is rejoined, since request keys and position commands
 * may contain `|`.
 */
export function makeAnalysisTag(phase: AnalysisPhase, requestKey: string) {
  return `${ANALYSIS_TAG_PREFIX}|${phase}|${requestKey}`;
}

export function parseAnalysisTag(tag: string | null) {
  if (!tag || !tag.startsWith(`${ANALYSIS_TAG_PREFIX}|`)) return null;
  const [, phase, ...rest] = tag.split('|');
  if ((phase !== 'primary' && phase !== 'deepen' && phase !== 'deep') || rest.length === 0) return null;
  return { phase: phase as AnalysisPhase, requestKey: rest.join('|') };
}

export function makeReviewTag(phase: ReviewPhase, nodeId: string) {
  return `${REVIEW_TAG_PREFIX}|${phase}|${nodeId}`;
}

export function parseThreatTag(tag: string | null) {
  if (!tag || !tag.startsWith(`${THREAT_TAG_PREFIX}|`)) return null;
  const requestKey = tag.slice(THREAT_TAG_PREFIX.length + 1);
  return requestKey ? { requestKey } : null;
}

export function makeAiTag(positionCommand: string, depth: number, strength: AiStrength) {
  return `${AI_TAG_PREFIX}|${depth}|${strength}|${positionCommand}`;
}

/**
 * The `position` command: `startpos` only for the exact default start (Red to move, default
 * counters), otherwise `position fen`.
 */
export function makeEnginePositionCommand(rootFen: string, moves: string[]) {
  const rootParts = rootFen.trim().split(/\s+/);
  // `startpos` resets every FEN field, so it is only safe for an exact match.
  const isDefaultStart = rootParts.join(' ') === `${START_FEN} w - - 0 1`;
  const baseCommand = isDefaultStart ? 'position startpos' : `position fen ${rootFen}`;
  return moves.length > 0 ? `${baseCommand} moves ${moves.join(' ')}` : baseCommand;
}
