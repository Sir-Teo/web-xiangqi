import type { Dispatch, SetStateAction } from 'react';
import type { ReviewSummary } from '../../utils/review';
import { formatAverageCentipawnLoss } from '../../utils/review';
import { reviewEngineDetailText, reviewQualityCountText } from '../../utils/reviewSummaryText';
import { useI18n } from '../../i18n/react';
import { IconX } from '../icons';
import '../../i18n/messages/en/reviewSummary';

export interface BottomReviewSummaryProps {
  reviewSummary: ReviewSummary;
  setAnalysisTab: Dispatch<SetStateAction<'engine' | 'review' | 'tree'>>;
  setMobileAnalysisTab: Dispatch<SetStateAction<'engine' | 'moves' | 'review' | 'graph' | 'library' | 'train'>>;
  clearCompletedReview: () => void;
}

/** A finished review's figures in the bottom bar. */
export function BottomReviewSummary({ reviewSummary, setAnalysisTab, setMobileAnalysisTab, clearCompletedReview }: BottomReviewSummaryProps) {
  const { t } = useI18n();
  const label = [
    t('app.review.summary', { accuracy: reviewSummary.accuracy }),
    typeof reviewSummary.averageCentipawnLoss === 'number' ? t('app.review.summaryLoss', { loss: formatAverageCentipawnLoss(reviewSummary.averageCentipawnLoss) }) : '',
    typeof reviewSummary.redAccuracy === 'number' ? t('app.review.summaryRed', { percent: reviewSummary.redAccuracy }) : '',
    typeof reviewSummary.blackAccuracy === 'number' ? t('app.review.summaryBlack', { percent: reviewSummary.blackAccuracy }) : '',
    reviewQualityCountText('blunder', reviewSummary.blunderCount, t),
    reviewQualityCountText('mistake', reviewSummary.mistakeCount, t),
    reviewQualityCountText('inaccuracy', reviewSummary.inaccuracyCount, t),
    t('app.review.summaryEngine', { engine: reviewEngineDetailText(reviewSummary.engine, t) }),
  ].filter(Boolean).join(t('app.review.listSeparator'));
  return (
    <span
      className="review-summary"
      aria-label={label}
      title={label}
      data-testid="bottom-review-summary"
    >
      <strong>{reviewSummary.accuracy}%</strong> {t('bar.accuracy')}
      {typeof reviewSummary.averageCentipawnLoss === 'number' ? (
        <span
          className="review-summary-loss"
          aria-label={t('bar.averageLossLabel', { loss: formatAverageCentipawnLoss(reviewSummary.averageCentipawnLoss) })}
          title={t('bar.averageLossLabel', { loss: formatAverageCentipawnLoss(reviewSummary.averageCentipawnLoss) })}
          data-testid="bottom-review-average-loss"
        >
          {t('bar.averageLoss', { loss: formatAverageCentipawnLoss(reviewSummary.averageCentipawnLoss) })}
        </span>
      ) : null}
      {typeof reviewSummary.redAccuracy === 'number' ? (
        <span
          className="review-summary-side review-summary-side-red"
          aria-label={t('bar.redAccuracyLabel', { percent: reviewSummary.redAccuracy })}
          title={t('bar.redAccuracyLabel', { percent: reviewSummary.redAccuracy })}
          data-testid="bottom-review-red-accuracy"
        >
          {t('bar.redAccuracy', { percent: reviewSummary.redAccuracy })}
        </span>
      ) : null}
      {typeof reviewSummary.blackAccuracy === 'number' ? (
        <span
          className="review-summary-side review-summary-side-black"
          aria-label={t('bar.blackAccuracyLabel', { percent: reviewSummary.blackAccuracy })}
          title={t('bar.blackAccuracyLabel', { percent: reviewSummary.blackAccuracy })}
          data-testid="bottom-review-black-accuracy"
        >
          {t('bar.blackAccuracy', { percent: reviewSummary.blackAccuracy })}
        </span>
      ) : null}
      <span className="review-summary-issue quality-blunder">
        {t(reviewSummary.blunderCount === 1 ? 'bar.blundersOne' : 'bar.blundersMany', { count: reviewSummary.blunderCount })}
      </span>
      <span className="review-summary-issue quality-mistake">
        {t(reviewSummary.mistakeCount === 1 ? 'bar.mistakesOne' : 'bar.mistakesMany', { count: reviewSummary.mistakeCount })}
      </span>
      <span className="review-summary-issue quality-inaccuracy">
        {t(reviewSummary.inaccuracyCount === 1 ? 'bar.inaccuraciesOne' : 'bar.inaccuraciesMany', { count: reviewSummary.inaccuracyCount })}
      </span>
      <button
        type="button"
        className="chip-btn"
        onClick={() => {
          setAnalysisTab('review');
          setMobileAnalysisTab('review');
        }}
        title={t('bar.openReviewTitle')}
        aria-label={t('bar.viewReviewLabel')}
        data-testid="view-completed-review-btn"
      >
        {t('bar.view')}
      </button>
      <button
        type="button"
        className="chip-btn"
        onClick={clearCompletedReview}
        title={t('bar.clearReview')}
        aria-label={t('bar.clearReview')}
        data-testid="clear-review-bottom-btn"
      >
        <IconX />
      </button>
    </span>
  );
}
