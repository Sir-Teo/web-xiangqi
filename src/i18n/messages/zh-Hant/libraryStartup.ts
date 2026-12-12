import type { AreaTranslation } from '../../core';
import type { libraryStartup as source } from '../en/libraryStartup';

export const libraryStartup: AreaTranslation<typeof source> = {
    'library.resultDraw': '和棋',
    'library.resultNone': '無結果',
    'library.startPosition': '初始局面',
    'library.untitledGame': '未命名對局',
    'library.matchesSummary': '符合的對局（{total}）',
    'library.matchesIntro': '從對局首次走到此局面處開啟。完整著法和註解仍然保留。',
    'library.matchAfterOne': '第 {count} 步後',
    'library.matchAfterMany': '第 {count} 步後',
    'library.matchRedWon': '紅勝',
    'library.matchBlackWon': '黑勝',
    'library.matchesShowing': '顯示最近儲存的 {count} 盤符合對局。',
    'library.matchOpenFailed': '無法開啟這盤已儲存的對局，其著法或變例可能無效。目前的棋盤沒有變動；請開啟棋譜庫下載備份。',
    'library.openLibrary': '開啟棋譜庫',
    'library.loadingLibrary': '正在載入棋譜庫…',
    'library.loadingSavedGames': '正在載入已儲存的對局…',
};
