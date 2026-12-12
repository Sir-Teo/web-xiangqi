import type { AreaTranslation } from '../../core';
import type { appDeferred as source } from '../en/appDeferred';

export const appDeferred: AreaTranslation<typeof source> = {
    'app.review.stoppedBound': '复盘已停止：引擎只给出了评分界限。已有评分已保留。请重新复盘。',
    'app.review.stoppedNoEval': '复盘已停止：引擎没有给出评估。已有评分已保留。请重新复盘。',
    'app.share.notCopied': '链接未复制',
    'app.share.tooLarge': '此研究太大，无法放进分享链接。请导出 PGN 以保留全部内容。',
    'app.share.variationsOmitted': '已省略变化',
    'app.share.variationsOmittedDetail': '链接已复制。此研究超出链接的容量，所以只带上了屏幕上的这条变化，其他变化、着法注释和保存的分析都没有带上。',
    'app.import.xqfIncomplete': 'XQF 主线不完整',
    'app.import.xqfIncompleteDetail': '无法完整恢复原来的主线。已导入可用的合法着法，但没有导入文件中的对局结果。',
    'app.import.skippedOne': '跳过了 {count} 步',
    'app.import.skippedMany': '跳过了 {count} 步',
    'app.import.skippedDetailOne': '文件中有 {count} 步不合规则；每个分支在第一处停止。',
    'app.import.skippedDetailMany': '文件中有 {count} 步不合规则；每个分支在第一处停止。',
    'app.import.xqfEmpty': '此 XQF 文件没有着法，也没有局面。',
    'app.import.fileEmpty': '文件是空的。请选择有着法或局面的棋谱。',
    'app.import.fileTooLarge': '文件太大，无法直接导入。带注释的 PGN 请用“棋谱库 → 导入 PGN 合集”，再选“在棋盘上打开”。',
    'app.import.couldNotReadFile': '无法读取文件',
    'app.import.couldNotReadGame': '无法读取这盘棋。',
    'app.import.stoppedAt': '在 {token} 处停止',
    'app.import.stoppedAtDetailOne': '已导入 {count} 步。棋谱接着写的是 {token}，在当时的局面中不是合法着法，所以其余部分没有导入。',
    'app.import.stoppedAtDetailMany': '已导入 {count} 步。棋谱接着写的是 {token}，在当时的局面中不是合法着法，所以其余部分没有导入。',
    'app.import.firstGame': '已导入第一盘',
    'app.import.firstGameDetail': '只导入了第一盘。要保存多盘棋，请打开“棋谱库 → 导入 PGN 合集”。',
    'app.budget.untilStopped': '直到停止',
};
