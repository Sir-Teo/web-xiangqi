import type { AreaTranslation } from '../../core';
import type { utilsText as source } from '../en/utilsText';

export const utilsText: AreaTranslation<typeof source> = {






    'ut.telemetry.pending': 'Đang chờ',
    'ut.telemetry.noDepth': 'Chưa có độ sâu',
    'ut.telemetry.booting': 'Đang khởi động',
    'ut.telemetry.queued': 'đang xếp hàng',
    'ut.telemetry.waiting': 'đang chờ dữ liệu',
    'ut.telemetry.noData': 'chưa có dữ liệu tìm kiếm',
    'ut.telemetry.noTiming': 'chưa có dữ liệu thời gian',
    'ut.telemetry.nps': '{count} nút/giây',
    'ut.telemetry.npsShort': '{count}/s',
    'ut.telemetry.nodes': '{count} nút',
    'ut.telemetry.hash': 'hash {percent}%',
    'ut.telemetry.ms': '{ms} ms',
    'ut.telemetry.search': 'Tìm kiếm {detail}',
    'ut.telemetry.searchSummary': 'Tìm kiếm {state}; {summary}',

    'ut.advantage.mated': '{side} bị chiếu bí',
    'ut.advantage.mates': '{side} chiếu bí sau {moves} nước',
    'ut.advantage.level': 'Cân bằng',
    'ut.advantage.slight': '{side} hơi ưu',
    'ut.advantage.better': '{side} ưu thế',
    'ut.advantage.clear': '{side} ưu thế rõ rệt',
    'ut.advantage.winning': '{side} thắng thế',
    'ut.standing.best': 'Tốt nhất',
    'ut.standing.notExact': 'Chưa chính xác',
    'ut.standing.getsMated': 'Bị chiếu bí',
    'ut.standing.equal': 'Ngang nhau',
    'ut.standing.mateIn': 'Chiếu bí sau {moves} nước',
    'ut.standing.noMate': 'Không thấy chiếu bí',
    'ut.standing.ahead': 'Hơn {pawns}',
    'ut.standing.behind': 'Kém {pawns}',
    'ut.standingPlain.approximate': 'Ước lượng',
    'ut.standingPlain.asGood': 'Tốt ngang',
    'ut.standingPlain.loses': 'Thua',
    'ut.standingPlain.weaker': 'Yếu hơn',
    'ut.standingPlain.nearlyAsGood': 'Gần tốt bằng',
    'ut.standingPlain.muchWeaker': 'Yếu hơn nhiều',
    'ut.standingPlain.better': 'Tốt hơn',



    'ut.result.red': 'Đỏ thắng',
    'ut.result.black': 'Đen thắng',
    'ut.result.draw': 'Hòa',
    'ut.result.ongoing': 'Đang chơi',
    'ut.result.none': 'Chưa có kết quả',

    'ut.gameMode.PvP': 'Hai người chơi trên một bàn cờ, engine không đi quân.',
    'ut.gameMode.PvAI-Black': 'Đỏ đi trước, engine cầm Đen đáp lại.',
    'ut.gameMode.PvAI-Red': 'Engine cầm Đỏ đi trước, bạn cầm Đen phòng thủ.',
    'ut.gameMode.AIvAI': 'Cả hai bên do engine điều khiển, để xem và đánh giá.',





    'ut.practice.badSide': 'Bên đi trước đã lưu không hợp lệ.',
    'ut.practice.lineTooLong': 'Nhánh này có quá nhiều nước để luyện.',
    'ut.practice.noMoves': 'Hãy lưu một ván cờ hoặc một biến có nước đi để luyện.',
    'ut.practice.tooLarge': 'Nghiên cứu này có quá nhiều nước hoặc có biến lặp vòng.',
    'ut.practice.illegalMove': 'Nước đã lưu {move} ở lượt đi thứ {ply} không hợp lệ. Hãy sửa nghiên cứu trước khi luyện.',
    'ut.practice.unreadable': 'Không đọc được nghiên cứu đã lưu này. Hãy tải và sửa nó trước khi luyện.',
    'ut.practice.notYourTurn': 'Hãy đi nước đáp đã lưu hoặc bắt đầu nhánh khác.',
    'ut.practice.outside': 'Nước đó hợp lệ nhưng nằm ngoài nghiên cứu này. Hãy thử một nước tiếp theo đã lưu hoặc xin gợi ý.',
    'ut.practice.matched': 'Nước đó có trong nghiên cứu của bạn.',

    'ut.lesson.wrongMove': 'Nước đó hợp lệ. Yêu cầu của bài tập này: {task}',
    'ut.lesson.chariot.title': 'Xe: đường thẳng thông thoáng',
    'ut.lesson.chariot.rule': 'Xe đi dọc theo hàng ngang hoặc cột dọc. Quân cờ trên đường sẽ chặn xe.',
    'ut.lesson.chariot.task': 'Dùng xe ở a4 ăn mã Đen ở a7.',
    'ut.lesson.chariot.hint': 'Trên cột a, giữa xe và mã không có quân nào.',
    'ut.lesson.chariot.success': 'Xe ăn quân bằng cách đi vào điểm của mã.',
    'ut.lesson.horse.title': 'Mã: bị cản chân',
    'ut.lesson.horse.rule': 'Mã đi theo hình chữ L. Quân đứng sát bên có thể chặn bước đầu tiên của mã.',
    'ut.lesson.horse.task': 'Đi mã từ e4 đến g5, theo đường bên phải đang thông.',
    'ut.lesson.horse.hint': 'Tốt ở e5 chặn đường đi lên f6. Bước đầu tiên để đến g5 là f4.',
    'ut.lesson.horse.success': 'Chân mã ở f4 thông nên nước mã này đi được. Mã không thể nhảy khi bị cản chân.',
    'ut.lesson.cannon.title': 'Pháo: một ngòi',
    'ut.lesson.cannon.rule': 'Pháo ăn quân phải cách đúng một quân ở giữa, gọi là ngòi. Khi đi thường thì đường phải trống.',
    'ut.lesson.cannon.task': 'Dùng pháo ở e4 ăn xe Đen ở e8.',
    'ut.lesson.cannon.hint': 'Dùng tốt ở e6 làm ngòi duy nhất.',
    'ut.lesson.cannon.success': 'Có một ngòi là ăn được quân. Ngòi là quân của bên nào cũng được.',
    'ut.lesson.elephant.title': 'Tượng: ở bên nhà',
    'ut.lesson.elephant.rule': 'Tượng đi chéo hai điểm, điểm ở giữa phải trống. Tượng chỉ ở bên sông của mình.',
    'ut.lesson.elephant.task': 'Đi tượng từ c4 lui về a2.',
    'ut.lesson.elephant.hint': 'b3 đang trống. Đi về phía e6 sẽ qua sông.',
    'ut.lesson.elephant.success': 'Tượng ở lại phía Đỏ, đi qua điểm giữa b3 đang trống.',
    'ut.lesson.advisor.title': 'Sĩ: đường chéo trong cung',
    'ut.lesson.advisor.rule': 'Sĩ đi chéo một bước và luôn ở trong cung.',
    'ut.lesson.advisor.task': 'Đi sĩ từ d0 vào tâm cung, e1.',
    'ut.lesson.advisor.hint': 'Đi theo đường chéo vẽ trong cung.',
    'ut.lesson.advisor.success': 'Sĩ đến e1 bằng một bước chéo.',
    'ut.lesson.general.title': 'Tướng: một bước',
    'ut.lesson.general.rule': 'Tướng đi một bước ngang hoặc dọc trong cung của mình.',
    'ut.lesson.general.task': 'Đi tướng Đỏ từ e0 sang f0.',
    'ut.lesson.general.hint': 'Ở lại hàng cuối và đi sang phải một điểm.',
    'ut.lesson.general.success': 'Tướng vẫn ở trong cung. Tướng không được đi chéo.',
    'ut.lesson.soldier.title': 'Tốt: qua sông',
    'ut.lesson.soldier.rule': 'Tốt tiến một điểm. Qua sông rồi tốt còn được đi ngang, nhưng không bao giờ được lùi.',
    'ut.lesson.soldier.task': 'Đi tốt từ e5 sang ngang đến d5.',
    'ut.lesson.soldier.hint': 'Tốt này đã qua sông nên có thể đi ngang.',
    'ut.lesson.soldier.success': 'Qua sông, tốt được đi ngang. Tốt không phong cấp khi đến hàng cuối.',
    'ut.lesson.generals.title': 'Giữ hai tướng cách nhau',
    'ut.lesson.generals.rule': 'Hai tướng không được đối mặt nhau trên một cột trống.',
    'ut.lesson.generals.task': 'Tiến tốt từ e5 lên e6 mà vẫn giữ cột e bị chặn.',
    'ut.lesson.generals.hint': 'Đi tốt này sang ngang sẽ để lộ tướng của bạn.',
    'ut.lesson.generals.success': 'Tốt vẫn ngăn cách hai tướng. Đi ngang ở đây là không hợp lệ.',
    'ut.lesson.stalemate.title': 'Hết nước đi là thắng',
    'ut.lesson.stalemate.rule': 'Bên không còn nước đi hợp lệ sẽ thua, kể cả khi tướng không bị chiếu.',
    'ut.lesson.stalemate.task': 'Đi xe từ e7 lên e8 để Đen không còn nước đi hợp lệ.',
    'ut.lesson.stalemate.hint': 'Từ e8, xe khống chế cả d8 và e9, là đường thoát của tướng Đen.',
    'ut.lesson.stalemate.success': 'Đen không bị chiếu nhưng không còn nước đi hợp lệ. Trong cờ tướng, đây là Đỏ thắng.',

    // Opening names
};
