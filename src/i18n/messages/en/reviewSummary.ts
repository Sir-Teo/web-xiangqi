import { registerEnglish } from '../../englishRegistry';

/** A finished review's figures in the bottom bar (BottomReviewSummary.tsx). */
export const reviewSummary = {
    'app.review.listSeparator': ', ',
    'app.review.summary': 'Review summary: {accuracy}% accuracy',
    'app.review.summaryBlack': 'Black {percent}% accuracy',
    'app.review.summaryEngine': 'Engine: {engine}',
    'app.review.summaryLoss': 'average loss per move {loss} pawns',
    'app.review.summaryRed': 'Red {percent}% accuracy',
    'bar.accuracy': 'accuracy',
    'bar.averageLoss': '{loss} lost per move',
    'bar.averageLossLabel': 'Average loss per move: {loss} pawns',
    'bar.blackAccuracy': 'Black {percent}%',
    'bar.blackAccuracyLabel': 'Black accuracy {percent}%',
    'bar.blundersMany': '{count} blunders',
    'bar.blundersOne': '{count} blunder',
    'bar.clearReview': 'Clear completed game review',
    'bar.inaccuraciesMany': '{count} inaccuracies',
    'bar.inaccuraciesOne': '{count} inaccuracy',
    'bar.mistakesMany': '{count} mistakes',
    'bar.mistakesOne': '{count} mistake',
    'bar.openReviewTitle': 'Open completed game review',
    'bar.redAccuracy': 'Red {percent}%',
    'bar.redAccuracyLabel': 'Red accuracy {percent}%',
    'bar.view': 'View',
    'bar.viewReviewLabel': 'View completed game review',
} as const;

registerEnglish(reviewSummary);
