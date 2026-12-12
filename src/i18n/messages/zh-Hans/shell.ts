import type { AreaTranslation } from '../../core';
import type { shell as source } from '../en/shell';

export const shell: AreaTranslation<typeof source> = {
    'shell.incoming.unsupported': '网页象棋无法打开 {name}。可以打开的是 PGN、FEN、XQF、CBR 和 CBL 文件。',
    'shell.incoming.foreignLink': '这里只能打开本棋盘的链接。其他网站的对局，请先导出为 PGN，再分享文件。',
    'shell.incoming.empty': '没有可打开的内容',
    'shell.incoming.emptyLabel': '收到的内容里没有对局或局面。请重新分享，或从“新局”中打开。',
    'shell.incoming.lost': '找不到分享的内容',
    'shell.incoming.lostLabel': '无法取得分享的内容，可能是页面重新加载过。请重新分享。',
    'shell.incoming.moreFiles': '已打开 {count} 个文件中的 1 个',
    'shell.incoming.moreFilesLabel': '已打开 {name}。其余文件请逐个打开。',
    'shell.incoming.unreadable': '无法读取 {name}。请再试一次。',
};
