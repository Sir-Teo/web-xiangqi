import type { AreaTranslation } from '../../core';
import type { panelsStartup as source } from '../en/panelsStartup';

export const panelsStartup: AreaTranslation<typeof source> = {
    'panels.loading.graph': 'Đang tải biểu đồ…',
    'panels.loading.engine': 'Đang tải bảng engine…',
    'panels.loading.annotations': 'Chú thích nước đi',
    'panels.loading.annotationsCount': 'Chú thích nước đi ({count})',
    'panels.loading.candidatesFailed': 'Không tải được phần so sánh ứng viên. Hãy tải lại trang để thử lại.',
    'panels.loading.candidates': 'Đang tải phần so sánh ứng viên…',
    'panels.loading.closeComparison': 'Đóng so sánh',
    'panels.loading.panelFailed': 'Không tải được bảng này. Hãy tải lại trang để khôi phục — ván cờ trên bàn không bị ảnh hưởng.',
    'panels.loading.reviewFailed': 'Không tải được phần đánh giá. Hãy tải lại trang để thử lại. Nghiên cứu của bạn vẫn còn.',
    'panels.loading.review': 'Đang tải phần đánh giá…',
    'panels.loading.cancelReview': 'Hủy đánh giá',
    'panels.evalBar.sourceReading': '{description}, số liệu từ {source} trong lúc engine đang tải',
    'panels.evalBar.title': 'Chỉ báo lợi thế đã chuẩn hóa của engine, không phải tỉ lệ thắng đã hiệu chỉnh. Ước tính thắng/hòa/thua thật của engine hiện riêng khi có.',
    'panels.evalBar.bound': 'Cận',
    'panels.wdl.unavailable': 'Chưa có ước tính thắng/hòa/thua',
    'panels.wdl.red': 'Đỏ {percent}',
    'panels.wdl.draw': 'Hòa {percent}',
    'panels.wdl.black': 'Đen {percent}',
    'panels.wdl.summary': 'Ước tính thắng/hòa/thua: Đỏ {red}, Hòa {draw}, Đen {black}',
};
