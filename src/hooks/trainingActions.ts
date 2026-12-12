/** Starting and grading Train-tab sessions (saved mistakes, puzzles, endgames); bound by `useTrainingQueue`. */
import type { PuzzleStart } from '../components/Puzzles/puzzleStore';
import { dueMistakes, type MistakeCard } from '../utils/mistakeQueue';
import { gradeMistake, replaceCard } from '../utils/mistakeGrading';
import type { ClassicEndgame } from '../utils/classicEndgames';
import { isDrillSuccess } from '../utils/mistakeDrill';
import type { ReviewKeyMoment } from '../utils/review';
import type { TrainingQueueContext } from './useTrainingQueue';

/** Saved mistakes asked in one sitting, at most. */
const PUZZLE_SESSION_SIZE = 10;

export function askPuzzleCard(ctx: TrainingQueueContext, card: MistakeCard, first: boolean) {
  const { startEngineAnalysis, setMobileView, setDrill, handleLoadFen } = ctx;
  if (!handleLoadFen(card.fen, 'PvP', undefined, { skipCheckpoint: !first })) return false;
  startEngineAnalysis();
  const moment: ReviewKeyMoment = {
    nodeId: '',
    moveIndex: 0,
    jumpTarget: 0,
    ply: 0,
    side: card.side,
    quality: card.quality === 'blunder' ? 'blunder' : card.quality === 'inaccuracy' ? 'inaccuracy' : 'mistake',
    swing: 0,
    evalBefore: card.evalBefore,
    evalAfter: card.evalBefore,
    bestMove: card.bestMove,
    playedMove: card.playedMove,
    note: card.source || 'A saved mistake',
  };
  setDrill({ moments: [moment], index: 0, attempt: null, verdict: null, found: 0, finished: false, source: 'queue' });
  setMobileView('board');
  return true;
}

export function startPuzzleSession(ctx: TrainingQueueContext) {
  const { setPuzzleSession, mistakeCards } = ctx;
  const cards = dueMistakes(mistakeCards, Date.now(), PUZZLE_SESSION_SIZE);
  if (cards.length === 0) return;
  if (!askPuzzleCard(ctx, cards[0], true)) return;
  setPuzzleSession({ cardIds: cards.map((card) => card.id), index: 0, found: 0 });
}

export function nextPuzzleCard(ctx: TrainingQueueContext) {
  const { setDrill, setPuzzleSession, drill, puzzleSession, mistakeCards, updateMistakeQueue } = ctx;
  if (!drill || drill.source !== 'queue' || !puzzleSession) return;
  const verdict = drill.verdict;
  const found = isDrillSuccess(verdict);
  const cardId = puzzleSession.cardIds[puzzleSession.index];
  // A skip, or an ungradable move, leaves the card in place.
  const graded = verdict !== null && verdict.kind !== 'unavailable';
  if (graded) {
    const now = Date.now();
    updateMistakeQueue((cards) => {
      const card = cards.find((entry) => entry.id === cardId);
      return card ? replaceCard(cards, gradeMistake(card, found, now)) : cards;
    });
  }
  const session = { ...puzzleSession, found: puzzleSession.found + (found ? 1 : 0) };
  let index = session.index + 1;
  while (index < session.cardIds.length) {
    const card = mistakeCards.find((entry) => entry.id === session.cardIds[index]);
    if (card && askPuzzleCard(ctx, card, false)) {
      setPuzzleSession({ ...session, index });
      return;
    }
    index += 1;
  }
  setPuzzleSession({ ...session, index: session.cardIds.length });
  setDrill({ ...drill, attempt: null, verdict: null, found: session.found, finished: true });
}

export function startPuzzle(ctx: TrainingQueueContext, next: PuzzleStart) {
  const { setOrientation, setEngineRequested, setMobileView, handleLoadFen, puzzle, setPuzzle } = ctx;
  if (!handleLoadFen(next.fen, 'PvP', undefined, { skipCheckpoint: puzzle !== null })) return;
  // Loading the position ends any drill; the engine would give the answer away.
  setEngineRequested(false);
  setOrientation(next.side);
  setPuzzle(next);
  setMobileView('board');
}

export function playClassicEndgame(ctx: TrainingQueueContext, endgame: ClassicEndgame) {
  const { setMobileView, setLeftPanelTab, handleLoadFen } = ctx;
  if (!handleLoadFen(endgame.fen, 'PvAI-Black', `${endgame.chinese} ${endgame.name}: ${endgame.lesson}`)) return;
  setLeftPanelTab('graph');
  setMobileView('board');
}
