/**
 * Player-facing sentences for `validatePieceMove` reasons. A record, not a switch, so the test can
 * assert every reason the rules engine produces has a key.
 */
export const MOVE_RULE_HINTS: Record<string, string> = {
    'horse leg blocked':
        'Horse leg is blocked.',
    'elephant eye blocked':
        'Elephant eye is blocked.',
    'cannon capture needs one screen':
        'Cannon captures need exactly one screen.',
    'cannon moves orthogonally':
        'Cannon moves in straight lines.',
    'cannon path blocked':
        'Cannon path is blocked.',
    'rook moves orthogonally':
        'Chariot moves in straight lines.',
    'rook path blocked':
        'Chariot path is blocked.',
    'horse moves in an L':
        'Horse moves one point straight, then one point diagonal.',
    'advisor moves 1 diagonally':
        'Advisor moves one point diagonally inside the palace.',
    'advisor must stay in palace':
        'Advisor must stay inside the palace.',
    'general moves 1 orthogonally':
        'General moves one point orthogonally inside the palace.',
    'general must stay in palace':
        'General must stay inside the palace.',
    'generals cannot face each other':
        'Generals cannot face each other.',
    'move must change square':
        'Choose a different destination square.',
    'move leaves general in check':
        'That leaves your general in check.',
    'elephant moves 2 diagonally':
        'Elephant moves two points diagonally.',
    'elephant cannot cross river':
        'Elephant cannot cross the river.',
    'pawn move is illegal':
        'Soldiers move forward, then sideways after crossing the river.',
    'not your piece':
        'Move the side whose turn it is.',
    'cannot capture your own piece':
        'Choose an empty square or an opposing piece.',
    'out of bounds':
        'That square is off the board.',
    'no piece on source square':
        'There is no piece on that square.',
    'invalid move format':
        'That move could not be read.',
};

export const UNKNOWN_MOVE_RULE_HINT = 'That move is not legal in this position.';

export function formatMoveRuleHint(reason?: string): string {
    if (!reason) return UNKNOWN_MOVE_RULE_HINT;
    const hint = MOVE_RULE_HINTS[reason];
    if (hint) return hint;
    return `${reason.charAt(0).toUpperCase()}${reason.slice(1)}.`;
}
