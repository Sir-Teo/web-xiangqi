/** The Train tab's one-button practice: mistakes due, opening lines due, then the daily puzzle. */
export interface TodayWork { mistakes: number; openings: number; dailyDone: boolean }
/** How far this sitting has got. */
export interface TodayProgress { askedMistakes: boolean; lines: number }
export type TodayStep = 'mistakes' | 'opening' | 'puzzle';

export const TODAY_START: TodayProgress = { askedMistakes: false, lines: 0 };
/** Opening lines asked in one sitting, at most. */
export const TODAY_OPENING_LINES = 3;

/** What to ask next, or null when today's practice is done. Mistakes are one sitting, however many are due. */
export function nextTodayStep(work: TodayWork, progress: TodayProgress = TODAY_START): TodayStep | null {
    if (work.mistakes > 0 && !progress.askedMistakes) return 'mistakes';
    if (work.openings > 0 && progress.lines < TODAY_OPENING_LINES) return 'opening';
    return work.dailyDone ? null : 'puzzle';
}
