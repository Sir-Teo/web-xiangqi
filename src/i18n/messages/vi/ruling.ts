import type { AreaTranslation } from '../../core';
import type { ruling as source } from '../en/ruling';

export const ruling: AreaTranslation<typeof source> = {
    'ruling.checking': 'Luật châu Á (gần đúng): máy đang phân xử lần lặp lại này…',
    'ruling.unavailable': 'Luật châu Á (gần đúng): máy không phân xử được lần lặp lại này.',
    'ruling.none': 'Luật châu Á (gần đúng): máy chưa thấy gì để phân xử.',
    'ruling.redLosesCheck': 'Luật châu Á (gần đúng): Đỏ thua vì chiếu dai.',
    'ruling.blackLosesCheck': 'Luật châu Á (gần đúng): Đen thua vì chiếu dai.',
    'ruling.redLosesChase': 'Luật châu Á (gần đúng): Đỏ thua vì đuổi dai.',
    'ruling.blackLosesChase': 'Luật châu Á (gần đúng): Đen thua vì đuổi dai.',
    'ruling.redLoses': 'Luật châu Á (gần đúng): Đỏ bị xử thua.',
    'ruling.blackLoses': 'Luật châu Á (gần đúng): Đen bị xử thua.',
    'ruling.drawRepetition': 'Luật châu Á (gần đúng): hòa do lặp lại thế cờ.',
    'ruling.drawMutualCheck': 'Luật châu Á (gần đúng): hai bên cùng chiếu dai nên hòa.',
    'ruling.drawRule60': 'Luật châu Á (gần đúng): hòa, sáu mươi nước không ăn quân.',
    'ruling.drawMaterial': 'Luật châu Á (gần đúng): hòa, vì không bên nào chiếu bí được.',
    'ruling.about': 'Mã luật của chính Pikafish phân xử theo các nước đã đi, ngay trên máy này. Nó theo luật châu Á một cách gần đúng: trọng tài có thể phân xử một thế đuổi phức tạp khác đi.',
};
