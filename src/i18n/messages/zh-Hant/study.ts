import type { AreaTranslation } from '../../core';
import type { study as source } from '../en/study';

export const study: AreaTranslation<typeof source> = {







    'studyUi.practice.selectRed': '請先選一個紅方棋子。',
    'studyUi.practice.selectBlack': '請先選一個黑方棋子。',
    'studyUi.practice.lineComplete': '本路線練習完成。',
    'studyUi.practice.toMove': '{side}走棋。',
    'studyUi.practice.playReplyToContinue': '走出已儲存的應著以繼續。',
    'studyUi.practice.practiceAs': '練習一方',
    'studyUi.practice.sideNoMoves': '{side}（無已儲存著法）',
    'studyUi.practice.reset': '重設這一方的進度',
    'studyUi.practice.resetDone': '已重設{side}的進度。',
    'studyUi.practice.undoReset': '復原重設',
    'studyUi.practice.resetUndone': '已復原重設。',
    'studyUi.practice.noMovesForSide': '這個研究沒有{side}的著法。請選另一方。',
    'studyUi.practice.feedbackLabel': '練習回饋',
    'studyUi.practice.positionOne': '第 {line} / {lines} 條路線 · 已走 {played} / {length} 步',
    'studyUi.practice.positionMany': '第 {line} / {lines} 條路線 · 已走 {played} / {length} 步',
    'studyUi.practice.messageAndTurn': '{message}{turn}',
    'studyUi.practice.askHelp': '{turn}先選棋子，再選目標點。也可以用棋盤上的方向鍵和 Enter。',
    'studyUi.practice.oneSavedMove': '一步已儲存的著法：{move}',
    'studyUi.practice.hideSavedMove': '隱藏已儲存的著法',
    'studyUi.practice.showSavedMove': '顯示一步已儲存的著法',
    'studyUi.practice.playReply': '走出已儲存的應著',
    'studyUi.practice.again': '再練一遍',
    'studyUi.practice.nextLine': '下一條路線',
    'studyUi.practice.restartLine': '重新開始本路線',
    'studyUi.practice.linesOne': '已練習 {done} / {total} 條路線',
    'studyUi.practice.linesMany': '已練習 {done} / {total} 條路線',
    'studyUi.practice.recallOne': '{answered} 步中有 {recalled} 步未藉助提示記起',
    'studyUi.practice.recallMany': '{answered} 步中有 {recalled} 步未藉助提示記起',
    'studyUi.practice.progressSaved': '練習進度已儲存在此瀏覽器中。',
    'studyUi.practice.saveStillFailed': '練習可以繼續，但瀏覽器儲存空間仍無法儲存你的進度。',
    'studyUi.practice.saveFailed': '練習可以繼續，但瀏覽器儲存空間無法儲存你的進度。',
    'studyUi.practice.retrySave': '重試儲存進度',
    'studyUi.practice.lineNotes': '本路線的研究註釋（{count}）',
    'studyUi.practice.notePly': '第 {ply} 步 · {move}',
    'studyUi.practice.howTitle': '練習方法',
    'studyUi.practice.howRecall': '憑記憶走出你儲存的研究中的著法。任何已儲存的續著都算對；其他合法著法也可能是好棋。',
    'studyUi.practice.howNotes': '完成一條路線後，可以閱讀其中儲存的註釋。',
    'studyUi.practice.howChoose': '用「選擇一條路線」可開始這一方的任意路線，成績和已完成的路線都會保留。',
    'studyUi.practice.howProgress': '此瀏覽器會儲存你最近 50 個研究的進度，紅黑雙方分開記錄。更改已儲存的著法、研究註釋或起始局面會重新開始練習。',
    'studyUi.practice.howUndo': '用「復原重設」可恢復重設進度之前的局面和成績。',
    'studyUi.practice.chooseLine': '選擇一條路線',
    'studyUi.practice.lineNumber': '路線編號',
    'studyUi.practice.startLine': '開始這條路線',
    'studyUi.practice.chooseRange': '可選 1 到 {total}。成績和已完成的路線都會保留。',



    'studyUi.glyphs.summary': '著法標註',
    'studyUi.glyphs.intro': '在這裡匯入或新增研究符號。引擎復盤會保留它們。若沒有研究的著法評判，匯出 PGN 時可使用復盤的評級。',
    'studyUi.glyphs.paused': '暫停對局後才能編輯研究標註。',
    'studyUi.glyphs.addLabel': '新增或取代評判',
    'studyUi.glyphs.addAria': '新增研究標註',
    'studyUi.glyphs.choose': '選擇符號…',
    'studyUi.glyphs.groupMove': '著法評判',
    'studyUi.glyphs.groupPosition': '局面',
    'studyUi.glyphs.apply': '套用符號',
    'studyUi.glyphs.applied': '已套用研究標註：{glyph}。',
    'studyUi.glyphs.removed': '已移除研究標註：{glyph}。',
    'studyUi.glyphs.removeLabel': '移除{glyph}（${code}）',
    'studyUi.glyphs.remove': '移除',
    'studyUi.glyphs.numeric': 'PGN 數字代碼',
    'studyUi.glyphs.codeLabel': '代碼（0–255）',
    'studyUi.glyphs.codeAria': 'PGN 數字標註',
    'studyUi.glyphs.addCode': '新增代碼',
    'studyUi.glyphs.codeError': '請輸入 0 到 255 之間的整數。',
};
