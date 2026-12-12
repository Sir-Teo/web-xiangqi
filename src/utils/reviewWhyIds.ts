import type { ReviewStanding } from './reviewLabels';

/** The stored shape of a review's reason (`reviewWhy.ts` builds it), for reading saved games. */
export type ReviewWhyId = 'misses-mate' | 'allows-mate' | 'loses-piece' | 'drops-standing' | 'gives-up-chances';
export const REVIEW_WHY_IDS: readonly ReviewWhyId[] = ['misses-mate', 'allows-mate', 'loses-piece', 'drops-standing', 'gives-up-chances'];

export type ReviewWhyPiece = 'r' | 'n' | 'c' | 'a' | 'b' | 'p';
export const REVIEW_WHY_PIECES: readonly ReviewWhyPiece[] = ['r', 'n', 'c', 'a', 'b', 'p'];

export interface ReviewWhyParams {
    /** The engine's move from the position before, as UCI. */
    best: string;
    mate?: number;
    piece?: ReviewWhyPiece;
    from?: ReviewStanding;
    to?: ReviewStanding;
    /** Winning chances given up, rounded. */
    points?: number;
}

export interface ReviewWhy {
    id: ReviewWhyId;
    params: ReviewWhyParams;
}
