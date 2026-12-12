/**
 * Command palette matching (every term must appear) and ranking (label-prefix first; recent
 * commands lead an empty query). Shared in shape with web-chess.
 */
import { toSearchText } from './searchTerms';

export const RECENT_COMMANDS_STORAGE_KEY = 'xiangqi:recent-commands:v1';

export const MAX_RECENT_COMMANDS = 5;

export interface Command {
    id: string;
    label: string;
    /** Shown after the label; also searched. */
    hint?: string;
    /** Words a reader might type that are not in the label. */
    keywords?: string[];
    /** Displayed on the right. Also searched. */
    shortcut?: string;
    /** Present but not runnable right now, with the reason as the hint. */
    disabled?: boolean;
    run: () => void;
}

function haystack(command: Command): string {
    return toSearchText([command.label, command.hint, command.shortcut, ...(command.keywords ?? [])]);
}

export function commandMatches(command: Command, terms: string[]): boolean {
    if (terms.length === 0) return true;
    const text = haystack(command);
    return terms.every((term) => text.includes(term));
}

/** Apple platforms label the chord with ⌘; the handler accepts either modifier everywhere. */
export function isApplePlatform(): boolean {
    if (typeof navigator === 'undefined') return false;
    const withData = navigator as Navigator & { userAgentData?: { platform?: string } };
    const platform = withData.userAgentData?.platform || navigator.platform || navigator.userAgent || '';
    return /mac|iphone|ipad|ipod/i.test(platform);
}

/** For tooltips and `aria-keyshortcuts` only, never visible button text. */
export function commandPaletteShortcutLabel(): string {
    return isApplePlatform() ? '⌘K' : 'Ctrl+K';
}

export function saveStudyShortcutLabel(): string {
    return isApplePlatform() ? '⌘S' : 'Ctrl+S';
}

/** Both modifiers, because the handler accepts both. */
export const COMMAND_PALETTE_ARIA_KEYSHORTCUTS = 'Meta+K Control+K';
export const SAVE_STUDY_ARIA_KEYSHORTCUTS = 'Meta+S Control+S';
