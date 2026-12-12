import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import '../i18n/messages/en/utilsTextStartup';

export type AiStrength = 1 | 2 | 3 | 4 | 5 | 6;

export type AiCandidateLine = {
  score: number;
  moves: string[];
  multipv?: number;
  searchTag: string | null;
};

export type AiMoveChoice = {
  move: string;
  score: number;
  source: 'bestmove' | 'pv';
  multipv?: number;
};

/**
 * The top of the AI opponent's depth ladder. A game setting only, kept short of the
 * engine's reach; live analysis depth is set by `resolveLiveAnalysisPolicy`.
 */
export const WORKER_SAFE_MAX_DEPTH = 12;

/**
 * The one rung not held under `WORKER_SAFE_MAX_DEPTH`: full strength, budgeted like live
 * analysis (time binds, depth is a ceiling) so it takes a few seconds a move anywhere.
 */
export const FULL_STRENGTH_DEPTH = 30;
export const FULL_STRENGTH_MOVE_TIME_MS = 4000;
export const AI_MOVE_TIME_LIMIT: Record<AiStrength, number> = {
  1: 250, 2: 500, 3: 900, 4: 1500, 5: 2500, 6: FULL_STRENGTH_MOVE_TIME_MS,
};

/** A level's name ("Beginner" … "Full strength") in the reader's language. */
export function aiStrengthLabel(strength: AiStrength, t: Translate = englishTranslate): string {
  return t(`ai.level.${strength}`);
}

/** English level names; prefer `aiStrengthLabel(strength, t)` for text on screen. */
export const AI_STRENGTH_LABELS: Record<AiStrength, string> = {
  1: aiStrengthLabel(1),
  2: aiStrengthLabel(2),
  3: aiStrengthLabel(3),
  4: aiStrengthLabel(4),
  5: aiStrengthLabel(5),
  6: aiStrengthLabel(6),
};

export const AI_DEPTH_LIMIT: Record<AiStrength, number> = {
  1: 2,
  2: 4,
  3: 6,
  4: 9,
  5: WORKER_SAFE_MAX_DEPTH,
  6: FULL_STRENGTH_DEPTH,
};

export const AI_MULTI_PV_LIMIT: Record<AiStrength, number> = {
  1: 5,
  2: 5,
  3: 3,
  4: 1,
  5: 1,
  6: 1,
};

export function isAiStrength(value: unknown): value is AiStrength {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5 || value === 6;
}

export interface AiSearchConfig {
  depth: number;
  multiPv: number;
  /** Every opponent level has a time ceiling as well as a depth ceiling. */
  moveTimeMs?: number;
}

export function getAiSearchConfig(strength: AiStrength, safeDepth: number): AiSearchConfig {
  if (strength === 6) {
    return { depth: FULL_STRENGTH_DEPTH, multiPv: 1, moveTimeMs: FULL_STRENGTH_MOVE_TIME_MS };
  }
  return {
    depth: Math.max(1, Math.min(Number.isFinite(safeDepth) ? Math.trunc(safeDepth) : WORKER_SAFE_MAX_DEPTH, AI_DEPTH_LIMIT[strength])),
    multiPv: AI_MULTI_PV_LIMIT[strength],
    moveTimeMs: AI_MOVE_TIME_LIMIT[strength],
  };
}

/** The UCI `go` for a strength: a depth, and a time where the rung sets one. */
export function buildAiGoCommand(config: AiSearchConfig): string {
  const time = typeof config.moveTimeMs === 'number' && config.moveTimeMs > 0
    ? ` movetime ${Math.trunc(config.moveTimeMs)}`
    : '';
  return `go depth ${config.depth}${time}`;
}
