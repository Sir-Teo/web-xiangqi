import type { AreaTranslation } from '../../core';
import type { reviewSummary as source } from '../en/reviewSummary';

export const reviewSummary: AreaTranslation<typeof source> = {
    'app.review.listSeparator': '，',
    'app.review.summary': '覆盤摘要：準確率 {accuracy}%',
    'app.review.summaryBlack': '黑方準確率 {percent}%',
    'app.review.summaryEngine': '引擎：{engine}',
    'app.review.summaryLoss': '平均每步損失 {loss} 個兵',
    'app.review.summaryRed': '紅方準確率 {percent}%',
    'bar.accuracy': '準確率',
    'bar.averageLoss': '每步損失 {loss}',
    'bar.averageLossLabel': '平均每步損失 {loss} 個兵',
    'bar.blackAccuracy': '黑 {percent}%',
    'bar.blackAccuracyLabel': '黑方準確率 {percent}%',
    'bar.blundersMany': '敗著 {count} 步',
    'bar.blundersOne': '敗著 {count} 步',
    'bar.clearReview': '清除已完成的復盤',
    'bar.inaccuraciesMany': '緩著 {count} 步',
    'bar.inaccuraciesOne': '緩著 {count} 步',
    'bar.mistakesMany': '錯著 {count} 步',
    'bar.mistakesOne': '錯著 {count} 步',
    'bar.openReviewTitle': '開啟已完成的復盤',
    'bar.redAccuracy': '紅 {percent}%',
    'bar.redAccuracyLabel': '紅方準確率 {percent}%',
    'bar.view': '檢視',
    'bar.viewReviewLabel': '檢視已完成的復盤',
};
