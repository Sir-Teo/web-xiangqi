import type { AreaTranslation } from '../../core';
import type { utilsText as source } from '../en/utilsText';

export const utilsText: AreaTranslation<typeof source> = {






    'ut.telemetry.pending': '等待中',
    'ut.telemetry.noDepth': '無深度',
    'ut.telemetry.booting': '啟動中',
    'ut.telemetry.queued': '排隊中',
    'ut.telemetry.waiting': '等待資料',
    'ut.telemetry.noData': '無搜尋資料',
    'ut.telemetry.noTiming': '無計時資料',
    'ut.telemetry.nps': '{count} 節點/秒',
    'ut.telemetry.npsShort': '{count}/秒',
    'ut.telemetry.nodes': '{count} 節點',
    'ut.telemetry.hash': '雜湊表 {percent}%',
    'ut.telemetry.ms': '{ms} 毫秒',
    'ut.telemetry.search': '搜尋 {detail}',
    'ut.telemetry.searchSummary': '搜尋 {state}；{summary}',

    'ut.advantage.mated': '{side}被將死',
    'ut.advantage.mates': '{side} {moves} 步殺',
    'ut.advantage.level': '均勢',
    'ut.advantage.slight': '{side}稍優',
    'ut.advantage.better': '{side}佔優',
    'ut.advantage.clear': '{side}明顯佔優',
    'ut.advantage.winning': '{side}勝勢',
    'ut.standing.best': '最佳',
    'ut.standing.notExact': '非精確值',
    'ut.standing.getsMated': '被殺',
    'ut.standing.equal': '相同',
    'ut.standing.mateIn': '{moves} 步殺',
    'ut.standing.noMate': '未見殺棋',
    'ut.standing.ahead': '領先 {pawns}',
    'ut.standing.behind': '落後 {pawns}',
    'ut.standingPlain.approximate': '近似',
    'ut.standingPlain.asGood': '同樣好',
    'ut.standingPlain.loses': '必敗',
    'ut.standingPlain.weaker': '較差',
    'ut.standingPlain.nearlyAsGood': '幾乎一樣好',
    'ut.standingPlain.muchWeaker': '差很多',
    'ut.standingPlain.better': '更好',



    'ut.result.red': '紅勝',
    'ut.result.black': '黑勝',
    'ut.result.draw': '和棋',
    'ut.result.ongoing': '未結束',
    'ut.result.none': '無結果',

    'ut.gameMode.PvP': '兩人共用一個棋盤，引擎不走棋。',
    'ut.gameMode.PvAI-Black': '你執紅先走，引擎執黑應著。',
    'ut.gameMode.PvAI-Red': '引擎執紅先走，你執黑防守。',
    'ut.gameMode.AIvAI': '雙方都由引擎走棋，供觀看和復盤。',





    'ut.practice.badSide': '儲存的先走方無效。',
    'ut.practice.lineTooLong': '這條路線著法太多，無法練習。',
    'ut.practice.noMoves': '先儲存一盤有著法的棋或變著，才能練習。',
    'ut.practice.tooLarge': '這個研究著法太多，或含有循環的變著。',
    'ut.practice.illegalMove': '儲存的第 {ply} 步 {move} 不合規則。請先修正研究再練習。',
    'ut.practice.unreadable': '無法讀取這個儲存的研究。請先載入並修正，再練習。',
    'ut.practice.notYourTurn': '請走出儲存的應著，或開始另一條路線。',
    'ut.practice.outside': '這步棋合規則，但不在這個研究中。試試儲存過的後續著法，或請求提示。',
    'ut.practice.matched': '這步棋在你的研究中。',

    'ut.lesson.wrongMove': '這步棋合法。但本練習要求：{task}',
    'ut.lesson.chariot.title': '車：直線暢通',
    'ut.lesson.chariot.rule': '車沿橫線或直線行走，路線上的棋子會擋住它。',
    'ut.lesson.chariot.task': '用 a4 的車吃掉 a7 的黑馬。',
    'ut.lesson.chariot.hint': '在 a 線上，車和馬之間沒有棋子。',
    'ut.lesson.chariot.success': '車走到馬所在的點上，就吃掉了它。',
    'ut.lesson.horse.title': '馬：絆馬腳',
    'ut.lesson.horse.rule': '馬走「日」字。緊挨著馬的棋子會擋住它的第一步。',
    'ut.lesson.horse.task': '把馬從 e4 走到 g5，走右邊暢通的路線。',
    'ut.lesson.horse.hint': 'e5 的兵擋住了向上去 f6 的路。去 g5 的第一步經過 f4。',
    'ut.lesson.horse.success': 'f4 的馬腳沒有被擋住，所以這步馬可以走。馬腳被絆住時，馬不能跳過去。',
    'ut.lesson.cannon.title': '炮：隔一子',
    'ut.lesson.cannon.rule': '炮吃子時必須正好隔著一個棋子，叫作炮架。不吃子時則需要路線暢通。',
    'ut.lesson.cannon.task': '用 e4 的炮吃掉 e8 的黑車。',
    'ut.lesson.cannon.hint': '把 e6 的兵當作唯一的炮架。',
    'ut.lesson.cannon.success': '有一個炮架就能吃子，炮架是哪一方的棋子都可以。',
    'ut.lesson.elephant.title': '象：守在本方',
    'ut.lesson.elephant.rule': '象斜走兩格，中間的點（象眼）必須是空的。象不能過河。',
    'ut.lesson.elephant.task': '把象從 c4 退回 a2。',
    'ut.lesson.elephant.hint': 'b3 是空的。走向 e6 就會過河。',
    'ut.lesson.elephant.success': '象經過空著的 b3，留在紅方一側。',
    'ut.lesson.advisor.title': '士：九宮斜線',
    'ut.lesson.advisor.rule': '士每次斜走一格，並且不能走出九宮。',
    'ut.lesson.advisor.task': '把士從 d0 走到九宮中心 e1。',
    'ut.lesson.advisor.hint': '沿著九宮內畫的斜線走。',
    'ut.lesson.advisor.success': '士斜走一格，到達 e1。',
    'ut.lesson.general.title': '帥：一次一格',
    'ut.lesson.general.rule': '將帥在九宮內每次橫走或直走一格。',
    'ut.lesson.general.task': '把紅帥從 e0 走到 f0。',
    'ut.lesson.general.hint': '留在底線，向右走一格。',
    'ut.lesson.general.success': '帥仍在九宮內。它不能斜走。',
    'ut.lesson.soldier.title': '兵：過河之後',
    'ut.lesson.soldier.rule': '兵每次向前走一格。過河後也可以橫走，但永遠不能後退。',
    'ut.lesson.soldier.task': '把 e5 的兵橫走到 d5。',
    'ut.lesson.soldier.hint': '這個兵已經過河，所以可以橫走。',
    'ut.lesson.soldier.success': '過河後兵可以橫走。兵走到底線也不會升變。',
    'ut.lesson.generals.title': '將帥不能照面',
    'ut.lesson.generals.rule': '將帥不能在中間沒有棋子的同一條直線上相對。',
    'ut.lesson.generals.task': '把兵從 e5 走到 e6，同時讓 e 線保持被擋住。',
    'ut.lesson.generals.hint': '把這個兵橫走會讓你的帥和黑將照面。',
    'ut.lesson.generals.success': '兵仍然隔開將帥。這裡橫走是不合規則的。',
    'ut.lesson.stalemate.title': '困斃即勝',
    'ut.lesson.stalemate.rule': '沒有合規著法的一方判負，即使他的將帥沒有被將軍。',
    'ut.lesson.stalemate.task': '把車從 e7 走到 e8，讓黑方無棋可走。',
    'ut.lesson.stalemate.hint': '車在 e8 同時控制 d8 和 e9，也就是黑將的出路。',
    'ut.lesson.stalemate.success': '黑方沒有被將軍，但無棋可走。在象棋中這算紅方獲勝。',

    // Opening names
};
