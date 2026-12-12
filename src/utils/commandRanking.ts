import { toSearchTerms, toSearchText } from './searchTerms';
import { readStorage, writeStorage } from './storage';
import { commandMatches, RECENT_COMMANDS_STORAGE_KEY, MAX_RECENT_COMMANDS, type Command } from './commandPalette';

/**
 * Ranking palette commands and remembering recent ones; loaded with the palette.
 */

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
