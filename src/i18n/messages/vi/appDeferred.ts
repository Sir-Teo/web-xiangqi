import type { AreaTranslation } from '../../core';
import type { appDeferred as source } from '../en/appDeferred';

export const appDeferred: AreaTranslation<typeof source> = {
    'app.review.stoppedBound': 'Phân tích ván đã dừng: engine chỉ trả về cận điểm. Điểm đã có được giữ lại. Hãy phân tích lại.',
    'app.review.stoppedNoEval': 'Phân tích ván đã dừng: engine không trả về đánh giá. Điểm đã có được giữ lại. Hãy phân tích lại.',
    'app.share.notCopied': 'Chưa chép liên kết',
    'app.share.tooLarge': 'Nghiên cứu này quá lớn cho liên kết chia sẻ. Hãy xuất PGN để giữ toàn bộ.',
    'app.share.variationsOmitted': 'Đã bỏ các biến',
    'app.share.variationsOmittedDetail': 'Đã chép liên kết. Nghiên cứu này lớn hơn sức chứa của một liên kết, nên chỉ nhánh trên màn hình được gửi kèm; các biến, ghi chú nước đi và phân tích đã lưu không đi theo.',
    'app.import.xqfIncomplete': 'Nhánh chính XQF không đầy đủ',
    'app.import.xqfIncompleteDetail': 'Không khôi phục được trọn vẹn nhánh chính gốc. Các nước hợp lệ có sẵn đã được nhập, không kèm kết quả ván trong tệp.',
    'app.import.skippedOne': 'Đã bỏ qua {count} nước',
    'app.import.skippedMany': 'Đã bỏ qua {count} nước',
    'app.import.skippedDetailOne': 'Tệp có {count} nước luật không cho phép; mỗi nhánh dừng ở nước đầu tiên như vậy.',
    'app.import.skippedDetailMany': 'Tệp có {count} nước luật không cho phép; mỗi nhánh dừng ở nước đầu tiên như vậy.',
    'app.import.xqfEmpty': 'Tệp XQF này không có nước đi và không có thế cờ.',
    'app.import.fileEmpty': 'Tệp trống. Hãy chọn một biên bản có nước đi hoặc thế cờ.',
    'app.import.fileTooLarge': 'Tệp quá lớn để nhập trực tiếp. Với PGN có chú thích, hãy dùng Thư viện → Nhập bộ PGN, rồi Mở trên bàn cờ.',
    'app.import.couldNotReadFile': 'Không đọc được tệp',
    'app.import.couldNotReadGame': 'Không đọc được ván cờ này.',
    'app.import.stoppedAt': 'Dừng ở {token}',
    'app.import.stoppedAtDetailOne': 'Đã nhập {count} nước. Sau đó biên bản ghi {token}, không phải nước hợp lệ ở thế cờ lúc ấy, nên phần còn lại không được nhập.',
    'app.import.stoppedAtDetailMany': 'Đã nhập {count} nước. Sau đó biên bản ghi {token}, không phải nước hợp lệ ở thế cờ lúc ấy, nên phần còn lại không được nhập.',
    'app.import.firstGame': 'Đã nhập ván đầu tiên',
    'app.import.firstGameDetail': 'Chỉ nhập ván đầu tiên. Để lưu nhiều ván, hãy mở Thư viện → Nhập bộ PGN.',
    'app.budget.untilStopped': 'Cho tới khi dừng',
};
