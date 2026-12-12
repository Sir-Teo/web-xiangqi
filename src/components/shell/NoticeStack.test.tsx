import { createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createTranslator, type Catalogue, type Locale } from '../../i18n/core';
import { I18nContext } from '../../i18n/react';
import { catalogue as vi } from '../../i18n/vi';
import { catalogue as zhHans } from '../../i18n/zh-Hans';
import { catalogue as zhHant } from '../../i18n/zh-Hant';
import { NoticeStack, type NoticeStackProps } from './NoticeStack';

const noop = () => {};
const timeout = () => ({
    start: noop,
    cancel: noop,
    bindings: { ref: createRef<HTMLDivElement>(), onFocusCapture: noop, onBlurCapture: noop, onPointerEnter: noop, onPointerLeave: noop },
});

function props(over: Partial<NoticeStackProps> = {}): NoticeStackProps {
    return {
        discardedAutoSave: { snapshot: { game: { moves: ['h2e2', 'h9g7'] } } as unknown as NonNullable<NoticeStackProps['discardedAutoSave']>['snapshot'] },
        discardedAutoSaveTimeout: timeout(),
        setDiscardedAutoSave: noop,
        undoDiscardedAutoSave: noop,
        dismissDiscardedAutoSave: noop,
        libraryUndo: { game: { label: 'Club final' } as unknown as NonNullable<NoticeStackProps['libraryUndo']>['game'] },
        libraryUndoTimeout: timeout(),
        libraryUndoButtonRef: createRef<HTMLButtonElement>(),
        handleUndoLibraryDelete: async () => {},
        setLibraryUndo: noop,
        dismissLibraryUndo: noop,
        deleteUndo: { snapshot: {} as NonNullable<NoticeStackProps['deleteUndo']>['snapshot'], removed: 1, nodeId: 'n1' },
        deleteUndoTimeout: timeout(),
        handleUndoDelete: noop,
        dismissDeleteUndo: noop,
        moveCapacityError: null,
        dismissMoveCapacityError: noop,
        saveFailedToast: false,
        librarySaveError: null,
        setSaveFailedToast: noop,
        openLibraryPanel: noop,
        recoveryProblems: [{}, {}] as unknown as NoticeStackProps['recoveryProblems'],
        autoSaveRecovery: null,
        setRecoveryDownloadFailed: noop,
        recoveryDownloadFailed: false,
        setRecoveryState: noop,
        autoSaveIssue: 'too-large',
        handleDownloadPgn: noop,
        exportFailureKey: null,
        retryAutoSave: noop,
        emptySavedStudy: true,
        ...over,
    };
}

function render(locale: Locale, catalogue: Catalogue, over: Partial<NoticeStackProps> = {}) {
    return renderToStaticMarkup(
        <I18nContext.Provider value={{ locale, t: createTranslator(catalogue.messages), endgame: () => null }}>
            <NoticeStack {...props(over)} />
        </I18nContext.Provider>,
    );
}

function readable(html: string): string[] {
    const names = [...html.matchAll(/aria-label="([^"]*)"/g)].map((match) => match[1]);
    return [...names, ...html.replace(/<[^>]+>/g, '\n').split('\n').map((part) => part.trim()).filter(Boolean)];
}

const failedStates: Partial<NoticeStackProps> = {
    discardedAutoSave: { ...props().discardedAutoSave!, failed: true, downloadFailed: true },
    libraryUndo: { ...props().libraryUndo!, failed: true, downloadFailed: true },
    recoveryDownloadFailed: true,
    autoSaveIssue: 'failed',
    exportFailureKey: 'download-pgn',
};

describe('notices', () => {
    it('read as before in English', () => {
        const html = render('en', { messages: {} as Catalogue['messages'], endgames: {} });
        expect(html).toContain('Discarded the unfinished game (2 moves)');
        expect(html).toContain('Deleted “Club final”');
        expect(html).toContain('Removed 1 move<');
        expect(html).toContain('2 unreadable recovery copies are preserved. Download the original data for repair.');
        expect(html).toContain('This study is too large for automatic recovery.');
        expect(html).toContain('Add content to update the saved copy.');
        expect(html).toContain('aria-label="Dismiss recovery data notice"');
    });

    for (const [locale, catalogue] of [['zh-Hans', zhHans], ['zh-Hant', zhHant]] as const) {
        it(`leave no English words in ${locale}`, () => {
            for (const html of [render(locale, catalogue), render(locale, catalogue, failedStates)]) {
                // The saved game's own name and "PGN" stay as they are.
                const english = readable(html).filter((part) => /[A-Za-z]{2,}/.test(part.replace(/Club final|PGN/g, '')));
                expect(english).toEqual([]);
            }
        });
    }

    it('speak Vietnamese', () => {
        const html = render('vi', vi);
        expect(html).toContain('Đã bỏ ván cờ chưa xong (2 nước)');
        expect(html).toContain('Đã xóa “Club final”');
        expect(html).toContain('Hoàn tác');
        expect(html).not.toContain('Undo');
        expect(html).not.toContain('Open library');
    });
});
