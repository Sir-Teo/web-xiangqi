import type { AreaTranslation } from '../../core';
import type { libraryStartup as source } from '../en/libraryStartup';

export const libraryStartup: AreaTranslation<typeof source> = {
    'library.resultDraw': 'Hòa',
    'library.resultNone': 'Không có kết quả',
    'library.startPosition': 'Thế khởi đầu',
    'library.untitledGame': 'Ván chưa đặt tên',
    'library.matchesSummary': 'Ván khớp ({total})',
    'library.matchesIntro': 'Mở ván tại lần đầu tiên đi tới thế cờ này. Toàn bộ nước đi và ghi chú vẫn được giữ.',
    'library.matchAfterOne': 'Sau {count} nước',
    'library.matchAfterMany': 'Sau {count} nước',
    'library.matchRedWon': 'Đỏ thắng',
    'library.matchBlackWon': 'Đen thắng',
    'library.matchesShowing': 'Đang hiện {count} ván khớp được lưu gần đây nhất.',
    'library.matchOpenFailed': 'Không thể mở ván đã lưu này. Nước đi hoặc biến của nó có thể không hợp lệ. Bàn cờ hiện tại không thay đổi; hãy mở thư viện để tải bản sao lưu.',
    'library.openLibrary': 'Mở thư viện',
    'library.loadingLibrary': 'Đang tải thư viện…',
    'library.loadingSavedGames': 'Đang tải các ván đã lưu…',
};
