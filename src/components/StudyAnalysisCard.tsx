import type { StudyAnalysis } from '../utils/studyAnalysis';
import { studyAnalysisEffort, studyAnalysisScore } from '../utils/studyAnalysisText';
import { useI18n } from '../i18n/react';
import './StudyAnalysisCard.css';
import '../i18n/messages/en/studyStartup';
import '../i18n/messages/en/study';

export function StudyAnalysisCard({ analysis, move, onSource }: { analysis: StudyAnalysis; move: string; onSource: () => void }) {
  const { t } = useI18n();
  const boundLabel = t(analysis.bound === 'lower' ? 'studyUi.analysis.lowerBound' : analysis.bound === 'upper' ? 'studyUi.analysis.upperBound' : 'studyUi.analysis.bound');
  const score = studyAnalysisScore(analysis);
  return <details className="study-analysis-card" data-testid="saved-analysis-card">
    <summary>{t('studyUi.analysis.summary', { move, score, depth: analysis.depth })}{analysis.bounded ? ` · ${t('studyUi.analysis.notExact', { bound: boundLabel })}` : ''}</summary>
    <p>{t('studyUi.analysis.captured', { date: new Date(analysis.savedAt).toLocaleString() })}</p>
    <dl>
      <div><dt>{t('studyUi.analysis.search')}</dt><dd>{analysis.candidates ? t('studyUi.analysis.candidates', { moves: analysis.candidates.join(', ') }) : t('studyUi.analysis.allMoves')} · MultiPV {analysis.multiPv}</dd></div>
      <div><dt>{t('studyUi.analysis.effort')}</dt><dd>{studyAnalysisEffort(analysis, t)}</dd></div>
      <div><dt>{t('studyUi.analysis.score')}</dt><dd>{t('studyUi.analysis.redPov', { score })} · {analysis.bounded ? t('studyUi.analysis.notExactScore', { bound: boundLabel }) : t('studyUi.analysis.exactScore')}</dd></div>
      <div><dt>{t('studyUi.analysis.engine')}</dt><dd>{analysis.engine.name}</dd></div>
      <div><dt>{t('studyUi.analysis.resources')}</dt><dd>{analysis.engine.variant} · {t(analysis.engine.threads === 1 ? 'studyUi.analysis.threadOne' : 'studyUi.analysis.threadMany', { count: analysis.engine.threads })} · {t('studyUi.analysis.hash', { size: analysis.engine.hashMB })}</dd></div>
    </dl>
    {analysis.effort && <p>{t('studyUi.analysis.effortNote')}</p>}
    <details><summary>{t('studyUi.analysis.source')}</summary><code>{analysis.position}</code></details>
    <button type="button" onClick={onSource}>{t('studyUi.analysis.viewSource')}</button>
  </details>;
}
