import { toSearchTerms, toSearchText } from './searchTerms';
import { readStorage, writeStorage } from './storage';
import { commandMatches, RECENT_COMMANDS_STORAGE_KEY, MAX_RECENT_COMMANDS, type Command } from './commandPalette';

/**
 * Ranking palette commands and remembering recent ones; loaded with the palette.
 */

const GROUPS = {
    game: ['new-game', 'play-mode', 'play-from-here', 'reset-board', 'take-back', 'hint', 'setup-position', 'learn-rules', 'import-record'],
    analysis: ['start-engine-analysis', 'review-game', 'learn-from-mistakes', 'deep-dive', 'compare-candidates', 'show-threat',
        'play-best-move', 'keep-best-line', 'piece-values', 'cloud-book', 'restart-engine', 'clear-hash'],
    study: ['library', 'search-library', 'save-game', 'update-saved-study', 'write-note', 'find-study-notes', 'pin-study-main-line',
        'open-study-main-line', 'unpin-study-main-line', 'delete-from-here'],
    share: ['copy-link', 'copy-pgn', 'download-pgn', 'copy-record', 'copy-fen', 'download-board-image', 'copy-board-image'],
    view: [],
} as const;
export type CommandGroup = 'recent' | keyof typeof GROUPS | 'unavailable';
const GROUP_ORDER = Object.keys(GROUPS) as (keyof typeof GROUPS)[];
const commandGroup = (id: string) => GROUP_ORDER.find((group) => (GROUPS[group] as readonly string[]).includes(id)) ?? 'view';

/** The open list before anything is typed: recent first, then by subject, then what cannot run now. */
export function groupCommands(commands: Command[], recentIds: string[] = []): { command: Command; group: CommandGroup }[] {
    const recent = recentIds.flatMap((id) => commands.find((command) => command.id === id && !command.disabled) ?? []);
    const rest = commands.filter((command) => !recent.includes(command));
    return [
        ...recent.map((command) => ({ command, group: 'recent' as const })),
        ...GROUP_ORDER.flatMap((group) => rest.filter((command) => !command.disabled && commandGroup(command.id) === group)
            .map((command) => ({ command, group }))),
        ...rest.filter((command) => command.disabled).map((command) => ({ command, group: 'unavailable' as const })),
    ];
}

export function rankCommands(commands: Command[], query: string, recentIds: string[] = []): Command[] {
    const terms = toSearchTerms(query);
    const matched = commands.filter((command) => commandMatches(command, terms));

    if (terms.length === 0) return groupCommands(matched, recentIds).map((entry) => entry.command);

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
