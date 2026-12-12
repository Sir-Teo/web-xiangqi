import { formatRedPovEngineScore } from './engineScore';
import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import '../i18n/messages/en/studyStartup';
import { normalizeStudyAnalysis, type StudyAnalysis } from './studyAnalysis';

/**
 * Writing and reading saved analysis as text, for PGN, the library and the analysis card.
 */

export function studyAnalysisScore(a: StudyAnalysis) {
  const scoreStr = a.scoreKind === 'mate' ? `${a.score < 0 ? '-' : '+'}M${30000 - Math.abs(a.score)}` : String(a.score);
  return formatRedPovEngineScore({ score: a.score, scoreStr }, 'w', 2);
}

export function studyAnalysisEffort(a: StudyAnalysis, t: Translate = englishTranslate): string {
  const parts: string[] = [];
  if (a.effort?.nodes !== undefined) parts.push(t('studyUi.analysis.nodes', { count: a.effort.nodes.toLocaleString() }));
  if (a.effort?.timeMs !== undefined) parts.push(`${a.effort.timeMs.toLocaleString()} ms`);
  if (a.effort?.seldepth !== undefined) parts.push(t('studyUi.analysis.selectiveDepth', { depth: a.effort.seldepth }));
  return parts.join(' · ') || t('studyUi.analysis.notRecorded');
}

export function studyAnalysisPgn(a: StudyAnalysis | undefined): string | undefined {
  const normalized = normalizeStudyAnalysis(a);
  return normalized ? `[%xqanalysis ${encodeURIComponent(JSON.stringify(normalized))}]` : undefined;
}

export function readStudyAnalysisPgn(comment: string): StudyAnalysis | undefined {
  const match = /\[%xqanalysis ([^\]\s]{1,18000})\]/.exec(comment);
  if (!match) return undefined;
  try { return normalizeStudyAnalysis(JSON.parse(decodeURIComponent(match[1]))); } catch { return undefined; }
}
