import type { AreaTranslation } from '../../core';
import type { panelsStartup as source } from '../en/panelsStartup';

export const panelsStartup: AreaTranslation<typeof source> = {
    'panels.loading.graph': '走势图加载中…',
    'panels.loading.engine': '引擎面板加载中…',
    'panels.loading.annotations': '着法注释',
    'panels.loading.annotationsCount': '着法注释（{count}）',
    'panels.loading.candidatesFailed': '无法加载候选着法比较。请刷新页面再试。',
    'panels.loading.candidates': '候选着法比较加载中…',
    'panels.loading.closeComparison': '关闭比较',
    'panels.loading.panelFailed': '无法加载此面板。刷新页面即可恢复——棋盘上的对局不受影响。',
    'panels.loading.reviewFailed': '无法加载复盘。请刷新页面再试。你的研究仍然保留。',
    'panels.loading.review': '复盘加载中…',
    'panels.loading.cancelReview': '取消复盘',
    'panels.evalBar.sourceReading': '{description}，引擎加载期间显示{source}的评估',
    'panels.evalBar.title': '归一化的引擎优势指示，并非校准过的胜率。引擎有胜/和/负估计时会另行显示。',
    'panels.evalBar.bound': '界限',
    'panels.wdl.unavailable': '暂无胜/和/负估计',
    'panels.wdl.red': '红 {percent}',
    'panels.wdl.draw': '和 {percent}',
    'panels.wdl.black': '黑 {percent}',
    'panels.wdl.summary': '胜/和/负估计：红 {red}，和 {draw}，黑 {black}',
};
