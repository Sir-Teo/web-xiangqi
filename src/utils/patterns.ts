/** What the reader's own reviewed games have in common: how well they play by side, phase and opening, and how they go wrong. */
import { mistakeCardId } from './mistakeQueue';
import { getMovePhaseForRecord, plyOffsetFromRootFen, type GamePhase } from './gamePhase';
import { playedSideOf } from './playerSide';
import { getMoveAccuracyForWinPercentLoss, isFiniteNumber } from './review';
import { REVIEW_WHY_IDS, type ReviewWhyId } from './reviewWhyIds';
import type { SavedGame } from './savedGameFormat';
import { boardToFen, cloneBoardState, parseFenBoard, START_POSITION_FEN, validateMoveStr, type BoardState, type Side } from './xiangqi';

export interface AccuracyGroup { accuracy: number; moves: number; games: number }
export interface OpeningPattern extends AccuracyGroup {
    /** The stored English name; see `openingName`. */
    name: string;
    wins: number;
    losses: number;
    draws: number;
}
export interface MistakePattern {
    kind: ReviewWhyId;
    count: number;
    /** The saved-mistake cards for these moves (`mistakeCardId`), whether or not they are still in the queue. */
    cardIds: string[];
}
export interface PlayPatterns {
    /** Reviewed games whose side is known. */
    games: number;
    /** Reviewed games left out because the reader's side is not known. */
    unknownSide: number;
    overall: AccuracyGroup | null;
    sides: Partial<Record<'red' | 'black', AccuracyGroup>>;
    phases: Partial<Record<GamePhase, AccuracyGroup>>;
    /** The phase played worst, when there is enough to compare. */
    weakestPhase: GamePhase | null;
    /** Most played first. */
    openings: OpeningPattern[];
    /** Commonest first. */
    mistakes: MistakePattern[];
}

/** Moves a phase needs before it can be called the weakest. */
export const MIN_PHASE_MOVES = 20;
/** Points of accuracy the weakest phase must trail the next by. */
const MIN_PHASE_GAP = 2;

class Tally {
    private sum = 0;
    private moves = 0;
    private readonly games = new Set<string>();
    add(game: string, accuracy: number) { this.sum += accuracy; this.moves += 1; this.games.add(game); }
    result(): AccuracyGroup | undefined {
        return this.moves ? { accuracy: Math.round(this.sum / this.moves), moves: this.moves, games: this.games.size } : undefined;
    }
}

export function findPatterns(games: readonly SavedGame[], names: readonly string[]): PlayPatterns {
    const overall = new Tally();
    const sides = { red: new Tally(), black: new Tally() };
    const phases: Record<GamePhase, Tally> = { opening: new Tally(), middleGame: new Tally(), endgame: new Tally() };
    const openings = new Map<string, { tally: Tally; wins: number; losses: number; draws: number }>();
    const mistakes = new Map<ReviewWhyId, Set<string>>();
    let counted = 0;
    let unknownSide = 0;

    for (const game of games) {
        const review = game.review;
        if (!review?.annotations.length) continue;
        const mine = playedSideOf(game.metadata, game.gameMode, names);
        if (mine === null) unknownSide += 1;
        if (mine !== 'red' && mine !== 'black') continue;
        const rootFen = game.startFen || START_POSITION_FEN;
        let board: BoardState;
        try { board = parseFenBoard(rootFen); } catch { continue; }
        counted += 1;
        let turn: Side = rootFen.split(' ')[1] === 'b' ? 'b' : 'w';
        const offset = plyOffsetFromRootFen(rootFen);
        const lossByMove = new Map(review.annotations.map((note) => [note.moveIndex, note.winPercentLoss]));
        const momentByMove = new Map(review.summary.keyMoments.map((moment) => [moment.moveIndex, moment]));
        const opening = game.opening ? openings.get(game.opening) ?? { tally: new Tally(), wins: 0, losses: 0, draws: 0 } : null;
        for (const [moveIndex, uci] of game.moves.entries()) {
            const checked = validateMoveStr(uci, board, turn);
            if (!checked.ok || !checked.mv) break;
            const { fromFile, fromRank, toFile, toRank } = checked.mv;
            const before = board;
            const captured = before[toRank][toFile];
            board = cloneBoardState(before);
            board[toRank][toFile] = board[fromRank][fromFile];
            board[fromRank][fromFile] = '';
            const side = turn === 'w' ? 'red' : 'black';
            turn = turn === 'w' ? 'b' : 'w';
            if (side !== mine) continue;
            const loss = lossByMove.get(moveIndex);
            if (isFiniteNumber(loss)) {
                const accuracy = getMoveAccuracyForWinPercentLoss(loss);
                const phase = getMovePhaseForRecord({ board, captured }, moveIndex + 1 + offset);
                for (const tally of [overall, sides[mine], phases[phase], opening?.tally]) tally?.add(game.id, accuracy);
            }
            const moment = momentByMove.get(moveIndex);
            if (!moment?.why || !moment.bestMove || moment.quality === 'inaccuracy') continue;
            const cards = mistakes.get(moment.why.id) ?? new Set<string>();
            cards.add(mistakeCardId(boardToFen(before, side === 'red' ? 'w' : 'b'), moment.bestMove));
            mistakes.set(moment.why.id, cards);
        }
        if (opening && game.opening) {
            if (game.result === 'draw') opening.draws += 1;
            else if (game.result === 'red' || game.result === 'black') opening[game.result === mine ? 'wins' : 'losses'] += 1;
            openings.set(game.opening, opening);
        }
    }

    const phaseResults: PlayPatterns['phases'] = {};
    for (const phase of ['opening', 'middleGame', 'endgame'] as const) {
        const result = phases[phase].result();
        if (result) phaseResults[phase] = result;
    }
    const ranked = (Object.entries(phaseResults) as Array<[GamePhase, AccuracyGroup]>)
        .filter(([, group]) => group.moves >= MIN_PHASE_MOVES)
        .sort(([, a], [, b]) => a.accuracy - b.accuracy);
    return {
        games: counted,
        unknownSide,
        overall: overall.result() ?? null,
        sides: { red: sides.red.result(), black: sides.black.result() },
        phases: phaseResults,
        weakestPhase: ranked.length > 1 && ranked[1][1].accuracy - ranked[0][1].accuracy >= MIN_PHASE_GAP ? ranked[0][0] : null,
        openings: [...openings].flatMap(([name, { tally, ...scores }]) => {
            const result = tally.result();
            return result ? [{ name, ...result, ...scores }] : [];
        }).sort((a, b) => b.games - a.games || b.moves - a.moves),
        mistakes: REVIEW_WHY_IDS.flatMap((kind) => {
            const cards = mistakes.get(kind);
            return cards ? [{ kind, count: cards.size, cardIds: [...cards] }] : [];
        }).sort((a, b) => b.count - a.count),
    };
}
