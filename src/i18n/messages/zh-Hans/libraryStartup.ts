import type { AreaTranslation } from '../../core';
import type { libraryStartup as source } from '../en/libraryStartup';

export const libraryStartup: AreaTranslation<typeof source> = {
    'library.resultDraw': '和棋',
    'library.resultNone': '无结果',
    'library.startPosition': '初始局面',
    'library.untitledGame': '未命名对局',
    'library.matchesSummary': '匹配的对局（{total}）',
    'library.matchesIntro': '从对局首次走到此局面处打开。完整着法和注释仍然保留。',
    'library.matchAfterOne': '第 {count} 步后',
    'library.matchAfterMany': '第 {count} 步后',
    'library.matchRedWon': '红胜',
    'library.matchBlackWon': '黑胜',
    'library.matchesShowing': '显示最近保存的 {count} 盘匹配对局。',
    'library.matchOpenFailed': '无法打开这盘已保存的对局，其着法或变例可能无效。当前棋盘没有变化；请打开棋谱库下载备份。',
    'library.openLibrary': '打开棋谱库',
    'library.loadingLibrary': '正在加载棋谱库…',
    'library.loadingSavedGames': '正在加载已保存的对局…',
};
