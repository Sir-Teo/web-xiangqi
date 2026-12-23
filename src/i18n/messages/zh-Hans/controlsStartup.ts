import type { AreaTranslation } from '../../core';
import type { controlsStartup as source } from '../en/controlsStartup';

export const controlsStartup: AreaTranslation<typeof source> = {
    'bar.collapse': '收起底部命令栏',
    'bar.expand': '展开底部命令栏',
    'bar.collapseTop': '收起顶部工具栏',
    'bar.expandTop': '展开顶部工具栏',
    'bar.saveTitle': '将当前对局或自定义局面保存到棋谱库',
    'bar.saveWithoutReviewTitle': '将当前对局或自定义局面保存到棋谱库。复盘针对的是另一条变例，所以只保存着法，不含复盘。',
    'bar.saveFailedTitle': '无法保存到本地存储',
    'bar.playFromHereTitle': '保留此局面，执{side}继续与引擎对弈',
    'bar.playFromHereLabel': '从这里执{side}与引擎对弈',
    'bar.hintTitle': '请引擎替你想一步（H）',
    'bar.hintWait': '请等轮到你走',
    'bar.hintThinking': '正在想提示',
    'bar.hintNone': '现在没有提示',
    'bar.takeBackOne': '在引擎应着前收回你的上一步',
    'bar.takeBackTwo': '收回你的上一步和引擎的应着',
    'bar.takeBackNone': '没有可以收回的着法',
    'bar.reviewUnavailable': '无法复盘：{reason}',
    'bar.reviewing': '复盘中…… {percent}%',
    'bar.cancelReview': '取消正在进行的复盘',
    'bar.cancel': '取消',
    'bar.check': '将军',
    'bar.engineNotStarted': '引擎未启动',
    'bar.playMode': '对弈模式',
    'bar.failed': '失败',
};
