/** The New Game dialog's time controls, as players name them ("10+5"). */
import { MINUTE, SECOND, type TimeControl } from './timeControl';

export const TIME_CONTROL_PRESETS: readonly TimeControl[] = [
    { initialMs: 3 * MINUTE, incrementMs: 2 * SECOND },
    { initialMs: 5 * MINUTE, incrementMs: 0 },
    { initialMs: 10 * MINUTE, incrementMs: 5 * SECOND },
    { initialMs: 15 * MINUTE, incrementMs: 10 * SECOND },
    { initialMs: 30 * MINUTE, incrementMs: 0 },
];

/** "10+5": minutes and increment seconds, the way players name a time control. */
export function timeControlLabel(control: TimeControl): string {
    return `${control.initialMs / MINUTE}+${control.incrementMs / SECOND}`;
}
