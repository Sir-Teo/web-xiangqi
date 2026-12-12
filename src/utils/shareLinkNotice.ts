import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import { formatMoveRuleHint } from './moveRuleHints';
import { setupProblemText, type SetupProblem } from './positionSetup';
import '../i18n/messages/en/utilsTextStartup';
import '../i18n/messages/en/utilsText';

/** Why a shared link did not load, as a sentence the recipient can act on. */
export type ShareLinkFailure =
    /** More text than the importer will read at all. */
    | { kind: 'too-long' }
    /** Inside the text ceiling, past the move ceiling. */
    | { kind: 'too-many-moves' }
    | { kind: 'unreadable-move'; token?: string }
    | { kind: 'bad-start-position'; problem?: SetupProblem }
    | { kind: 'illegal-move'; moveNumber: number; reason?: string }
    /** The main line loaded; the variations did not. */
    | { kind: 'variations' }
    | { kind: 'variations-only' }
    /** The requested occurrence of a repeated move is not in this study. */
    | { kind: 'study-location' };

export const SHARE_LINK_FAILED_HEADLINE = englishTranslate('ut.share.linkHeadline');
export const SHARE_VARIATIONS_FAILED_HEADLINE = englishTranslate('ut.share.variationsHeadline');

export function shareLinkHeadline(failure: ShareLinkFailure, t: Translate = englishTranslate): string {
    return t(failure.kind === 'variations' ? 'ut.share.variationsHeadline' : 'ut.share.linkHeadline');
}

export function describeShareLinkFailure(failure: ShareLinkFailure, t: Translate = englishTranslate): string {
    switch (failure.kind) {
        case 'too-long':
            return t('ut.share.tooLong');
        case 'too-many-moves':
            return t('ut.share.tooManyMoves');
        case 'unreadable-move':
            return failure.token
                ? t('ut.share.unreadableToken', { token: failure.token })
                : t('ut.share.unreadable');
        case 'bad-start-position':
            return failure.problem
                ? t('ut.share.badStartReason', { reason: setupProblemText(failure.problem, t) })
                : t('ut.share.badStart');
        case 'illegal-move': {
            // `moveNumber` is a 1-based ply.
            const ply = Math.max(1, Math.trunc(failure.moveNumber));
            return t(ply % 2 === 1 ? 'ut.share.illegalRed' : 'ut.share.illegalBlack', {
                move: Math.ceil(ply / 2),
                hint: formatMoveRuleHint(failure.reason, t),
            });
        }
        case 'variations':
            return t('ut.share.variations');
        case 'variations-only':
            return t('ut.share.variationsOnly');
        case 'study-location':
            return t('ut.share.studyLocation');
    }
}
