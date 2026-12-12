import type { Translate } from '../i18n/core';
import { utilsEnglishTranslate } from '../i18n/utilsEnglish';
import '../i18n/messages/en/utilsTextStartup';

/** Bound history depth separately from the number of alternatives in a study. */
export const MAX_STUDY_LINE_MOVES = 1024;
export const MAX_STUDY_TREE_NODES = 8192;

export type StudyCapacityError = 'full' | 'line-full';

export function studyCapacityError(nodeCount: number, nextPly: number): StudyCapacityError | undefined {
    if (nextPly > MAX_STUDY_LINE_MOVES) return 'line-full';
    if (nodeCount > MAX_STUDY_TREE_NODES) return 'full';
    return undefined;
}

export function studyCapacityMessage(error: StudyCapacityError, t: Translate = utilsEnglishTranslate): string {
    return error === 'line-full'
        ? t('ut.study.lineFull', { limit: MAX_STUDY_LINE_MOVES })
        : t('ut.study.full', { limit: MAX_STUDY_TREE_NODES });
}
