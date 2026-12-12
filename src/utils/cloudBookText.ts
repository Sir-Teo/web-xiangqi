import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import '../i18n/messages/en/utilsTextStartup';
import type { CloudForcedResult } from './cloudBook';

/**
 * The cloud book card's score and forced-result wording, loaded with the card.
 */

const TABLEBASE_NOTE = /\(([WDL])-([A-Z])-(\d{1,5})\)/;

export function readCloudForcedResult(score: number, note = ''): CloudForcedResult | null {
    const solved = TABLEBASE_NOTE.exec(note);
    if (solved) {
        const result = solved[1] === 'W' ? 'win' : solved[1] === 'L' ? 'loss' : 'draw';
        const moves = result === 'draw' || solved[2] !== 'M' ? null : Math.max(1, Math.ceil(Number(solved[3]) / 2));
        return { result, moves, tablebase: true };
    }
    const plies = 30000 - Math.abs(score);
    if (plies < 0 || plies > 1000) return null;
    return { result: score > 0 ? 'win' : 'loss', moves: Math.max(1, Math.ceil(plies / 2)), tablebase: false };
}

/** "Tablebase: Red mates in 5", "Tablebase: draw", "Black mates in 3". */
export function describeCloudForcedResult(forced: CloudForcedResult, sideToMove: 'w' | 'b', t: Translate = englishTranslate): string {
    let result: string;
    if (forced.result === 'draw') {
        result = t('ut.cloud.draw');
    } else {
        const side = t((forced.result === 'win') === (sideToMove === 'w') ? 'side.red' : 'side.black');
        result = forced.moves === null ? t('ut.cloud.wins', { side }) : t('ut.cloud.matesIn', { side, moves: forced.moves });
    }
    return forced.tablebase ? t('ut.cloud.tablebase', { result }) : result;
}

/** Red-positive pawns to one decimal, or "+M5" for a proved mate. */
export function formatCloudBookScore(score: number, sideToMove: 'w' | 'b', note = ''): string {
    const forced = readCloudForcedResult(score, note);
    if (forced && forced.result !== 'draw' && forced.moves !== null) {
        const redWins = (forced.result === 'win') === (sideToMove === 'w');
        return `${redWins ? '+' : '-'}M${forced.moves}`;
    }
    const redPov = sideToMove === 'b' ? -score : score;
    const pawns = redPov / 100;
    // '+0.0' reads as a sign error.
    const text = pawns.toFixed(1);
    if (text === '0.0' || text === '-0.0') return '0.0';
    return `${pawns > 0 ? '+' : ''}${text}`;
}
