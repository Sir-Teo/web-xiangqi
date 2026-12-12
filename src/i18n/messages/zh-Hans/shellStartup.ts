import type { AreaTranslation } from '../../core';
import type { shellStartup as source } from '../en/shellStartup';

export const shellStartup: AreaTranslation<typeof source> = {
    'shell.image.download': '下载 PNG',
    'shell.image.downloadHint': '当前局面的图片',
    'shell.image.copy': '复制图片',
    'shell.image.copyHint': '当前局面的图片，可粘贴到聊天或文档中',
    'shell.image.copyUnsupported': '此浏览器无法复制图片，请改为下载 PNG',
};
