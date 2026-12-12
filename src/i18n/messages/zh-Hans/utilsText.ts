import type { AreaTranslation } from '../../core';
import type { utilsText as source } from '../en/utilsText';

export const utilsText: AreaTranslation<typeof source> = {






    'ut.telemetry.pending': '等待中',
    'ut.telemetry.noDepth': '无深度',
    'ut.telemetry.booting': '启动中',
    'ut.telemetry.queued': '排队中',
    'ut.telemetry.waiting': '等待数据',
    'ut.telemetry.noData': '无搜索数据',
    'ut.telemetry.noTiming': '无计时数据',
    'ut.telemetry.nps': '{count} 节点/秒',
    'ut.telemetry.npsShort': '{count}/秒',
    'ut.telemetry.nodes': '{count} 节点',
    'ut.telemetry.hash': '哈希表 {percent}%',
    'ut.telemetry.ms': '{ms} 毫秒',
    'ut.telemetry.search': '搜索 {detail}',
    'ut.telemetry.searchSummary': '搜索 {state}；{summary}',

    'ut.advantage.mated': '{side}被将死',
    'ut.advantage.mates': '{side} {moves} 步杀',
    'ut.advantage.level': '均势',
    'ut.advantage.slight': '{side}稍优',
    'ut.advantage.better': '{side}占优',
    'ut.advantage.clear': '{side}明显占优',
    'ut.advantage.winning': '{side}胜势',
    'ut.standing.best': '最佳',
    'ut.standing.notExact': '非精确值',
    'ut.standing.getsMated': '被杀',
    'ut.standing.equal': '相同',
    'ut.standing.mateIn': '{moves} 步杀',
    'ut.standing.noMate': '未见杀棋',
    'ut.standing.ahead': '领先 {pawns}',
    'ut.standing.behind': '落后 {pawns}',
    'ut.standingPlain.approximate': '近似',
    'ut.standingPlain.asGood': '同样好',
    'ut.standingPlain.loses': '必败',
    'ut.standingPlain.weaker': '较差',
    'ut.standingPlain.nearlyAsGood': '几乎一样好',
    'ut.standingPlain.muchWeaker': '差很多',
    'ut.standingPlain.better': '更好',



    'ut.result.red': '红胜',
    'ut.result.black': '黑胜',
    'ut.result.draw': '和棋',
    'ut.result.ongoing': '未结束',
    'ut.result.none': '无结果',

    'ut.gameMode.PvP': '两人共用一个棋盘，引擎不走棋。',
    'ut.gameMode.PvAI-Black': '你执红先走，引擎执黑应着。',
    'ut.gameMode.PvAI-Red': '引擎执红先走，你执黑防守。',
    'ut.gameMode.AIvAI': '双方都由引擎走棋，供观看和复盘。',





    'ut.practice.badSide': '保存的先走方无效。',
    'ut.practice.lineTooLong': '这条线路着法太多，无法练习。',
    'ut.practice.noMoves': '先保存一盘有着法的棋或变着，才能练习。',
    'ut.practice.tooLarge': '这个研究着法太多，或含有循环的变着。',
    'ut.practice.illegalMove': '保存的第 {ply} 步 {move} 不合规则。请先修正研究再练习。',
    'ut.practice.unreadable': '无法读取这个保存的研究。请先载入并修正，再练习。',
    'ut.practice.notYourTurn': '请走出保存的应着，或开始另一条线路。',
    'ut.practice.outside': '这步棋合规则，但不在这个研究中。试试保存过的后续着法，或请求提示。',
    'ut.practice.matched': '这步棋在你的研究中。',

    'ut.lesson.wrongMove': '这步棋合法。但本练习要求：{task}',
    'ut.lesson.chariot.title': '车：直线畅通',
    'ut.lesson.chariot.rule': '车沿横线或竖线行走，路线上的棋子会挡住它。',
    'ut.lesson.chariot.task': '用 a4 的车吃掉 a7 的黑马。',
    'ut.lesson.chariot.hint': '在 a 线上，车和马之间没有棋子。',
    'ut.lesson.chariot.success': '车走到马所在的点上，就吃掉了它。',
    'ut.lesson.horse.title': '马：蹩马腿',
    'ut.lesson.horse.rule': '马走“日”字。紧挨着马的棋子会挡住它的第一步。',
    'ut.lesson.horse.task': '把马从 e4 走到 g5，走右边畅通的路线。',
    'ut.lesson.horse.hint': 'e5 的兵挡住了向上去 f6 的路。去 g5 的第一步经过 f4。',
    'ut.lesson.horse.success': 'f4 的马腿没有被挡住，所以这步马可以走。马腿被绊住时，马不能跳过去。',
    'ut.lesson.cannon.title': '炮：隔一子',
    'ut.lesson.cannon.rule': '炮吃子时必须正好隔着一个棋子，叫作炮架。不吃子时则需要路线畅通。',
    'ut.lesson.cannon.task': '用 e4 的炮吃掉 e8 的黑车。',
    'ut.lesson.cannon.hint': '把 e6 的兵当作唯一的炮架。',
    'ut.lesson.cannon.success': '有一个炮架就能吃子，炮架是哪一方的棋子都可以。',
    'ut.lesson.elephant.title': '象：守在本方',
    'ut.lesson.elephant.rule': '象斜走两格，中间的点（象眼）必须是空的。象不能过河。',
    'ut.lesson.elephant.task': '把象从 c4 退回 a2。',
    'ut.lesson.elephant.hint': 'b3 是空的。走向 e6 就会过河。',
    'ut.lesson.elephant.success': '象经过空着的 b3，留在红方一侧。',
    'ut.lesson.advisor.title': '士：九宫斜线',
    'ut.lesson.advisor.rule': '士每次斜走一格，并且不能走出九宫。',
    'ut.lesson.advisor.task': '把士从 d0 走到九宫中心 e1。',
    'ut.lesson.advisor.hint': '沿着九宫内画的斜线走。',
    'ut.lesson.advisor.success': '士斜走一格，到达 e1。',
    'ut.lesson.general.title': '帅：一次一格',
    'ut.lesson.general.rule': '将帅在九宫内每次横走或竖走一格。',
    'ut.lesson.general.task': '把红帅从 e0 走到 f0。',
    'ut.lesson.general.hint': '留在底线，向右走一格。',
    'ut.lesson.general.success': '帅仍在九宫内。它不能斜走。',
    'ut.lesson.soldier.title': '兵：过河之后',
    'ut.lesson.soldier.rule': '兵每次向前走一格。过河后也可以横走，但永远不能后退。',
    'ut.lesson.soldier.task': '把 e5 的兵横走到 d5。',
    'ut.lesson.soldier.hint': '这个兵已经过河，所以可以横走。',
    'ut.lesson.soldier.success': '过河后兵可以横走。兵走到底线也不会升变。',
    'ut.lesson.generals.title': '将帅不能照面',
    'ut.lesson.generals.rule': '将帅不能在中间没有棋子的同一条竖线上相对。',
    'ut.lesson.generals.task': '把兵从 e5 走到 e6，同时让 e 线保持被挡住。',
    'ut.lesson.generals.hint': '把这个兵横走会让你的帅和黑将照面。',
    'ut.lesson.generals.success': '兵仍然隔开将帅。这里横走是不合规则的。',
    'ut.lesson.stalemate.title': '困毙即胜',
    'ut.lesson.stalemate.rule': '没有合规着法的一方判负，即使他的将帅没有被将军。',
    'ut.lesson.stalemate.task': '把车从 e7 走到 e8，让黑方无棋可走。',
    'ut.lesson.stalemate.hint': '车在 e8 同时控制 d8 和 e9，也就是黑将的出路。',
    'ut.lesson.stalemate.success': '黑方没有被将军，但无棋可走。在象棋中这算红方获胜。',

    // Opening names
};
