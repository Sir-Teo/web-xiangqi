/**
 * Labels for a game's shape ("Comeback", "Wire-to-wire") from review evaluations, read in winning
 * chances so they agree with the review's scoring.
 */

import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import { getWinningChancePercent } from './review';
import '../i18n/messages/en/utilsTextStartup';

export type NarrativeTagTone = 'good' | 'bad' | 'neutral';

export interface NarrativeTag {
    id: string;
    label: string;
    tone: NarrativeTagTone;
    title: string;
}

export type NarrativeGameResult = 'red-wins' | 'black-wins' | 'draw' | null;

/** The eventual winner dipped to or below this win percentage. */
const COMEBACK_LOW = 30;
/** The eventual loser reached or passed this win percentage. */
const MISSED_WIN_HIGH = 85;
/** The winner never crossed below this after the opening. */
const WIRE_LEVEL = 50;
/** A decisive game that never strayed further than this from even. */
const TIGHT_BAND = 15;
/** Minimum evaluated moves. */
const MIN_POINTS = 6;

export function narrativeTags(
    evalScores: Array<number | undefined>,
    result: NarrativeGameResult,
    t: Translate = englishTranslate,
): NarrativeTag[] {
    // Carry the last evaluation forward so a gap doesn't read as a swing to even.
    const series: number[] = [];
    let previous = 0;
    for (const score of evalScores) {
        if (typeof score === 'number' && Number.isFinite(score)) previous = score;
        series.push(getWinningChancePercent(previous, 'red'));
    }
    if (series.length < MIN_POINTS) return [];

    const finalRed = series[series.length - 1];
    // An unfinished game borrows a winner only from a decisive final reading.
    const winner: NarrativeGameResult = result
        ?? (finalRed >= MISSED_WIN_HIGH ? 'red-wins' : finalRed <= 100 - MISSED_WIN_HIGH ? 'black-wins' : null);
    if (winner === null) return [];

    // The opening is noisy, so judge swings from a fifth of the way in.
    const start = Math.min(series.length - 1, Math.max(2, Math.floor(series.length * 0.2)));
    const midGame = series.slice(start);
    const minRed = Math.min(...midGame);
    const maxRed = Math.max(...midGame);

    if (winner === 'draw') {
        const tags: NarrativeTag[] = [
            { id: 'draw', label: t('ut.narrative.draw'), tone: 'neutral', title: t('ut.narrative.drawTitle') },
        ];
        const best = Math.max(maxRed, 100 - minRed);
        if (best >= MISSED_WIN_HIGH) {
            tags.push({
                id: 'missedWin',
                label: t('ut.narrative.missedWin'),
                tone: 'bad',
                title: t('ut.narrative.missedWinDrewTitle', { side: t(maxRed >= 100 - minRed ? 'side.red' : 'side.black') }),
            });
        }
        return tags;
    }

    const redWon = winner === 'red-wins';
    const winnerName = t(redWon ? 'side.red' : 'side.black');
    const loserName = t(redWon ? 'side.black' : 'side.red');
    const winnerLowest = redWon ? minRed : 100 - maxRed;
    const loserHighest = redWon ? 100 - minRed : maxRed;

    const tags: NarrativeTag[] = [];

    if (winnerLowest <= COMEBACK_LOW) {
        tags.push({
            id: 'comeback',
            label: t('ut.narrative.comeback'),
            tone: 'good',
            title: t('ut.narrative.comebackTitle', { side: winnerName }),
        });
    } else if (winnerLowest >= WIRE_LEVEL) {
        tags.push({
            id: 'wire',
            label: t('ut.narrative.wire'),
            tone: 'neutral',
            title: t('ut.narrative.wireTitle', { side: winnerName }),
        });
    }

    if (loserHighest >= MISSED_WIN_HIGH) {
        tags.push({
            id: 'missedWin',
            label: t('ut.narrative.missedWin'),
            tone: 'bad',
            title: t('ut.narrative.missedWinLostTitle', { side: loserName }),
        });
    }

    if (tags.length === 0) {
        const widest = Math.max(Math.abs(maxRed - 50), Math.abs(50 - minRed));
        if (widest <= TIGHT_BAND) {
            tags.push({
                id: 'tight',
                label: t('ut.narrative.tight'),
                tone: 'neutral',
                title: t('ut.narrative.tightTitle', { side: winnerName }),
            });
        }
    }

    return tags;
}

export function narrativeTagToneClass(tone: NarrativeTagTone): string {
    switch (tone) {
        case 'good':
            return 'review-narrative review-narrative--good';
        case 'bad':
            return 'review-narrative review-narrative--bad';
        default:
            return 'review-narrative';
    }
}
