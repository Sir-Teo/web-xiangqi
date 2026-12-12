import type { AreaTranslation } from '../../core';
import type { shell as source } from '../en/shell';

export const shell: AreaTranslation<typeof source> = {
    'shell.incoming.unsupported': '網頁象棋無法開啟 {name}。可以開啟的是 PGN、FEN、XQF、CBR 和 CBL 檔案。',
    'shell.incoming.foreignLink': '這裡只能開啟本棋盤的連結。其他網站的對局，請先匯出為 PGN，再分享檔案。',
    'shell.incoming.empty': '沒有可開啟的內容',
    'shell.incoming.emptyLabel': '收到的內容裡沒有對局或局面。請重新分享，或從「新局」中開啟。',
    'shell.incoming.lost': '找不到分享的內容',
    'shell.incoming.lostLabel': '無法取得分享的內容，可能是頁面重新載入過。請重新分享。',
    'shell.incoming.moreFiles': '已開啟 {count} 個檔案中的 1 個',
    'shell.incoming.moreFilesLabel': '已開啟 {name}。其餘檔案請逐一開啟。',
    'shell.incoming.unreadable': '無法讀取 {name}。請再試一次。',
};
