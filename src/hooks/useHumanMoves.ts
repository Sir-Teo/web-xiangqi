import { useEffect, useState } from 'react';
import { deferredModule } from '../utils/deferredModule';
import type { AiStrength } from '../utils/aiOpponent';
import type { HumanAnswer } from '../utils/humanMoves';
import type { BoardState, Side } from '../utils/xiangqi';

const humanMovesModule = deferredModule(() => import('../utils/humanMoves'));

/**
 * What a person might play, asked before the computer's search when it is to play like one.
 * `held` keeps the search back until the answer is in; without an answer the computer plays
 * as the engine does.
 */
export function useHumanMoves(asked: boolean, strength: AiStrength, position: string, board: BoardState, side: Side): { held: boolean; human: HumanAnswer | null } {
  const [answer, setAnswer] = useState<{ key: string; human: HumanAnswer | null } | null>(null);
  const key = asked ? `${strength} ${position}` : '';
  useEffect(() => {
    if (!key) return;
    let stale = false;
    humanMovesModule.load().then((module) => module.askHuman(strength, position, board, side)).catch(() => null)
      .then((human) => { if (!stale) setAnswer({ key, human }); });
    return () => { stale = true; };
    // `board` and `side` are the position's own.
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = answer?.key === key;
  return { held: Boolean(key) && !current, human: key && current ? answer!.human : null };
}
