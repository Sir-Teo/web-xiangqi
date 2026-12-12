import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import type { SavedGame } from './savedGameFormat';
import type { HistoricalGame } from './historicalGames';
import '../i18n/messages/en/utilsText';

/** A saved game's `result` may be missing, so there is an explicit "No result". */
export function resultLabel(result: HistoricalGame['result'] | SavedGame['result'], t: Translate = englishTranslate): string {
    if (result === 'red') return t('ut.result.red');
    if (result === 'black') return t('ut.result.black');
    if (result === 'draw') return t('ut.result.draw');
    if (result === 'ongoing') return t('ut.result.ongoing');
    return t('ut.result.none');
}
