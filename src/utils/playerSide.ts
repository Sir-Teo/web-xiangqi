/**
 * Which side of a game the reader played: their answer in the review panel, the side they took
 * against the engine, or a player's name they have claimed before.
 */
import type { GameMetadata } from './gameMetadata';
import type { GameMode } from './gameModes';
import { readStorage, writeStorage } from './storage';

/** `none`: a game the reader is only studying. */
export type PlayedSide = 'red' | 'black' | 'none';

export const PLAYER_NAMES_STORAGE_KEY = 'xiangqi:player-names:v1';
export const MAX_PLAYER_NAMES = 10;

export function isPlayedSide(value: unknown): value is PlayedSide {
    return value === 'red' || value === 'black' || value === 'none';
}

const fold = (name: string | undefined) => (name ?? '').normalize('NFKC').trim().toLocaleLowerCase();

export function sideForMode(mode: GameMode): PlayedSide | null {
    return mode === 'PvAI-Black' ? 'red' : mode === 'PvAI-Red' ? 'black' : mode === 'AIvAI' ? 'none' : null;
}

/** Null when nothing says; two matching names say nothing either. */
export function playedSideOf(metadata: GameMetadata | undefined, mode: GameMode, names: readonly string[]): PlayedSide | null {
    if (metadata?.yourSide) return metadata.yourSide;
    const fromMode = sideForMode(mode);
    if (fromMode) return fromMode;
    const known = new Set(names.map(fold));
    const red = Boolean(fold(metadata?.redPlayer)) && known.has(fold(metadata?.redPlayer));
    const black = Boolean(fold(metadata?.blackPlayer)) && known.has(fold(metadata?.blackPlayer));
    return red === black ? null : red ? 'red' : 'black';
}

/** The claimed names after the reader says which side they played; the other player's name is not theirs. */
export function namesAfterChoice(names: readonly string[], metadata: GameMetadata | undefined, side: PlayedSide): string[] {
    const mine = side === 'red' ? metadata?.redPlayer : side === 'black' ? metadata?.blackPlayer : undefined;
    const notMine = [side === 'red' ? undefined : metadata?.redPlayer, side === 'black' ? undefined : metadata?.blackPlayer];
    const dropped = new Set([mine, ...notMine].map(fold));
    const kept = names.filter((name) => !dropped.has(fold(name)));
    return (fold(mine) ? [mine!.trim(), ...kept] : kept).slice(0, MAX_PLAYER_NAMES);
}

/** Never throws; a malformed record is empty. */
export function parsePlayerNames(value: unknown): string[] {
    let raw = value;
    if (typeof raw === 'string') {
        try { raw = raw.length > 10_000 ? null : JSON.parse(raw); } catch { return []; }
    }
    if (!Array.isArray(raw)) return [];
    return raw.filter((name): name is string => typeof name === 'string' && Boolean(name.trim()) && name.length <= 256).slice(0, MAX_PLAYER_NAMES);
}

export const readPlayerNames = () => parsePlayerNames(readStorage(PLAYER_NAMES_STORAGE_KEY));
export const writePlayerNames = (names: readonly string[]) => writeStorage(PLAYER_NAMES_STORAGE_KEY, JSON.stringify(names));
