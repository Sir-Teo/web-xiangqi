import type { AreaTranslation } from '../../core';
import type { ruling as source } from '../en/ruling';

export const ruling: AreaTranslation<typeof source> = {
    'ruling.checking': '亞洲規則（近似）：引擎正在裁決這次重複…',
    'ruling.unavailable': '亞洲規則（近似）：引擎無法裁決這次重複。',
    'ruling.none': '亞洲規則（近似）：引擎暫無裁決。',
    'ruling.redLosesCheck': '亞洲規則（近似）：紅方長將判負。',
    'ruling.blackLosesCheck': '亞洲規則（近似）：黑方長將判負。',
    'ruling.redLosesChase': '亞洲規則（近似）：紅方長捉判負。',
    'ruling.blackLosesChase': '亞洲規則（近似）：黑方長捉判負。',
    'ruling.redLoses': '亞洲規則（近似）：紅方判負。',
    'ruling.blackLoses': '亞洲規則（近似）：黑方判負。',
    'ruling.drawRepetition': '亞洲規則（近似）：重複局面，判和。',
    'ruling.drawMutualCheck': '亞洲規則（近似）：雙方長將，判和。',
    'ruling.drawRule60': '亞洲規則（近似）：六十回合未吃子，判和。',
    'ruling.drawMaterial': '亞洲規則（近似）：雙方均無法將死，判和。',
    'ruling.about': '由 Pikafish 自身的規則程式碼在本機依走過的著法裁決。它近似遵循亞洲規則，裁判對複雜長捉的裁決可能不同。',
};
