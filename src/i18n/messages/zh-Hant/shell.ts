import type { AreaTranslation } from '../../core';
import type { shell as source } from '../en/shell';

export const shell: AreaTranslation<typeof source> = {
    'shell.clock.label': '{side}計時',
    'shell.clock.player': '{side} · {player}',
    'shell.clock.outOfTime': '超時',
    'shell.book.hiddenInTwoPlayer': '雙人對弈時隱藏開局庫著法、雲庫和你的棋譜庫。切換到分析即可查看。',
    'shell.notes.hiddenInPlay': '註釋和對局資訊會在對局結束後或在分析中開放。',
};
