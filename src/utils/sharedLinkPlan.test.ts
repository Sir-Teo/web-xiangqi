import { describe, expect, it } from 'vitest';
import { planSharedLink, sharedLinkNotice } from './sharedLinkPlan';
import { mayHoldSharedGame } from './shareUrl';
import { englishTranslate } from '../i18n/english';

const plan = (query: string) => planSharedLink(new URLSearchParams(query));

describe('mayHoldSharedGame', () => {
    it('reads the query and the share fragment', () => {
        expect(mayHoldSharedGame({ search: '', hash: '' })).toBe(false);
        expect(mayHoldSharedGame({ search: '?lang=vi', hash: '' })).toBe(false);
        expect(mayHoldSharedGame({ search: '?moves=h2e2', hash: '' })).toBe(true);
        expect(mayHoldSharedGame({ search: '', hash: '#share=1&tree=abc' })).toBe(true);
    });
});

describe('planSharedLink', () => {
    it('opens nothing for a link without a game', () => {
        expect(plan('mode=PvP')).toEqual({ kind: 'none' });
    });

    it('opens a line in its mode, defaulting to two players', () => {
        const opened = plan('moves=h2e2+h9g7&mode=PvAI-Black');
        expect(opened).toMatchObject({ kind: 'open', mode: 'PvAI-Black', moves: ['h2e2', 'h9g7'] });
        expect(plan('moves=h2e2&mode=nonsense')).toMatchObject({ kind: 'open', mode: 'PvP' });
    });

    it('refuses a damaged move list and names the token', () => {
        const refused = plan('moves=h2e2+zz99');
        expect(refused).toMatchObject({ kind: 'refuse', failure: { kind: 'unreadable-move', token: 'zz99' } });
    });

    it('refuses a move the rules do not allow, with its number', () => {
        expect(plan('moves=h2e2+h2e2')).toMatchObject({ kind: 'refuse', failure: { kind: 'illegal-move', moveNumber: 2 } });
    });

    it('opens the main line but reports variations it could not read', () => {
        expect(plan('moves=h2e2&tree=not-a-tree')).toMatchObject({ kind: 'open', moves: ['h2e2'], failure: { kind: 'variations' } });
    });

    it('opens a position alone', () => {
        const fen = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
        expect(plan(`fen=${encodeURIComponent(fen)}`)).toMatchObject({ kind: 'open', fen, moves: [] });
    });

    it('words the notice for the reader', () => {
        expect(sharedLinkNotice({ kind: 'variations' }, englishTranslate)).toEqual({
            tone: 'warning',
            text: 'Shared variations not loaded',
            detail: 'The main line loaded. The variations in the link did not match it, so they were left out.',
        });
    });
});
