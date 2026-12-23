import type { AreaTranslation } from '../../core';
import type { reviewSummary as source } from '../en/reviewSummary';

export const reviewSummary: AreaTranslation<typeof source> = {
    'app.review.listSeparator': '，',
    'app.review.summary': '复盘摘要：准确率 {accuracy}%',
    'app.review.summaryBlack': '黑方准确率 {percent}%',
    'app.review.summaryEngine': '引擎：{engine}',
    'app.review.summaryLoss': '平均每步损失 {loss} 个兵',
    'app.review.summaryRed': '红方准确率 {percent}%',
    'bar.accuracy': '准确率',
    'bar.averageLoss': '每步损失 {loss}',
    'bar.averageLossLabel': '平均每步损失 {loss} 个兵',
    'bar.blackAccuracy': '黑 {percent}%',
    'bar.blackAccuracyLabel': '黑方准确率 {percent}%',
    'bar.blundersMany': '败着 {count} 步',
    'bar.blundersOne': '败着 {count} 步',
    'bar.clearReview': '清除已完成的复盘',
    'bar.inaccuraciesMany': '缓着 {count} 步',
    'bar.inaccuraciesOne': '缓着 {count} 步',
    'bar.mistakesMany': '错着 {count} 步',
    'bar.mistakesOne': '错着 {count} 步',
    'bar.openReviewTitle': '打开已完成的复盘',
    'bar.redAccuracy': '红 {percent}%',
    'bar.redAccuracyLabel': '红方准确率 {percent}%',
    'bar.view': '查看',
    'bar.viewReviewLabel': '查看已完成的复盘',
};
