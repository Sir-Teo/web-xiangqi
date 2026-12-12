import type { Side } from './xiangqi';

/**
 * Pikafish's own ruling on the position it was last given, from `rulejudge`, a command our
 * patch adds (patches/pikafish-wasm.patch). It runs the engine's `Position::rule_judge`,
 * the same code the search uses: repetition (with perpetual check and chase detection), the
 * 60-move rule and insufficient material. Send `position ... moves ...` first: repetition
 * needs the moves, not only a FEN. A repetition is ruled on its third occurrence.
 *
 *     rulejudge none
 *     rulejudge claim outcome <draw|win|loss> value <cp> reason <reason>
 *
 * `outcome` is for the side to move.
 */
export const ENGINE_RULE_JUDGE_COMMAND = 'rulejudge';

/**
 * - `repetition`: a repetition with no perpetual check or chase, or one where both sides
 *   chase; a draw.
 * - `perpetual-check`: one side checked on every move of the cycle and loses; a draw when
 *   both did.
 * - `perpetual-chase`: one side chased an unprotected piece throughout and loses.
 * - `rule60`: sixty moves each without a capture; a draw, or a loss with no legal move.
 * - `material`: neither side can mate.
 */
export type EngineRuleReason = 'repetition' | 'perpetual-check' | 'perpetual-chase' | 'rule60' | 'material';

export type EngineRuleOutcome = 'draw' | 'win' | 'loss';

export type EngineRuleJudgement =
    | { claim: false }
    | { claim: true; outcome: EngineRuleOutcome; value: number; reason: EngineRuleReason };

const REASONS: readonly EngineRuleReason[] = ['repetition', 'perpetual-check', 'perpetual-chase', 'rule60', 'material'];

/** True for the engine's reply to `rulejudge`, readable or not, so a caller can stop waiting. */
export function isEngineRuleJudgeLine(line: string): boolean {
    return /^rulejudge\b/.test(String(line ?? '').trim());
}

/** The ruling in one `rulejudge` line, or null if the line is not one or cannot be read. */
export function parseEngineRuleJudge(line: string): EngineRuleJudgement | null {
    const text = String(line ?? '').trim();
    if (text === 'rulejudge none') return { claim: false };
    const match = text.match(/^rulejudge claim outcome (draw|win|loss) value (-?\d+) reason ([a-z0-9-]+)$/);
    if (!match) return null;
    const reason = match[3] as EngineRuleReason;
    if (!REASONS.includes(reason)) return null;
    return { claim: true, outcome: match[1] as EngineRuleOutcome, value: Number(match[2]), reason };
}

/** Who a claim makes the winner: a side, `draw`, or null when there is no claim. */
export function engineRuleWinner(judgement: EngineRuleJudgement, sideToMove: Side): Side | 'draw' | null {
    if (!judgement.claim) return null;
    if (judgement.outcome === 'draw') return 'draw';
    const other: Side = sideToMove === 'w' ? 'b' : 'w';
    return judgement.outcome === 'win' ? sideToMove : other;
}
