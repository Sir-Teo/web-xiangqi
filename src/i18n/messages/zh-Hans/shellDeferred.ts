import type { AreaTranslation } from '../../core';
import type { shellDeferred as source } from '../en/shellDeferred';

export const shellDeferred: AreaTranslation<typeof source> = {
    'shell.incoming.unsupported': 'Web Xiangqi 无法打开 {name}。可以打开的是 PGN、FEN、XQF、CBR 和 CBL 文件。',
    'shell.incoming.foreignLink': '这里只能打开本棋盘的链接。其他网站的对局，请先导出为 PGN，再分享文件。',
    'shell.incoming.empty': '没有可打开的内容',
    'shell.incoming.emptyLabel': '收到的内容里没有对局或局面。请重新分享，或从“新局”中打开。',
    'shell.incoming.lost': '找不到分享的内容',
    'shell.incoming.lostLabel': '无法取得分享的内容，可能是页面重新加载过。请重新分享。',
    'shell.incoming.moreFiles': '已打开 {count} 个文件中的 1 个',
    'shell.incoming.moreFilesLabel': '已打开 {name}。其余文件请逐个打开。',
    'shell.incoming.unreadable': '无法读取 {name}。请再试一次。',
    'shell.image.download': '下载 PNG',
    'shell.image.downloadHint': '当前局面的图片',
    'shell.image.copy': '复制图片',
    'shell.image.copyHint': '当前局面的图片，可粘贴到聊天或文档中',
    'shell.image.copyUnsupported': '此浏览器无法复制图片，请改为下载 PNG',
    'shell.image.copied': '图片已复制',
    'shell.image.copiedLabel': '当前局面的图片已复制到剪贴板。',
    'shell.image.copyFailed': '图片未复制',
    'shell.image.copyFailedLabel': '无法复制图片。请改为下载 PNG。',
    'shell.image.failed': 'PNG 未保存',
    'shell.image.failedLabel': '无法生成当前局面的图片。',
    'shell.clock.label': '{side}计时',
    'shell.clock.player': '{side} · {player}',
    'shell.clock.outOfTime': '超时',
};
