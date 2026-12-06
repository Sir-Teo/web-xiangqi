import { formatMoveRuleHint } from './moveRuleHints';

/** Why a shared link did not load, as a sentence the recipient can act on. */
export type ShareLinkFailure =
    /** More text than the importer will read at all. */
    | { kind: 'too-long' }
    /** Inside the text ceiling, past the move ceiling. */
    | { kind: 'too-many-moves' }
    | { kind: 'unreadable-move'; token?: string }
    /** `reason` is `describeFenProblem`'s sentence. */
    | { kind: 'bad-start-position'; reason?: string }
    | { kind: 'illegal-move'; moveNumber: number; reason?: string }
    /** The main line loaded; the variations did not. */
    | { kind: 'variations' }
    | { kind: 'variations-only' }
    /** The requested occurrence of a repeated move is not in this study. */
    | { kind: 'study-location' };

export const SHARE_LINK_FAILED_HEADLINE = 'Shared link not loaded';
export const SHARE_VARIATIONS_FAILED_HEADLINE = 'Shared variations not loaded';

export function shareLinkHeadline(failure: ShareLinkFailure): string {
    return failure.kind === 'variations' ? SHARE_VARIATIONS_FAILED_HEADLINE : SHARE_LINK_FAILED_HEADLINE;
}

/** `moveNumber` is a 1-based ply. */
function moveOrdinal(moveNumber: number): string {
    const ply = Math.max(1, Math.trunc(moveNumber));
    const fullMove = Math.ceil(ply / 2);
    return ply % 2 === 1 ? `move ${fullMove} for Red` : `move ${fullMove} for Black`;
}

export function describeShareLinkFailure(failure: ShareLinkFailure): string {
    switch (failure.kind) {
        case 'too-long':
            return 'The link carries more moves than this app will read. Nothing was loaded.';
        case 'too-many-moves':
            return 'The link carries more moves than one game can hold. Nothing was loaded.';
        case 'unreadable-move':
            return failure.token
                ? `The move list reads "${failure.token}", which is not a move. A link cut short in transit looks like this — ask for it again.`
                : 'The move list contains something that is not a move. A link cut short in transit looks like this — ask for it again.';
        case 'bad-start-position':
            return failure.reason
                ? `The starting position in the link is not one a game could reach. ${failure.reason}`
                : 'The starting position in the link is not one a game could reach.';
        case 'illegal-move':
            return `The moves stop being playable at ${moveOrdinal(failure.moveNumber)}. ` +
                `${formatMoveRuleHint(failure.reason)}`;
        case 'variations':
            return 'The main line loaded. The variations in the link did not match it, so they were left out.';
        case 'variations-only':
            return 'The link carried variations and no main line, and they could not be read. A link cut short in transit looks like this — ask for it again.';
        case 'study-location':
            return 'The selected variation could not be identified. Nothing was loaded. Ask the sender to copy the link again.';
    }
}
