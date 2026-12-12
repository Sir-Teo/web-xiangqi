import { isAiStrength } from './aiOpponent';
import { AI_TAG_PREFIX, REVIEW_TAG_PREFIX, HINT_TAG_PREFIX, THREAT_TAG_PREFIX, type ReviewPhase } from './engineTags';

/**
 * Reading the tags of review, hint and computer-move searches, and making hint and threat tags.
 * Only the engine's answers and tools need them, so they load after first paint.
 */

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

export function parseAiTag(tag: string | null) {
  if (!tag || !tag.startsWith(`${AI_TAG_PREFIX}|`)) return null;
  const [, depthText, strengthText, ...rest] = tag.split('|');
  const depth = Number(depthText);
  const strength = Number(strengthText);
  const positionCommand = rest.join('|');
  if (!Number.isFinite(depth) || !isAiStrength(strength) || !positionCommand) return null;
  return { depth, strength, positionCommand };
}
