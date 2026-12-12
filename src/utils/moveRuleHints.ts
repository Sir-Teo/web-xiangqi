import type { MessageKey, Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import '../i18n/messages/en/utilsTextStartup';

/**
 * Player-facing sentences for `validatePieceMove` reasons. A record, not a switch, so the test can
 * assert every reason the rules engine produces has a key.
 */
const MOVE_RULE_HINT_KEYS: Record<string, MessageKey> = {
    'horse leg blocked': 'ut.rule.horseLegBlocked',
    'elephant eye blocked': 'ut.rule.elephantEyeBlocked',
    'cannon capture needs one screen': 'ut.rule.cannonScreen',
    'cannon moves orthogonally': 'ut.rule.cannonStraight',
    'cannon path blocked': 'ut.rule.cannonBlocked',
    'rook moves orthogonally': 'ut.rule.chariotStraight',
    'rook path blocked': 'ut.rule.chariotBlocked',
    'horse moves in an L': 'ut.rule.horseShape',
    'advisor moves 1 diagonally': 'ut.rule.advisorStep',
    'advisor must stay in palace': 'ut.rule.advisorPalace',
    'general moves 1 orthogonally': 'ut.rule.generalStep',
    'general must stay in palace': 'ut.rule.generalPalace',
    'generals cannot face each other': 'ut.rule.generalsFacing',
    'move must change square': 'ut.rule.sameSquare',
    'move leaves general in check': 'ut.rule.leavesCheck',
    'elephant moves 2 diagonally': 'ut.rule.elephantStep',
    'elephant cannot cross river': 'ut.rule.elephantRiver',
    'pawn move is illegal': 'ut.rule.soldier',
    'not your piece': 'ut.rule.notYourPiece',
    'cannot capture your own piece': 'ut.rule.ownPiece',
    'out of bounds': 'ut.rule.offBoard',
    'no piece on source square': 'ut.rule.noPiece',
    'invalid move format': 'ut.rule.unreadable',
};

/** The English sentences, by reason. */
export const MOVE_RULE_HINTS: Record<string, string> = Object.fromEntries(
    Object.entries(MOVE_RULE_HINT_KEYS).map(([reason, key]) => [reason, englishTranslate(key)]),
);

export const UNKNOWN_MOVE_RULE_HINT = englishTranslate('ut.rule.unknown');

export function formatMoveRuleHint(reason?: string, t: Translate = englishTranslate): string {
    if (!reason) return t('ut.rule.unknown');
    const key = Object.prototype.hasOwnProperty.call(MOVE_RULE_HINT_KEYS, reason) ? MOVE_RULE_HINT_KEYS[reason] : undefined;
    if (key) return t(key);
    return `${reason.charAt(0).toUpperCase()}${reason.slice(1)}.`;
}
