import type { AreaTranslation } from '../../core';
import type { appDeferred as source } from '../en/appDeferred';

export const appDeferred: AreaTranslation<typeof source> = {
    'app.review.stoppedBound': '覆盤已停止：引擎只給出了評分界限。已有評分已保留。請重新覆盤。',
    'app.review.stoppedNoEval': '覆盤已停止：引擎沒有給出評估。已有評分已保留。請重新覆盤。',
    'app.share.notCopied': '連結未複製',
    'app.share.tooLarge': '此研究太大，無法放進分享連結。請匯出 PGN 以保留全部內容。',
    'app.share.variationsOmitted': '已省略變化',
    'app.share.variationsOmittedDetail': '連結已複製。此研究超出連結的容量，所以只帶上了螢幕上的這條變化，其他變化、著法註釋和儲存的分析都沒有帶上。',
    'app.import.xqfIncomplete': 'XQF 主線不完整',
    'app.import.xqfIncompleteDetail': '無法完整復原原來的主線。已匯入可用的合法著法，但沒有匯入檔案中的對局結果。',
    'app.import.skippedOne': '跳過了 {count} 步',
    'app.import.skippedMany': '跳過了 {count} 步',
    'app.import.skippedDetailOne': '檔案中有 {count} 步不合規則；每個分支在第一處停止。',
    'app.import.skippedDetailMany': '檔案中有 {count} 步不合規則；每個分支在第一處停止。',
    'app.import.xqfEmpty': '此 XQF 檔案沒有著法，也沒有局面。',
    'app.import.fileEmpty': '檔案是空的。請選擇有著法或局面的棋譜。',
    'app.import.fileTooLarge': '檔案太大，無法直接匯入。帶註釋的 PGN 請用「棋譜庫 → 匯入 PGN 合集」，再選「在棋盤上開啟」。',
    'app.import.couldNotReadFile': '無法讀取檔案',
    'app.import.couldNotReadGame': '無法讀取這盤棋。',
    'app.import.stoppedAt': '在 {token} 處停止',
    'app.import.stoppedAtDetailOne': '已匯入 {count} 步。棋譜接著寫的是 {token}，在當時的局面中不是合法著法，所以其餘部分沒有匯入。',
    'app.import.stoppedAtDetailMany': '已匯入 {count} 步。棋譜接著寫的是 {token}，在當時的局面中不是合法著法，所以其餘部分沒有匯入。',
    'app.import.firstGame': '已匯入第一盤',
    'app.import.firstGameDetail': '只匯入了第一盤。要儲存多盤棋，請開啟「棋譜庫 → 匯入 PGN 合集」。',
    'app.budget.untilStopped': '直到停止',
};
