import type { HumanMovesReply, HumanMovesRequest } from '../workers/humanMoves.worker';
import type { AiStrength } from './aiOpponent';
import { HUMAN_LEVELS, humanMoveIndex, humanPosition, legalUciMoves, type HumanLevel } from './humanOpponent';
import type { BoardState, Side } from './xiangqi';

/** Asks the human move network, in its worker, how likely each legal move is to be a person's. */
const TIMEOUT_MS = 15_000;

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, (reply: HumanMovesReply | null) => void>();

function stop() {
    worker?.terminate();
    worker = null;
    for (const settle of [...waiting.values()]) settle(null);
}

function start(): Worker {
    const started = new Worker(new URL('../workers/humanMoves.worker.ts', import.meta.url), { type: 'module' });
    started.onmessage = ({ data }: MessageEvent<HumanMovesReply>) => waiting.get(data.id)?.(data);
    started.onerror = (event) => { event.preventDefault(); if (worker === started) stop(); };
    return started;
}

/** Null when the network could not be loaded or did not answer in time. */
export async function humanMoveLikelihoods(board: BoardState, side: Side, lastMove: string | null, master: number): Promise<Map<string, number> | null> {
    const moves = legalUciMoves(board, side);
    if (!moves.length) return new Map();
    const id = nextId++;
    const reply = await new Promise<HumanMovesReply | null>((resolve) => {
        const timer = setTimeout(stop, TIMEOUT_MS);
        waiting.set(id, (answer) => { clearTimeout(timer); waiting.delete(id); resolve(answer); });
        try {
            (worker ??= start()).postMessage({
                id, position: humanPosition(board, side, lastMove, master), moves: moves.map((move) => humanMoveIndex(move, side)),
            } satisfies HumanMovesRequest);
        } catch { stop(); }
    });
    return reply && 'probabilities' in reply ? new Map(moves.map((move, index) => [move, reply.probabilities[index]])) : null;
}

export interface HumanAnswer { level: HumanLevel; likelihoods: Map<string, number> }

/** `position` is the engine's position command, whose last word is the last move if there was one. */
export async function askHuman(strength: AiStrength, position: string, board: BoardState, side: Side): Promise<HumanAnswer | null> {
    if (strength === 6) return null;
    const level = HUMAN_LEVELS[strength];
    const last = position.includes(' moves ') ? position.trim().split(' ').pop()! : null;
    const likelihoods = await humanMoveLikelihoods(board, side, last, level.master);
    return likelihoods?.size ? { level, likelihoods } : null;
}
