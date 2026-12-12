import type { AreaTranslation } from '../../core';
import type { study as source } from '../en/study';

export const study: AreaTranslation<typeof source> = {







    'studyUi.practice.selectRed': '请先选一个红方棋子。',
    'studyUi.practice.selectBlack': '请先选一个黑方棋子。',
    'studyUi.practice.lineComplete': '本路线练习完成。',
    'studyUi.practice.toMove': '{side}走棋。',
    'studyUi.practice.playReplyToContinue': '走出已保存的应着以继续。',
    'studyUi.practice.practiceAs': '练习一方',
    'studyUi.practice.sideNoMoves': '{side}（无已保存着法）',
    'studyUi.practice.reset': '重置这一方的进度',
    'studyUi.practice.resetDone': '已重置{side}的进度。',
    'studyUi.practice.undoReset': '撤销重置',
    'studyUi.practice.resetUndone': '已撤销重置。',
    'studyUi.practice.noMovesForSide': '这个研究没有{side}的着法。请选另一方。',
    'studyUi.practice.feedbackLabel': '练习反馈',
    'studyUi.practice.positionOne': '第 {line} / {lines} 条路线 · 已走 {played} / {length} 步',
    'studyUi.practice.positionMany': '第 {line} / {lines} 条路线 · 已走 {played} / {length} 步',
    'studyUi.practice.messageAndTurn': '{message}{turn}',
    'studyUi.practice.askHelp': '{turn}先选棋子，再选目标点。也可以用棋盘上的方向键和 Enter。',
    'studyUi.practice.oneSavedMove': '一步已保存的着法：{move}',
    'studyUi.practice.hideSavedMove': '隐藏已保存的着法',
    'studyUi.practice.showSavedMove': '显示一步已保存的着法',
    'studyUi.practice.playReply': '走出已保存的应着',
    'studyUi.practice.again': '再练一遍',
    'studyUi.practice.nextLine': '下一条路线',
    'studyUi.practice.restartLine': '重新开始本路线',
    'studyUi.practice.linesOne': '已练习 {done} / {total} 条路线',
    'studyUi.practice.linesMany': '已练习 {done} / {total} 条路线',
    'studyUi.practice.recallOne': '{answered} 步中有 {recalled} 步未借助提示记起',
    'studyUi.practice.recallMany': '{answered} 步中有 {recalled} 步未借助提示记起',
    'studyUi.practice.progressSaved': '练习进度已保存在此浏览器中。',
    'studyUi.practice.saveStillFailed': '练习可以继续，但浏览器存储仍无法保存你的进度。',
    'studyUi.practice.saveFailed': '练习可以继续，但浏览器存储无法保存你的进度。',
    'studyUi.practice.retrySave': '重试保存进度',
    'studyUi.practice.lineNotes': '本路线的研究注释（{count}）',
    'studyUi.practice.notePly': '第 {ply} 步 · {move}',
    'studyUi.practice.howTitle': '练习方法',
    'studyUi.practice.howRecall': '凭记忆走出你保存的研究中的着法。任何已保存的续着都算对；其他合法着法也可能是好棋。',
    'studyUi.practice.howNotes': '完成一条路线后，可以阅读其中保存的注释。',
    'studyUi.practice.howChoose': '用“选择一条路线”可开始这一方的任意路线，成绩和已完成的路线都会保留。',
    'studyUi.practice.howProgress': '此浏览器会保存你最近 50 个研究的进度，红黑双方分开记录。更改已保存的着法、研究注释或起始局面会重新开始练习。',
    'studyUi.practice.howUndo': '用“撤销重置”可恢复重置进度之前的局面和成绩。',
    'studyUi.practice.chooseLine': '选择一条路线',
    'studyUi.practice.lineNumber': '路线编号',
    'studyUi.practice.startLine': '开始这条路线',
    'studyUi.practice.chooseRange': '可选 1 到 {total}。成绩和已完成的路线都会保留。',



    'studyUi.glyphs.summary': '着法标注',
    'studyUi.glyphs.intro': '在这里导入或添加研究符号。引擎复盘会保留它们。若没有研究的着法评判，导出 PGN 时可使用复盘的评级。',
    'studyUi.glyphs.paused': '暂停对局后才能编辑研究标注。',
    'studyUi.glyphs.addLabel': '添加或替换评判',
    'studyUi.glyphs.addAria': '添加研究标注',
    'studyUi.glyphs.choose': '选择符号…',
    'studyUi.glyphs.groupMove': '着法评判',
    'studyUi.glyphs.groupPosition': '局面',
    'studyUi.glyphs.apply': '应用符号',
    'studyUi.glyphs.applied': '已应用研究标注：{glyph}。',
    'studyUi.glyphs.removed': '已移除研究标注：{glyph}。',
    'studyUi.glyphs.removeLabel': '移除{glyph}（${code}）',
    'studyUi.glyphs.remove': '移除',
    'studyUi.glyphs.numeric': 'PGN 数字代码',
    'studyUi.glyphs.codeLabel': '代码（0–255）',
    'studyUi.glyphs.codeAria': 'PGN 数字标注',
    'studyUi.glyphs.addCode': '添加代码',
    'studyUi.glyphs.codeError': '请输入 0 到 255 之间的整数。',
};
