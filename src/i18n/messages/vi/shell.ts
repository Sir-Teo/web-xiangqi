import type { AreaTranslation } from '../../core';
import type { shell as source } from '../en/shell';

export const shell: AreaTranslation<typeof source> = {
    'shell.clock.label': 'Đồng hồ của bên {side}',
    'shell.clock.player': '{side} · {player}',
    'shell.clock.outOfTime': 'Hết giờ',
    'shell.book.hiddenInTwoPlayer': 'Nước khai cuộc, sách khai cuộc trên mạng và thư viện của bạn được ẩn khi hai người chơi với nhau. Chuyển sang Phân tích để xem.',
    'shell.notes.hiddenInPlay': 'Ghi chú và thông tin ván cờ sẽ mở khi ván kết thúc, hoặc trong chế độ Phân tích.',
};
