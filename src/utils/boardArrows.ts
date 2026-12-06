import { uciToSquare } from './xiangqi';
import type { AssistMode } from './preferences';

export type BoardSquare = { file: number; rank: number };

export type BoardArrowKind = 'last' | 'engine' | 'engine-focus' | 'book' | 'threat' | 'user';

export type BoardArrow = {
    from: BoardSquare;
    to: BoardSquare;
    color: string;
    kind?: BoardArrowKind;
    opacity?: number;
    strokeWidth?: number;
};

/**
 * All arrow styles together so they stay legible against each other: last move wide and
 * dim, the asked-for arrow (threat, hint, spotlight) widest and brightest.
 */
const STYLE = {
    last: { opacity: 0.82, strokeWidth: 5 },
    threat: { color: '#f43f5e', opacity: 0.92, strokeWidth: 6 },
    focus: { color: '#38bdf8', opacity: 0.95, strokeWidth: 7 },
    bookFirst: { color: '#f59e0b', opacity: 0.72, strokeWidth: 4.5 },
    bookRest: { color: '#fbbf24', opacity: 0.48, strokeWidth: 3.25 },
    engineBest: { color: '#10b981', opacity: 0.88, strokeWidth: 6 },
    engineAlt: { color: '#6ee7b7', opacity: 0.55, strokeWidth: 3.5 },
} as const;

/** How many book suggestions get an arrow. */
const BOOK_ARROW_LIMIT: Record<AssistMode, number> = { coach: 2, pro: 3 };

/** The engine alternatives drawn beside the best move, by line index. */
const ALTERNATIVE_LINE_INDEXES = [1, 2] as const;

export type PvLineLike = { moves: readonly string[] };

export type BoardArrowInput = {
    /** The reader's master switch. Off means an empty board, their own arrows included. */
    showArrows: boolean;
    lastMove: { from: BoardSquare; to: BoardSquare; color: string } | null;
    threatMove: string | null;
    hintMove: string | null;
    /** A drill question is on screen and waiting for an answer. */
    drillAsking: boolean;
    engineEnabled: boolean;
    analysisPvLines: readonly PvLineLike[];
    /** The line the reader has singled out, or null. */
    spotlightPvIndex: number | null;
    spotlightPvLine: PvLineLike | null;
    openingCandidates: readonly { move: string }[];
    assistMode: AssistMode;
    userArrows: readonly BoardArrow[];
};

function arrowForUci(uci: string, style: { color: string; opacity: number; strokeWidth: number }, kind: BoardArrowKind): BoardArrow | null {
    const from = uciToSquare(uci.substring(0, 2));
    const to = uciToSquare(uci.substring(2, 4));
    if (!from || !to) return null;
    return { from, to, color: style.color, kind, opacity: style.opacity, strokeWidth: style.strokeWidth };
}

/**
 * Which arrows belong on the board right now. Later arrows paint over earlier ones.
 * `showArrows` off clears everything, user arrows included; while a drill is asking,
 * engine and book arrows are withheld.
 */
export function buildBoardArrows(input: BoardArrowInput): BoardArrow[] {
    if (!input.showArrows) return [];
    const result: BoardArrow[] = [];

    if (input.lastMove) {
        result.push({ ...input.lastMove, kind: 'last', ...STYLE.last });
    }
    if (input.threatMove) {
        const arrow = arrowForUci(input.threatMove, STYLE.threat, 'threat');
        if (arrow) result.push(arrow);
    }
    if (input.hintMove) {
        const arrow = arrowForUci(input.hintMove, STYLE.focus, 'engine-focus');
        if (arrow) result.push(arrow);
    }

    if (input.drillAsking) return [...result, ...input.userArrows];

    const lines = input.engineEnabled ? input.analysisPvLines : [];
    const hasEngineMoveArrows = lines.some((pv) => pv.moves[0]);

    // The book only speaks when there is no engine line or hint, so suggestions never compete.
    if (!hasEngineMoveArrows && !input.hintMove) {
        input.openingCandidates.slice(0, BOOK_ARROW_LIMIT[input.assistMode]).forEach((candidate, index) => {
            const arrow = arrowForUci(candidate.move, index === 0 ? STYLE.bookFirst : STYLE.bookRest, 'book');
            if (arrow) result.push(arrow);
        });
    }

    // A spotlit line is drawn last in its own colour, so its index is skipped here.
    if (input.spotlightPvIndex !== 0 && lines[0]?.moves[0]) {
        const arrow = arrowForUci(lines[0].moves[0], STYLE.engineBest, 'engine');
        if (arrow) result.push(arrow);
    }
    for (const index of ALTERNATIVE_LINE_INDEXES) {
        if (input.spotlightPvIndex === index) continue;
        const uci = lines[index]?.moves[0];
        if (!uci) continue;
        const arrow = arrowForUci(uci, STYLE.engineAlt, 'engine');
        if (arrow) result.push(arrow);
    }
    if (input.engineEnabled && input.spotlightPvLine?.moves[0]) {
        const arrow = arrowForUci(input.spotlightPvLine.moves[0], STYLE.focus, 'engine-focus');
        if (arrow) result.push(arrow);
    }

    return [...result, ...input.userArrows];
}

/**
 * A per-board, one-result cache keyed on the complete drawing data, so score or PV-tail
 * changes that move no arrow do not re-render the board.
 */
export function createBoardArrowSelector() {
    let previousKey: string | undefined;
    let previous: BoardArrow[] = [];
    return (input: BoardArrowInput): BoardArrow[] => {
        const next = buildBoardArrows(input);
        const key = JSON.stringify(next);
        if (key !== previousKey) { previousKey = key; previous = next; }
        return previous;
    };
}
