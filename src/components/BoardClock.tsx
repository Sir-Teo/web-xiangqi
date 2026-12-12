import { useEffect, useReducer, useSyncExternalStore } from 'react';
import { CLOCK_TENTHS_BELOW_MS, formatClock, remainingAt } from '../utils/gameClock';
import type { ClockSide } from '../utils/timeControl';
import type { GameClockView } from '../hooks/useGameClock';
import { useI18n } from '../i18n/react';
import './BoardClock.css';
import '../i18n/messages/en/shellDeferred';

/** Below this the clock turns to its warning colour. */
const LOW_TIME_MS = 20_000;

export interface BoardClockProps {
  clock: GameClockView;
  side: ClockSide;
  placement: 'top' | 'bottom';
  /** Who plays this side, when that is worth saying ("You"). */
  player?: string;
}

/** One side's clock, above or below the board; it ticks only while its side's clock runs. */
export function BoardClock({ clock, side, placement, player }: BoardClockProps) {
  const { t } = useI18n();
  const state = useSyncExternalStore(clock.store.subscribe, clock.store.getState);
  const [, tick] = useReducer((count: number) => count + 1, 0);
  const running = state?.running === side;
  const left = state ? remainingAt(state, side, clock.store.now()) : clock.control.initialMs;

  // Wake when the shown time next changes: each second, each tenth in the last ten seconds.
  useEffect(() => {
    if (!running) return undefined;
    const step = left < CLOCK_TENTHS_BELOW_MS ? 100 : 1000;
    const timer = window.setTimeout(tick, (left % step) + 1);
    return () => window.clearTimeout(timer);
  });

  if (!state) return null;
  const flagged = state.flagged === side;
  const sideName = t(side === 'w' ? 'side.red' : 'side.black');
  const classes = [
    'board-clock',
    `board-clock-${placement}`,
    `board-clock-${side === 'w' ? 'red' : 'black'}`,
    running ? 'board-clock-running' : '',
    left < LOW_TIME_MS && !flagged ? 'board-clock-low' : '',
    flagged ? 'board-clock-flagged' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className={classes} data-testid={`board-clock-${side}`} data-running={running ? 'true' : undefined}>
      <span className="board-clock-name">
        <span className="board-clock-dot" aria-hidden="true" />
        {player ? t('shell.clock.player', { side: sideName, player }) : sideName}
      </span>
      {/* A timer is not announced as it ticks; its name says whose it is. */}
      <span className="board-clock-time" role="timer" aria-label={t('shell.clock.label', { side: sideName })}>
        {formatClock(left)}
      </span>
      {flagged ? <span className="board-clock-flag">{t('shell.clock.outOfTime')}</span> : null}
    </div>
  );
}
