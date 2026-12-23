import type { AreaTranslation } from '../../core';
import type { reviewSummary as source } from '../en/reviewSummary';

export const reviewSummary: AreaTranslation<typeof source> = {
    'app.review.listSeparator': ', ',
    'app.review.summary': 'Tóm tắt phân tích: độ chính xác {accuracy}%',
    'app.review.summaryBlack': 'Đen chính xác {percent}%',
    'app.review.summaryEngine': 'Engine: {engine}',
    'app.review.summaryLoss': 'trung bình mỗi nước mất {loss} tốt',
    'app.review.summaryRed': 'Đỏ chính xác {percent}%',
    'bar.accuracy': 'độ chính xác',
    'bar.averageLoss': 'Mất {loss} mỗi nước',
    'bar.averageLossLabel': 'Trung bình mỗi nước mất {loss} tốt',
    'bar.blackAccuracy': 'Đen {percent}%',
    'bar.blackAccuracyLabel': 'Độ chính xác của Đen {percent}%',
    'bar.blundersMany': '{count} nước hỏng',
    'bar.blundersOne': '{count} nước hỏng',
    'bar.clearReview': 'Xóa phần đánh giá ván đã xong',
    'bar.inaccuraciesMany': '{count} nước thiếu chính xác',
    'bar.inaccuraciesOne': '{count} nước thiếu chính xác',
    'bar.mistakesMany': '{count} sai lầm',
    'bar.mistakesOne': '{count} sai lầm',
    'bar.openReviewTitle': 'Mở phần đánh giá ván đã xong',
    'bar.redAccuracy': 'Đỏ {percent}%',
    'bar.redAccuracyLabel': 'Độ chính xác của Đỏ {percent}%',
    'bar.view': 'Xem',
    'bar.viewReviewLabel': 'Xem phần đánh giá ván đã xong',
};
