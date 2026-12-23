import { useEffect, useReducer, useSyncExternalStore } from 'react';
import { CLOCK_TENTHS_BELOW_MS, formatClock, remainingAt } from '../utils/gameClock';
import type { ClockSide } from '../utils/timeControl';
import type { GameClockView } from '../hooks/useGameClock';
import { useI18n } from '../i18n/react';
import { formatCapturedTrayLabel, type MaterialSummary } from '../utils/material';
import { pieceLabel } from '../utils/pieceStyle';
import './BoardClock.css';
import '../i18n/messages/en/panels';
import '../i18n/messages/en/shellDeferred';
import type { AiStrength } from '../utils/aiOpponent';

/** Below this the clock turns to its warning colour. */
const LOW_TIME_MS = 20_000;

export type ClockPlayer = 'you' | AiStrength;

type Captured = MaterialSummary['redCaptured'];

/** What this side has taken, small, beside its name. */
function Taken({ side, captured }: { side: ClockSide; captured: Captured }) {
  const { t } = useI18n();
  if (!captured.length) return null;
  return <span className={`board-clock-taken ${side === 'w' ? 'taken-black' : 'taken-red'}`} role="img" aria-label={formatCapturedTrayLabel(side === 'w' ? 'Red' : 'Black', captured, t)}>
    {captured.map(({ piece, count }) => <span key={piece}>{pieceLabel(piece, 'traditional')}{count > 1 ? <sub>{count}</sub> : null}</span>)}
  </span>;
}

function usePlayerName(player: ClockPlayer | undefined) {
  const { t } = useI18n();
  return player === undefined ? null : player === 'you' ? t('play.you')
    : `${t('play.engineName')} (${t(`ai.level.${player}`)})`;
}

export interface BoardClockProps {
  clock: GameClockView;
  side: ClockSide;
  placement: 'top' | 'bottom';
  captured: Captured;
  /** Who plays this side: the reader, or the engine at a level. */
  player?: ClockPlayer;
}

/**
 * Who sits on one side of the board in an untimed phone game, where no other card says it. A phone
 * on its side has no room above and below the board, so there the opponent is named in the header.
 */
export function PlayerBar({ side, placement, player, captured }: { side: ClockSide; placement: 'top' | 'bottom' | 'header'; player: ClockPlayer; captured?: Captured }) {
  const { t } = useI18n();
  const name = usePlayerName(player) ?? '';
  return (
    <div className={`board-clock board-clock-${placement} board-clock-${side === 'w' ? 'red' : 'black'} player-bar`} data-testid={placement === 'header' ? 'player-bar-header' : `player-bar-${side}`}>
      <span className="board-clock-name">
        <span className="board-clock-dot" aria-hidden="true" />
        {t('shell.clock.player', { side: t(side === 'w' ? 'side.red' : 'side.black'), player: name })}
      </span>
      {captured ? <Taken side={side} captured={captured} /> : null}
    </div>
  );
}

/** One side's clock, above or below the board; it ticks only while its side's clock runs. */
export function BoardClock({ clock, side, placement, player, captured }: BoardClockProps) {
  const { t } = useI18n();
  const name = usePlayerName(player);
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
        {name ? t('shell.clock.player', { side: sideName, player: name }) : sideName}
      </span>
      <Taken side={side} captured={captured} />
      {/* A timer is not announced as it ticks; its name says whose it is. */}
      <span className="board-clock-time" role="timer" aria-label={t('shell.clock.label', { side: sideName })}>
        {formatClock(left)}
      </span>
      {flagged ? <span className="board-clock-flag">{t('shell.clock.outOfTime')}</span> : null}
    </div>
  );
}
