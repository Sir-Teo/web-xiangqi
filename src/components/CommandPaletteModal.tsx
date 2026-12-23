import { isComposingKey } from '../utils/keyboard';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { type Command } from '../utils/commandPalette';
import { groupCommands, rankCommands, readRecentCommandIds, rememberCommandId } from '../utils/commandRanking';
import { MAX_SEARCH_QUERY_LENGTH } from '../utils/searchTerms';
import { keepTabWithin } from '../utils/focusTrap';
import { useI18n } from '../i18n/react';
import './CommandPaletteModal.css';
import '../i18n/messages/en/dialogs';

interface CommandPaletteModalProps {
    open: boolean;
    commands: Command[];
    onClose: () => void;
}

/** Disabled commands are shown with their reason as the hint, not hidden. */
export function CommandPaletteModal({ open, commands, onClose }: CommandPaletteModalProps) {
    const { t } = useI18n();
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLUListElement>(null);
    const dialogRef = useRef<HTMLDivElement>(null);
    const [query, setQuery] = useState('');
    const [activeIndex, setActiveIndex] = useState(0);
    const [recentIds, setRecentIds] = useState<string[]>([]);

    useEffect(() => {
        if (!open) return;
        // Restored on close.
        const previouslyFocused = document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        setQuery('');
        setActiveIndex(0);
        setRecentIds(readRecentCommandIds());
        // Focus synchronously; a requestAnimationFrame here did not land.
        inputRef.current?.focus({ preventScroll: true });
        return () => {
            // A command may remove the opener, or open a dialog that takes focus
            // (this cleanup runs before that dialog's effect).
            if (previouslyFocused && previouslyFocused !== document.body && document.contains(previouslyFocused)) {
                previouslyFocused.focus({ preventScroll: true });
            }
        };
    }, [open]);

    /** Document-level Escape, so the palette still closes if focus ends up on `body`. */
    useEffect(() => {
        if (!open) return undefined;
        const onEscape = (event: KeyboardEvent) => {
            if (isComposingKey(event)) return;
            keepTabWithin(dialogRef.current, event);
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            event.preventDefault();
            onClose();
        };
        document.addEventListener('keydown', onEscape);
        return () => document.removeEventListener('keydown', onEscape);
    }, [open, onClose]);

    const ranked = useMemo(() => rankCommands(commands, query, recentIds), [commands, query, recentIds]);

    const groups = useMemo(() => (query.trim() ? null : groupCommands(ranked, recentIds)), [query, ranked, recentIds]);

    // The query changing can leave the highlight past the end of a shorter list.
    useEffect(() => {
        setActiveIndex((index) => (index >= ranked.length ? 0 : index));
    }, [ranked.length]);

    useEffect(() => {
        if (!open) return;
        listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
    }, [activeIndex, open, ranked]);

    if (!open) return null;
    const activeCommand = ranked[activeIndex];

    const runCommand = (command: Command | undefined) => {
        if (!command || command.disabled) return;
        setRecentIds(rememberCommandId(command.id));
        onClose();
        command.run();
    };

    const onKeyDown = (event: React.KeyboardEvent) => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isComposingKey(event.nativeEvent)) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
            return;
        }
        if (ranked.length === 0) return;
        // Arrow navigation uses aria-activedescendant on the search field.
        // Leave a tabbed-to button before changing the highlighted command.
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            inputRef.current?.focus({ preventScroll: true });
        }
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActiveIndex((index) => (index + 1) % ranked.length);
        }
        if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActiveIndex((index) => (index - 1 + ranked.length) % ranked.length);
        }
        if (event.key === 'Home') { event.preventDefault(); setActiveIndex(0); }
        if (event.key === 'End') { event.preventDefault(); setActiveIndex(ranked.length - 1); }
        if (event.key === 'Enter') {
            // A hovered row can differ from the keyboard-focused button.
            // Let that button's native activation run its own onClick.
            if (event.target instanceof HTMLButtonElement) return;
            event.preventDefault();
            runCommand(ranked[activeIndex]);
        }
    };

    return (
        <div className="command-palette-backdrop" onClick={onClose} data-command-palette="true">
            <div
                className="command-palette-modal"
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-label={t('top.commands')}
                onClick={(event) => event.stopPropagation()}
                onMouseDown={(event) => {
                    // Clicks on non-focusable chrome would blur the field to `body`.
                    if (event.target instanceof HTMLElement
                        && event.target.closest('input, button, [role="option"]')) return;
                    event.preventDefault();
                }}
                onKeyDown={onKeyDown}
            >
                {/* The listbox is not rendered when nothing matches, so aria-expanded/controls follow it. */}
                <input
                    ref={inputRef}
                    data-command-input
                    className="command-palette-input"
                    type="text"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={ranked.length > 0}
                    aria-controls={ranked.length > 0 ? "command-palette-list" : undefined}
                    aria-activedescendant={ranked[activeIndex] ? `command-${ranked[activeIndex].id}` : undefined}
                    aria-label={t('dlg.palette.search')}
                    autoComplete="off"
                    placeholder={t('dlg.palette.placeholder')}
                    maxLength={MAX_SEARCH_QUERY_LENGTH}
                    value={query}
                    onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }}
                />

                <div className="command-palette-content" tabIndex={-1}>
                    {/* Spoken so screen-reader users hear the list narrow or empty. */}
                    <p className="command-palette-count" aria-live="polite" data-command-count>
                        {ranked.length === 0
                            ? t('dlg.palette.none')
                            : t(ranked.length === 1 ? 'dlg.palette.one' : 'dlg.palette.many', { count: ranked.length })}
                    </p>

                    {ranked.length > 0 && (
                        <ul className="command-palette-list" id="command-palette-list" role="listbox" tabIndex={-1} ref={listRef}>
                            {ranked.map((command, index) => (
                                <Fragment key={command.id}>
                                {groups && groups[index].group !== groups[index - 1]?.group && (
                                    <li role="presentation" className="command-palette-heading">{t(`dlg.palette.group.${groups[index].group}`)}</li>
                                )}
                                <li
                                    role="presentation"
                                    data-active={index === activeIndex}
                                    data-command-id={command.id}
                                    className="command-palette-row"
                                    onPointerDown={() => setActiveIndex(index)}
                                    // Filtering can move a row under a stationary
                                    // pointer. Only actual movement changes hover selection.
                                    onPointerMove={() => setActiveIndex(index)}
                                >
                                    <button
                                        id={`command-${command.id}`}
                                        type="button"
                                        role="option"
                                        aria-selected={index === activeIndex}
                                        aria-disabled={command.disabled || undefined}
                                        className="command-palette-button"
                                        disabled={command.disabled}
                                        onFocus={() => setActiveIndex(index)}
                                        onClick={() => runCommand(command)}
                                    >
                                        <span className="command-palette-label">{command.label}</span>
                                        {command.hint && (
                                            // Titled: the hint may be truncated on phones.
                                            <span className="command-palette-hint" title={command.hint}>{command.hint}</span>
                                        )}
                                        {command.shortcut && <kbd className="command-palette-key">{command.shortcut}</kbd>}
                                    </button>
                                </li>
                                </Fragment>
                            ))}
                        </ul>
                    )}
                    <p className="command-palette-help" data-testid="command-palette-help">
                        {activeCommand?.hint || (ranked.length
                            ? t('dlg.palette.help')
                            : t('dlg.palette.helpEmpty'))}
                    </p>
                </div>
            </div>
        </div>
    );
}
