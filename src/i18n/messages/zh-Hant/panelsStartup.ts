import type { AreaTranslation } from '../../core';
import type { panelsStartup as source } from '../en/panelsStartup';

export const panelsStartup: AreaTranslation<typeof source> = {
    'panels.loading.graph': '走勢圖載入中…',
    'panels.loading.engine': '引擎面板載入中…',
    'panels.loading.annotations': '著法註解',
    'panels.loading.annotationsCount': '著法註解（{count}）',
    'panels.loading.candidatesFailed': '無法載入候選著法比較。請重新整理頁面再試。',
    'panels.loading.candidates': '候選著法比較載入中…',
    'panels.loading.closeComparison': '關閉比較',
    'panels.loading.panelFailed': '無法載入此面板。重新整理頁面即可恢復——棋盤上的對局不受影響。',
    'panels.loading.reviewFailed': '無法載入復盤。請重新整理頁面再試。你的研究仍然保留。',
    'panels.loading.review': '復盤載入中…',
    'panels.loading.cancelReview': '取消復盤',
    'panels.evalBar.sourceReading': '{description}，引擎載入期間顯示{source}的評估',
    'panels.evalBar.title': '歸一化的引擎優勢指示，並非校準過的勝率。引擎有勝/和/負估計時會另行顯示。',
    'panels.evalBar.bound': '界限',
    'panels.wdl.unavailable': '暫無勝/和/負估計',
    'panels.wdl.red': '紅 {percent}',
    'panels.wdl.draw': '和 {percent}',
    'panels.wdl.black': '黑 {percent}',
    'panels.wdl.summary': '勝/和/負估計：紅 {red}，和 {draw}，黑 {black}',
};
