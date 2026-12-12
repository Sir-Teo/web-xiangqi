import type { AreaTranslation } from '../../core';
import type { study as source } from '../en/study';

export const study: AreaTranslation<typeof source> = {







    'studyUi.practice.selectRed': 'Hãy chọn một quân Đỏ trước.',
    'studyUi.practice.selectBlack': 'Hãy chọn một quân Đen trước.',
    'studyUi.practice.lineComplete': 'Đã xong nhánh này.',
    'studyUi.practice.toMove': '{side} đi.',
    'studyUi.practice.playReplyToContinue': 'Đi nước đáp đã lưu để tiếp tục.',
    'studyUi.practice.practiceAs': 'Luyện bên',
    'studyUi.practice.sideNoMoves': '{side} (không có nước đã lưu)',
    'studyUi.practice.reset': 'Đặt lại tiến độ cho bên này',
    'studyUi.practice.resetDone': 'Đã đặt lại tiến độ cho bên {side}.',
    'studyUi.practice.undoReset': 'Hoàn tác đặt lại',
    'studyUi.practice.resetUndone': 'Đã hoàn tác đặt lại.',
    'studyUi.practice.noMovesForSide': 'Nghiên cứu này không có nước nào cho bên {side}. Hãy chọn bên kia.',
    'studyUi.practice.feedbackLabel': 'Phản hồi luyện tập',
    'studyUi.practice.positionOne': 'Nhánh {line} / {lines} · đã đi {played} / {length} nước',
    'studyUi.practice.positionMany': 'Nhánh {line} / {lines} · đã đi {played} / {length} nước',
    'studyUi.practice.messageAndTurn': '{message} {turn}',
    'studyUi.practice.askHelp': '{turn} Chọn một quân, rồi chọn điểm đến. Bạn cũng có thể dùng phím mũi tên và Enter trên bàn cờ.',
    'studyUi.practice.oneSavedMove': 'Một nước đã lưu: {move}',
    'studyUi.practice.hideSavedMove': 'Ẩn nước đã lưu',
    'studyUi.practice.showSavedMove': 'Hiện một nước đã lưu',
    'studyUi.practice.playReply': 'Đi nước đáp đã lưu',
    'studyUi.practice.again': 'Luyện lại',
    'studyUi.practice.nextLine': 'Nhánh tiếp theo',
    'studyUi.practice.restartLine': 'Bắt đầu lại nhánh',
    'studyUi.practice.linesOne': 'Đã luyện {done} / {total} nhánh',
    'studyUi.practice.linesMany': 'Đã luyện {done} / {total} nhánh',
    'studyUi.practice.recallOne': 'Tự nhớ được {recalled} / {answered} nước không cần gợi ý',
    'studyUi.practice.recallMany': 'Tự nhớ được {recalled} / {answered} nước không cần gợi ý',
    'studyUi.practice.progressSaved': 'Đã lưu tiến độ luyện tập trong trình duyệt này.',
    'studyUi.practice.saveStillFailed': 'Vẫn luyện tiếp được, nhưng bộ nhớ trình duyệt vẫn không lưu được tiến độ của bạn.',
    'studyUi.practice.saveFailed': 'Vẫn luyện tiếp được, nhưng bộ nhớ trình duyệt không lưu được tiến độ của bạn.',
    'studyUi.practice.retrySave': 'Thử lưu lại tiến độ',
    'studyUi.practice.lineNotes': 'Ghi chú nghiên cứu của nhánh này ({count})',
    'studyUi.practice.notePly': 'Nửa nước {ply} · {move}',
    'studyUi.practice.howTitle': 'Cách luyện tập',
    'studyUi.practice.howRecall': 'Nhớ lại các nước trong nghiên cứu đã lưu. Mọi nước tiếp đã lưu đều được chấp nhận; các nước hợp lệ khác cũng có thể tốt.',
    'studyUi.practice.howNotes': 'Hoàn thành một nhánh để đọc các ghi chú đã lưu kèm.',
    'studyUi.practice.howChoose': 'Dùng Chọn một nhánh để bắt đầu bất kỳ nhánh nào của bên này mà vẫn giữ điểm và các nhánh đã hoàn thành.',
    'studyUi.practice.howProgress': 'Tiến độ được lưu trong trình duyệt này cho 50 nghiên cứu gần nhất, riêng cho từng bên. Thay đổi các nước đã lưu, ghi chú nghiên cứu hoặc thế cờ ban đầu sẽ bắt đầu luyện lại từ đầu.',
    'studyUi.practice.howUndo': 'Dùng Hoàn tác đặt lại để khôi phục thế cờ và điểm trước khi đặt lại tiến độ.',
    'studyUi.practice.chooseLine': 'Chọn một nhánh',
    'studyUi.practice.lineNumber': 'Số nhánh',
    'studyUi.practice.startLine': 'Bắt đầu nhánh',
    'studyUi.practice.chooseRange': 'Chọn từ 1 đến {total}. Điểm và các nhánh đã hoàn thành được giữ lại.',



    'studyUi.glyphs.summary': 'Ký hiệu nước đi',
    'studyUi.glyphs.intro': 'Nhập hoặc thêm ký hiệu nghiên cứu ở đây. Đánh giá của engine vẫn giữ chúng. Nếu nghiên cứu không có ký hiệu đánh giá nước đi, khi xuất PGN có thể dùng mức chấm của bản đánh giá.',
    'studyUi.glyphs.paused': 'Tạm dừng ván để sửa ký hiệu nghiên cứu.',
    'studyUi.glyphs.addLabel': 'Thêm hoặc thay ký hiệu đánh giá',
    'studyUi.glyphs.addAria': 'Thêm ký hiệu nghiên cứu',
    'studyUi.glyphs.choose': 'Chọn ký hiệu…',
    'studyUi.glyphs.groupMove': 'Đánh giá nước đi',
    'studyUi.glyphs.groupPosition': 'Thế cờ',
    'studyUi.glyphs.apply': 'Áp dụng ký hiệu',
    'studyUi.glyphs.applied': 'Đã áp dụng ký hiệu nghiên cứu: {glyph}.',
    'studyUi.glyphs.removed': 'Đã gỡ ký hiệu nghiên cứu: {glyph}.',
    'studyUi.glyphs.removeLabel': 'Gỡ {glyph} (${code})',
    'studyUi.glyphs.remove': 'Gỡ',
    'studyUi.glyphs.numeric': 'Mã PGN dạng số',
    'studyUi.glyphs.codeLabel': 'Mã (0–255)',
    'studyUi.glyphs.codeAria': 'Ký hiệu PGN dạng số',
    'studyUi.glyphs.addCode': 'Thêm mã',
    'studyUi.glyphs.codeError': 'Hãy nhập một số nguyên từ 0 đến 255.',
};
