/**
 * Command palette matching (every term must appear) and ranking (label-prefix first; recent
 * commands lead an empty query). Shared in shape with web-chess.
 */
import { toSearchTerms, toSearchText } from './searchTerms';
import { readStorage, writeStorage } from './storage';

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

export function rankCommands(commands: Command[], query: string, recentIds: string[] = []): Command[] {
    const terms = toSearchTerms(query);
    const matched = commands.filter((command) => commandMatches(command, terms));

    if (terms.length === 0) {
        const recent = recentIds
            .map((id) => matched.find((command) => command.id === id))
            .filter((command): command is Command => Boolean(command));
        const rest = matched.filter((command) => !recent.includes(command));
        return [...recent, ...rest];
    }

    const needle = terms.join(' ');
    const score = (command: Command): number => {
        const label = toSearchText([command.label]);
        if (label.startsWith(needle)) return 0;
        if (label.includes(needle)) return 1;
        if (terms.every((term) => label.includes(term))) return 2;
        return 3;
    };

    // Stable sort keeps declaration order (grouped by area) within each band.
    return matched
        .map((command, index) => ({ command, index, score: score(command) }))
        .sort((left, right) => left.score - right.score || left.index - right.index)
        .map((entry) => entry.command);
}

export function readRecentCommandIds(): string[] {
    const stored = readStorage(RECENT_COMMANDS_STORAGE_KEY);
    if (!stored) return [];
    try {
        const parsed = JSON.parse(stored);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((id): id is string => typeof id === 'string').slice(0, MAX_RECENT_COMMANDS);
    } catch {
        return [];
    }
}

/** Most recent first, no duplicates, capped. */
export function rememberCommandId(id: string, current: string[] = readRecentCommandIds()): string[] {
    const next = [id, ...current.filter((existing) => existing !== id)].slice(0, MAX_RECENT_COMMANDS);
    writeStorage(RECENT_COMMANDS_STORAGE_KEY, JSON.stringify(next));
    return next;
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
