import type { AreaTranslation } from '../../core';
import type { ruling as source } from '../en/ruling';

export const ruling: AreaTranslation<typeof source> = {
    'ruling.checking': '亚洲规则（近似）：引擎正在裁决这次重复…',
    'ruling.unavailable': '亚洲规则（近似）：引擎无法裁决这次重复。',
    'ruling.none': '亚洲规则（近似）：引擎暂无裁决。',
    'ruling.redLosesCheck': '亚洲规则（近似）：红方长将判负。',
    'ruling.blackLosesCheck': '亚洲规则（近似）：黑方长将判负。',
    'ruling.redLosesChase': '亚洲规则（近似）：红方长捉判负。',
    'ruling.blackLosesChase': '亚洲规则（近似）：黑方长捉判负。',
    'ruling.redLoses': '亚洲规则（近似）：红方判负。',
    'ruling.blackLoses': '亚洲规则（近似）：黑方判负。',
    'ruling.drawRepetition': '亚洲规则（近似）：重复局面，判和。',
    'ruling.drawMutualCheck': '亚洲规则（近似）：双方长将，判和。',
    'ruling.drawRule60': '亚洲规则（近似）：六十回合未吃子，判和。',
    'ruling.drawMaterial': '亚洲规则（近似）：双方均无法将死，判和。',
    'ruling.about': '由 Pikafish 自身的规则代码在本机根据走过的着法裁决。它近似遵循亚洲规则，裁判对复杂长捉的裁决可能不同。',
};
