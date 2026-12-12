import type { AreaTranslation } from '../../core';
import type { shell as source } from '../en/shell';

export const shell: AreaTranslation<typeof source> = {
    'shell.clock.label': '{side}计时',
    'shell.clock.player': '{side} · {player}',
    'shell.clock.outOfTime': '超时',
    'shell.book.hiddenInTwoPlayer': '双人对弈时隐藏开局库着法、云库和你的棋谱库。切换到分析即可查看。',
    'shell.notes.hiddenInPlay': '注释和对局信息会在对局结束后或在分析中开放。',
};
