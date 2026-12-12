/**
 * Search tags, echoed back on every engine reply so replies to stale requests are dropped.
 * Prefixes are distinct so no tag parses as another kind (a threat search is a different
 * position and must never reach the eval bar).
 */
import { isAiStrength, type AiStrength } from './aiOpponent';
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

export function parseReviewTag(tag: string | null) {
  if (!tag || !tag.startsWith(`${REVIEW_TAG_PREFIX}|`)) return null;
  const [, phase, ...rest] = tag.split('|');
  if ((phase !== 'base' && phase !== 'alternative') || rest.length === 0) return null;
  const nodeId = rest.join('|');
  return nodeId ? { phase: phase as ReviewPhase, nodeId } : null;
}

/**
 * Threat searches get their own prefix but keep the analysis request key, so the same
 * navigation drops both.
 */
export function makeThreatTag(requestKey: string) {
  return `${THREAT_TAG_PREFIX}|${requestKey}`;
}

export function parseThreatTag(tag: string | null) {
  if (!tag || !tag.startsWith(`${THREAT_TAG_PREFIX}|`)) return null;
  const requestKey = tag.slice(THREAT_TAG_PREFIX.length + 1);
  return requestKey ? { requestKey } : null;
}

/**
 * A hint search during a game against the engine. Carries the position command so a reply
 * for a changed position is dropped.
 */
export function makeHintTag(positionCommand: string) {
  return `${HINT_TAG_PREFIX}|${positionCommand}`;
}

export function parseHintTag(tag: string | null) {
  if (!tag || !tag.startsWith(`${HINT_TAG_PREFIX}|`)) return null;
  const positionCommand = tag.slice(HINT_TAG_PREFIX.length + 1);
  return positionCommand ? { positionCommand } : null;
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

export function parseAiTag(tag: string | null) {
  if (!tag || !tag.startsWith(`${AI_TAG_PREFIX}|`)) return null;
  const [, depthText, strengthText, ...rest] = tag.split('|');
  const depth = Number(depthText);
  const strength = Number(strengthText);
  const positionCommand = rest.join('|');
  if (!Number.isFinite(depth) || !isAiStrength(strength) || !positionCommand) return null;
  return { depth, strength, positionCommand };
}
