import type { AreaTranslation } from '../../core';
import type { controlsStartup as source } from '../en/controlsStartup';

export const controlsStartup: AreaTranslation<typeof source> = {
    'bar.collapse': '收起底部命令列',
    'bar.expand': '展開底部命令列',
    'bar.collapseTop': '收起頂部工具列',
    'bar.expandTop': '展開頂部工具列',
    'bar.saveTitle': '將目前對局或自訂局面儲存到棋譜庫',
    'bar.saveWithoutReviewTitle': '將目前對局或自訂局面儲存到棋譜庫。復盤針對的是另一條變例，所以只儲存著法，不含復盤。',
    'bar.saveFailedTitle': '無法儲存到本機儲存空間',
    'bar.playFromHereTitle': '保留此局面，執{side}繼續與引擎對弈',
    'bar.playFromHereLabel': '從這裡執{side}與引擎對弈',
    'bar.hintTitle': '請引擎替你想一步（H）',
    'bar.hintWait': '請等輪到你走',
    'bar.hintThinking': '正在想提示',
    'bar.hintNone': '現在沒有提示',
    'bar.takeBackOne': '在引擎應著前收回你的上一步',
    'bar.takeBackTwo': '收回你的上一步和引擎的應著',
    'bar.takeBackNone': '沒有可以收回的著法',
    'bar.reviewUnavailable': '無法復盤：{reason}',
    'bar.reviewing': '復盤中…… {percent}%',
    'bar.cancelReview': '取消正在進行的復盤',
    'bar.cancel': '取消',
    'bar.check': '將軍',
    'bar.engineNotStarted': '引擎未啟動',
    'bar.playMode': '對弈模式',
    'bar.failed': '失敗',
};
