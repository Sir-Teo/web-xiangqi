import type { AreaTranslation } from '../../core';
import type { shellDeferred as source } from '../en/shellDeferred';

export const shellDeferred: AreaTranslation<typeof source> = {
    'shell.incoming.unsupported': 'Web Xiangqi không mở được {name}. Ứng dụng mở được tệp PGN, FEN, XQF, CBR và CBL.',
    'shell.incoming.foreignLink': 'Ở đây chỉ mở được liên kết tới bàn cờ này. Với ván cờ trên trang khác, hãy xuất ra PGN rồi chia sẻ tệp.',
    'shell.incoming.empty': 'Không có gì để mở',
    'shell.incoming.emptyLabel': 'Nội dung nhận được không chứa ván cờ hay thế cờ nào. Hãy chia sẻ lại, hoặc mở từ Ván mới.',
    'shell.incoming.lost': 'Không thấy nội dung chia sẻ',
    'shell.incoming.lostLabel': 'Không lấy được nội dung chia sẻ, có thể do trang đã tải lại. Hãy chia sẻ lại.',
    'shell.incoming.moreFiles': 'Đã mở 1 trong {count} tệp',
    'shell.incoming.moreFilesLabel': 'Đã mở {name}. Hãy mở từng tệp còn lại.',
    'shell.incoming.unreadable': 'Không đọc được {name}. Hãy thử mở lại.',
    'shell.image.download': 'Tải PNG',
    'shell.image.downloadHint': 'Ảnh của thế cờ này',
    'shell.image.copy': 'Sao chép ảnh',
    'shell.image.copyHint': 'Ảnh của thế cờ này, để dán vào cuộc trò chuyện hoặc tài liệu',
    'shell.image.copyUnsupported': 'Trình duyệt này không sao chép được ảnh; hãy tải PNG',
    'shell.image.copied': 'Đã sao chép ảnh',
    'shell.image.copiedLabel': 'Ảnh của thế cờ này đã ở trong bộ nhớ tạm.',
    'shell.image.copyFailed': 'Chưa sao chép ảnh',
    'shell.image.copyFailedLabel': 'Không sao chép được ảnh. Hãy tải PNG.',
    'shell.image.failed': 'Chưa lưu PNG',
    'shell.image.failedLabel': 'Không tạo được ảnh của thế cờ này.',
    'shell.clock.label': 'Đồng hồ của bên {side}',
    'shell.clock.player': '{side} · {player}',
    'shell.clock.outOfTime': 'Hết giờ',
};
