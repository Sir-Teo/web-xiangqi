import type { AreaTranslation } from '../../core';
import type { shellStartup as source } from '../en/shellStartup';

export const shellStartup: AreaTranslation<typeof source> = {
    'shell.image.download': 'Tải PNG',
    'shell.image.downloadHint': 'Ảnh của thế cờ này',
    'shell.image.copy': 'Sao chép ảnh',
    'shell.image.copyHint': 'Ảnh của thế cờ này, để dán vào cuộc trò chuyện hoặc tài liệu',
    'shell.image.copyUnsupported': 'Trình duyệt này không sao chép được ảnh; hãy tải PNG',
};
