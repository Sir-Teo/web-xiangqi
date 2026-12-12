/**
 * Every string the puzzle section and runner show, in one place for translation (to move into
 * src/i18n with the rest of the app).
 */
import type { PuzzleFilter } from '../../utils/puzzles';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** 'Dec 11' for a local 'YYYY-MM-DD'. */
export function formatPuzzleDay(dateKey: string): string {
    const [y, m, d] = dateKey.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en', { month: 'short', day: 'numeric' });
}

export const PUZZLE_TEXT = {
    heading: 'Puzzles',
    intro: 'Find the one move that wins. Each puzzle was checked by the engine: every move you play is the only good one.',
    loading: 'Loading puzzles…',
    loadFailed: 'Puzzles could not be loaded. Reload to try again.',
    dailyHeading: (dateKey: string) => `Daily puzzle · ${formatPuzzleDay(dateKey)}`,
    dailySolved: 'Solved today',
    dailyRevealed: 'Solution shown today; tomorrow brings a new one.',
    dailyPending: 'A new puzzle each day, the same for everyone.',
    solveDaily: 'Solve',
    replayDaily: 'Play again',
    streak: (n: number) => (n === 0 ? 'No streak yet' : `Streak: ${plural(n, 'day', 'days')}`),
    bestStreak: (n: number) => `best ${n}`,
    stats: (solved: number, total: number, clean: number) => `Solved ${solved} of ${total} · ${clean} on the first try`,
    practiceLabel: 'Theme',
    filters: {
        all: 'All themes',
        mateInOne: 'Mate in 1',
        longerMate: 'Mate in 2 or more',
        winMaterial: 'Win material',
        endgame: 'Endgames',
    } satisfies Record<PuzzleFilter, string>,
    nextPuzzle: 'Next puzzle',
    noneLeft: 'No puzzles match this theme.',
    summary: (side: 'red' | 'black', mateIn: number | null, rating: number) =>
        `${side === 'red' ? 'Red' : 'Black'} to move · ${mateIn ? `mate in ${mateIn}` : 'win material'} · rated ~${rating}`,

    // Runner
    kickerDaily: (dateKey: string) => `Daily puzzle · ${formatPuzzleDay(dateKey)}`,
    kicker: (rating: number) => `Puzzle · rated ~${rating}`,
    ask: (side: 'red' | 'black', mateIn: number | null) =>
        `${side === 'red' ? 'Red' : 'Black'} to move: ${mateIn ? `mate in ${mateIn}` : 'win material'}.`,
    askDetail: 'Play the move on the board.',
    keepGoing: 'Correct. Keep going.',
    replied: (move: string) => `The reply was ${move}. Your move.`,
    replying: 'Correct…',
    wrong: (move: string) => `${move} is not it. Try again.`,
    wrongDetail: 'The board goes back to the puzzle position.',
    hint: (piece: string, prefix: string) => `Hint: move the ${piece} (${prefix}…).`,
    solved: 'Solved!',
    solvedClean: 'Solved on the first try.',
    solvedSlips: (slips: number, hinted: boolean) =>
        [slips > 0 ? `${plural(slips, 'wrong move', 'wrong moves')}` : '', hinted ? 'with a hint' : ''].filter(Boolean).join(', ') + '.',
    streakNow: (n: number) => `Daily streak: ${plural(n, 'day', 'days')}.`,
    revealed: 'Solution shown.',
    revealedDetail: 'Play it through, or try another puzzle.',
    offLine: 'The board has left the puzzle.',
    offLineDetail: 'Go back to carry on.',
    unplayable: 'This puzzle could not be played here.',
    hintButton: 'Hint',
    showSolution: 'Show solution',
    backToPuzzle: 'Back to puzzle',
    retry: 'Try again',
    next: 'Next puzzle',
    close: 'Close',
    closeLabel: 'Close the puzzle',
    pieces: {
        R: 'chariot', N: 'horse', C: 'cannon', A: 'advisor', B: 'elephant', K: 'general', P: 'soldier',
    } as Record<string, string>,
} as const;
