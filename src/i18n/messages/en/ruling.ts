import { registerEnglish } from '../../englishRegistry';

/**
 * Pikafish's ruling on a repeated position (`utils/engineRuling.ts`), labelled "Asian rules
 * (approximate)". It loads with the ruling, the first time a position repeats a third time.
 */
export const ruling = {
    'ruling.checking': 'Asian rules (approximate): the engine is ruling on this repetition…',
    'ruling.unavailable': 'Asian rules (approximate): the engine could not rule on this repetition.',
    'ruling.none': 'Asian rules (approximate): the engine finds nothing to rule on yet.',
    'ruling.redLosesCheck': 'Asian rules (approximate): Red loses for perpetual check.',
    'ruling.blackLosesCheck': 'Asian rules (approximate): Black loses for perpetual check.',
    'ruling.redLosesChase': 'Asian rules (approximate): Red loses for perpetual chase.',
    'ruling.blackLosesChase': 'Asian rules (approximate): Black loses for perpetual chase.',
    'ruling.redLoses': 'Asian rules (approximate): Red loses.',
    'ruling.blackLoses': 'Asian rules (approximate): Black loses.',
    'ruling.drawRepetition': 'Asian rules (approximate): a draw by repetition.',
    'ruling.drawMutualCheck': 'Asian rules (approximate): both sides checked perpetually, so a draw.',
    'ruling.drawRule60': 'Asian rules (approximate): a draw, sixty moves without a capture.',
    'ruling.drawMaterial': 'Asian rules (approximate): a draw, as neither side can mate.',
    'ruling.about': "Pikafish's own rules code rules on the moves played, on this device. It follows the Asian rules approximately: an arbiter can rule a complex chase differently.",
} as const;

registerEnglish(ruling);
