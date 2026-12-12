import type { AreaTranslation } from '../../core';
import type { shellDeferred as source } from '../en/shellDeferred';

export const shellDeferred: AreaTranslation<typeof source> = {
    'shell.incoming.unsupported': 'Web Xiangqi 無法開啟 {name}。可以開啟的是 PGN、FEN、XQF、CBR 和 CBL 檔案。',
    'shell.incoming.foreignLink': '這裡只能開啟本棋盤的連結。其他網站的對局，請先匯出為 PGN，再分享檔案。',
    'shell.incoming.empty': '沒有可開啟的內容',
    'shell.incoming.emptyLabel': '收到的內容裡沒有對局或局面。請重新分享，或從「新局」中開啟。',
    'shell.incoming.lost': '找不到分享的內容',
    'shell.incoming.lostLabel': '無法取得分享的內容，可能是頁面重新載入過。請重新分享。',
    'shell.incoming.moreFiles': '已開啟 {count} 個檔案中的 1 個',
    'shell.incoming.moreFilesLabel': '已開啟 {name}。其餘檔案請逐一開啟。',
    'shell.incoming.unreadable': '無法讀取 {name}。請再試一次。',
    'shell.image.download': '下載 PNG',
    'shell.image.downloadHint': '目前局面的圖片',
    'shell.image.copy': '複製圖片',
    'shell.image.copyHint': '目前局面的圖片，可貼到聊天或文件中',
    'shell.image.copyUnsupported': '此瀏覽器無法複製圖片，請改為下載 PNG',
    'shell.image.copied': '圖片已複製',
    'shell.image.copiedLabel': '目前局面的圖片已複製到剪貼簿。',
    'shell.image.copyFailed': '圖片未複製',
    'shell.image.copyFailedLabel': '無法複製圖片。請改為下載 PNG。',
    'shell.image.failed': 'PNG 未儲存',
    'shell.image.failedLabel': '無法產生目前局面的圖片。',
    'shell.clock.label': '{side}計時',
    'shell.clock.player': '{side} · {player}',
    'shell.clock.outOfTime': '超時',
};
