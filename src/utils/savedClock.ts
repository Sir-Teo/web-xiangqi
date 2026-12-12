/**
 * A timed game's clock as the recovery copy keeps it (`autoSave.ts`), so a reload resumes the
 * game with the time each side had. Small and free of the clock itself, which loads only when
 * a timed game starts (`gameClock.ts` turns this back into a running clock).
 */
import { MAX_CLOCK_MINUTES, MAX_INCREMENT_SECONDS, MINUTE, SECOND, type ClockSide, type TimeControl } from './timeControl';

export interface SavedClock {
    control: TimeControl;
    /** Each side's time when the copy was written; nothing runs in a saved clock. */
    remaining: Record<ClockSide, number>;
    /** False until the first move, which is untimed. */
    started: boolean;
    flagged: ClockSide | null;
}

const isWholeMs = (value: unknown, max: number): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;

/** A saved clock read back from storage, or null when anything in it is out of range. */
export function normalizeSavedClock(value: unknown): SavedClock | null {
    if (!value || typeof value !== 'object') return null;
    const { control, remaining, started, flagged } = value as Partial<Record<keyof SavedClock, unknown>>;
    if (!control || typeof control !== 'object' || !remaining || typeof remaining !== 'object') return null;
    const { initialMs, incrementMs } = control as Partial<TimeControl>;
    if (!isWholeMs(initialMs, MAX_CLOCK_MINUTES * MINUTE) || initialMs < MINUTE) return null;
    if (!isWholeMs(incrementMs, MAX_INCREMENT_SECONDS * SECOND)) return null;
    // Increments can carry a side past its starting time, but not without bound.
    const ceiling = initialMs + 1000 * Math.max(incrementMs, SECOND);
    const { w, b } = remaining as Partial<Record<ClockSide, unknown>>;
    if (!isWholeMs(w, ceiling) || !isWholeMs(b, ceiling)) return null;
    if (typeof started !== 'boolean') return null;
    if (flagged !== null && flagged !== 'w' && flagged !== 'b') return null;
    if (flagged && (!started || (flagged === 'w' ? w : b) !== 0)) return null;
    return { control: { initialMs, incrementMs }, remaining: { w, b }, started, flagged };
}
