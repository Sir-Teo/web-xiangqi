import type { AreaTranslation } from '../../core';
import type { controlsStartup as source } from '../en/controlsStartup';

export const controlsStartup: AreaTranslation<typeof source> = {
    'bar.collapse': 'Thu gọn thanh lệnh dưới',
    'bar.expand': 'Mở rộng thanh lệnh dưới',
    'bar.collapseTop': 'Thu gọn thanh công cụ trên',
    'bar.expandTop': 'Mở rộng thanh công cụ trên',
    'bar.saveTitle': 'Lưu ván hiện tại hoặc thế cờ tự xếp vào thư viện',
    'bar.saveWithoutReviewTitle': 'Lưu ván hiện tại hoặc thế cờ tự xếp vào thư viện. Phần đánh giá thuộc về một biến khác, nên chỉ lưu các nước đi, không kèm đánh giá.',
    'bar.saveFailedTitle': 'Không lưu được vào bộ nhớ trình duyệt',
    'bar.playFromHereTitle': 'Giữ thế cờ này và đánh tiếp với engine, cầm quân {side}',
    'bar.playFromHereLabel': 'Đánh từ đây với engine, cầm quân {side}',
    'bar.hintTitle': 'Hỏi engine xem nó sẽ đi nước nào thay bạn (H)',
    'bar.hintWait': 'Chờ đến lượt bạn',
    'bar.hintThinking': 'Đang nghĩ gợi ý',
    'bar.hintNone': 'Hiện chưa có gợi ý',
    'bar.takeBackOne': 'Rút lại nước vừa đi trước khi engine đáp',
    'bar.takeBackTwo': 'Rút lại nước vừa đi và nước đáp của engine',
    'bar.takeBackNone': 'Không có nước nào để rút lại',
    'bar.reviewUnavailable': 'Không đánh giá ván được: {reason}',
    'bar.reviewing': 'Đang đánh giá… {percent}%',
    'bar.cancelReview': 'Hủy phần đánh giá ván đang chạy',
    'bar.cancel': 'Hủy',
    'bar.check': 'CHIẾU',
    'bar.engineNotStarted': 'Engine chưa chạy',
    'bar.playMode': 'Chế độ đánh cờ',
    'bar.failed': 'Thất bại',
};
