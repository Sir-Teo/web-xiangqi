/**
 * Pikafish's ruling on a repeated position (`rulejudge`, `engineRuleJudge.ts`): its words, and
 * what it does to a game in Play. Labelled "Asian rules (approximate)": the engine's rules code
 * follows the Asian rules, but an arbiter can rule a complex chase differently. Loaded the
 * first time a position repeats a third time, with its words.
 */
import '../i18n/messages/en/ruling';
import type { MessageKey, Translate } from '../i18n/core';
import type { GameResult } from '../hooks/useXiangqi';
import { engineRuleWinner, type EngineRuleJudgement } from './engineRuleJudge';
import type { Side } from './xiangqi';

export { ENGINE_RULE_JUDGE_COMMAND, isEngineRuleJudgeLine, parseEngineRuleJudge } from './engineRuleJudge';
export type { EngineRuleJudgement } from './engineRuleJudge';

/** How the game-over dialog says why a ruled game ended. */
export type RulingGameOverReason = 'perpetual-check' | 'perpetual-chase' | 'ruled' | 'repetition' | 'mutual-check' | 'rule60' | 'material';

/** The result a ruling gives the game, or null when there is no claim. */
export function rulingResult(judgement: EngineRuleJudgement, sideToMove: Side): GameResult {
    const winner = engineRuleWinner(judgement, sideToMove);
    if (winner === null) return null;
    return winner === 'draw' ? 'draw' : winner === 'w' ? 'red-wins' : 'black-wins';
}

export function rulingGameOverReason(judgement: EngineRuleJudgement): RulingGameOverReason | null {
    if (!judgement.claim) return null;
    if (judgement.outcome === 'draw') {
        // Both checking is a draw; both chasing is reported as a plain repetition.
        if (judgement.reason === 'perpetual-check') return 'mutual-check';
        if (judgement.reason === 'rule60' || judgement.reason === 'material') return judgement.reason;
        return 'repetition';
    }
    if (judgement.reason === 'perpetual-check' || judgement.reason === 'perpetual-chase') return judgement.reason;
    return 'ruled';
}

function rulingKey(judgement: EngineRuleJudgement, sideToMove: Side): MessageKey {
    if (!judgement.claim) return 'ruling.none';
    const winner = engineRuleWinner(judgement, sideToMove);
    if (winner === 'draw') {
        if (judgement.reason === 'perpetual-check') return 'ruling.drawMutualCheck';
        if (judgement.reason === 'rule60') return 'ruling.drawRule60';
        if (judgement.reason === 'material') return 'ruling.drawMaterial';
        return 'ruling.drawRepetition';
    }
    const redLoses = winner === 'b';
    if (judgement.reason === 'perpetual-check') return redLoses ? 'ruling.redLosesCheck' : 'ruling.blackLosesCheck';
    if (judgement.reason === 'perpetual-chase') return redLoses ? 'ruling.redLosesChase' : 'ruling.blackLosesChase';
    return redLoses ? 'ruling.redLoses' : 'ruling.blackLoses';
}

/** While the engine is asked, or when it could not answer. */
export function rulingStatusText(status: 'checking' | 'unavailable', t: Translate): string {
    return t(status === 'checking' ? 'ruling.checking' : 'ruling.unavailable');
}

/** The ruling in a sentence, for the repetition notice. `sideToMove` is the ruled position's. */
export function rulingText(judgement: EngineRuleJudgement, sideToMove: Side, t: Translate): string {
    return t(rulingKey(judgement, sideToMove));
}

/** What the ruling is and how far to trust it: the notice's tooltip. */
export function rulingAboutText(t: Translate): string {
    return t('ruling.about');
}
