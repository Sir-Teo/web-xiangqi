import type { AreaTranslation } from '../../core';
import type { shellStartup as source } from '../en/shellStartup';

export const shellStartup: AreaTranslation<typeof source> = {
    'shell.image.download': '下載 PNG',
    'shell.image.downloadHint': '目前局面的圖片',
    'shell.image.copy': '複製圖片',
    'shell.image.copyHint': '目前局面的圖片，可貼到聊天或文件中',
    'shell.image.copyUnsupported': '此瀏覽器無法複製圖片，請改為下載 PNG',
};
