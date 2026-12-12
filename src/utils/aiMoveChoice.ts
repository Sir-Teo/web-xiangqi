import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import '../i18n/messages/en/utilsTextStartup';
import { AI_MULTI_PV_LIMIT, getAiSearchConfig, WORKER_SAFE_MAX_DEPTH, aiStrengthLabel, type AiCandidateLine, type AiStrength, type AiMoveChoice } from './aiOpponent';

/**
 * Picking the computer's move from its search lines, and describing a strength. Used once the
 * engine answers or the New Game dialog opens, so it stays out of the startup aiOpponent.ts.
 */

const AI_MAX_SCORE_DROP: Record<AiStrength, number> = {
  1: 500,
  2: 300,
  3: 140,
  4: 0,
  5: 0,
  6: 0,
};

const AI_CANDIDATE_WEIGHTS: Record<AiStrength, number[]> = {
  1: [0.45, 0.25, 0.15, 0.1, 0.05],
  2: [0.64, 0.23, 0.09, 0.04, 0],
  3: [0.84, 0.13, 0.03, 0, 0],
  4: [1, 0, 0, 0, 0],
  5: [1, 0, 0, 0, 0],
  6: [1, 0, 0, 0, 0],
};

export function describeAiStrength(strength: AiStrength, t: Translate = englishTranslate) {
  const config = getAiSearchConfig(strength, WORKER_SAFE_MAX_DEPTH);
  const candidates = config.multiPv === 1 ? t('ut.ai.bestOnly') : t('ut.ai.candidates', { count: config.multiPv });
  const budget = typeof config.moveTimeMs === 'number'
    ? t('ut.ai.budget', {
      time: config.moveTimeMs < 1000 ? t('ut.ai.ms', { ms: config.moveTimeMs }) : t('ut.ai.seconds', { seconds: config.moveTimeMs / 1000 }),
      depth: config.depth,
    })
    : t('ut.ai.depth', { depth: config.depth });
  return t('ut.ai.describe', { level: aiStrengthLabel(strength, t), budget, candidates });
}

function isUciMove(move: string) {
  return /^[a-i][0-9][a-i][0-9]$/i.test(move);
}

export function chooseAiMoveFromPv({
  fallbackMove,
  fallbackScore,
  pvLines,
  searchTag,
  strength,
  random = Math.random,
}: {
  fallbackMove: string;
  fallbackScore: number;
  pvLines: AiCandidateLine[];
  searchTag: string | null;
  strength: AiStrength;
  random?: () => number;
}): AiMoveChoice {
  const fallback = {
    move: fallbackMove,
    score: fallbackScore,
    source: 'bestmove' as const,
  };

  const fallbackIsValid = isUciMove(fallbackMove);
  const candidateLimit = AI_MULTI_PV_LIMIT[strength];
  if (fallbackIsValid && candidateLimit <= 1) {
    return fallback;
  }

  const matchingLines = pvLines
    .filter((line) => !searchTag || line.searchTag === searchTag)
    .filter((line) => isUciMove(line.moves[0] || ''))
    .sort((a, b) => (a.multipv ?? 0) - (b.multipv ?? 0));

  const candidates: AiMoveChoice[] = [];
  const seenMoves = new Set<string>();
  const primaryScore = matchingLines[0]?.score ?? fallbackScore;
  const maxDrop = AI_MAX_SCORE_DROP[strength];

  for (const line of matchingLines) {
    const move = line.moves[0];
    if (seenMoves.has(move)) continue;
    const scoreDrop = Math.max(0, primaryScore - line.score);
    if (candidates.length > 0 && scoreDrop > maxDrop) continue;
    seenMoves.add(move);
    candidates.push({
      move,
      score: line.score,
      source: 'pv',
      multipv: line.multipv,
    });
    if (candidates.length >= candidateLimit) break;
  }

  if (candidates.length <= 1) return candidates[0] ?? fallback;

  const weights = AI_CANDIDATE_WEIGHTS[strength];
  const candidateWeights = candidates.map((_, index) => Math.max(0, weights[index] ?? 0));
  const totalWeight = candidateWeights.reduce((sum, weight) => sum + weight, 0);
  if (totalWeight <= 0) return candidates[0];

  let threshold = Math.max(0, Math.min(0.999999, random())) * totalWeight;
  for (let index = 0; index < candidates.length; index += 1) {
    threshold -= candidateWeights[index];
    if (threshold <= 0) return candidates[index];
  }

  return candidates[candidates.length - 1];
}
