/**
 * Time controls for play and how a choice is written (PGN's TimeControl form, "600+5").
 * Small, since preferences read it at startup; the presets are in `timeControlPresets.ts` and
 * the running clock in `gameClock.ts`, both loaded later.
 */
export type ClockSide = 'w' | 'b';

export interface TimeControl {
    initialMs: number;
    incrementMs: number;
}

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;

export const MAX_CLOCK_MINUTES = 180;
export const MAX_INCREMENT_SECONDS = 60;

/** Whole minutes from 1 to 180 and whole seconds of increment up to 60, or null. */
export function timeControlFrom(minutes: number, incrementSeconds: number): TimeControl | null {
    if (!Number.isInteger(minutes) || !Number.isInteger(incrementSeconds)) return null;
    if (minutes < 1 || minutes > MAX_CLOCK_MINUTES || incrementSeconds < 0 || incrementSeconds > MAX_INCREMENT_SECONDS) return null;
    return { initialMs: minutes * MINUTE, incrementMs: incrementSeconds * SECOND };
}

/** PGN's TimeControl form, seconds+increment ("600+5"); also how a choice is stored. */
export function formatPgnTimeControl(control: TimeControl): string {
    return `${Math.round(control.initialMs / SECOND)}+${Math.round(control.incrementMs / SECOND)}`;
}

/** Reads `formatPgnTimeControl`'s form back, within the custom limits; anything else is null. */
export function parseTimeControl(text: unknown): TimeControl | null {
    if (typeof text !== 'string') return null;
    const match = /^(\d{1,5})\+(\d{1,2})$/.exec(text.trim());
    if (!match) return null;
    const seconds = Number(match[1]);
    if (seconds % 60 !== 0) return null;
    return timeControlFrom(seconds / 60, Number(match[2]));
}
