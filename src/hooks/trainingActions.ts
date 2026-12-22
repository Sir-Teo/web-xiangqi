/** Starting and grading Train-tab sessions (saved mistakes, puzzles, endgames); bound by `useTrainingQueue`. */
import { dueMistakes, type MistakeCard } from '../utils/mistakeQueue';
import { gradeMistake, replaceCard } from '../utils/mistakeGrading';
import type { ClassicEndgame } from '../utils/classicEndgames';
import { isDrillSuccess } from '../utils/mistakeDrill';
import type { ReviewKeyMoment } from '../utils/review';
import type { MistakeDrillState } from '../utils/appUiTypes';
import type { PlayedSide } from '../utils/playerSide';
import { fileReviewMistakes } from '../utils/mistakeFiling';
import type { GameMode } from '../utils/gameModes';
import { isWorthAutoSaving } from '../utils/autoSave';
import { dailyPuzzle, localDateKey } from '../utils/puzzles';
import { dailyRecordFor } from '../utils/puzzleProgress';
import { dueRepertoire, nextRepertoireExercise } from '../utils/repertoire';
import { nextTodayStep, TODAY_START, type TodayProgress } from '../utils/today';
import { getRepertoire, openingStart } from '../components/Openings/repertoireStore';
import { getPuzzleProgress, loadPuzzleSet } from '../components/Puzzles/puzzleStore';
import type { ExerciseStart, ParkedGame, TrainingQueueContext } from './useTrainingQueue';

/**
 * Puts an exercise on the board. The first one of a sitting parks the reader's game, which
 * `leaveExercise` puts back; its recovery copy is held meanwhile (`RecoveryHold`).
 */
function loadExercise(ctx: TrainingQueueContext, fen: string, gameMode: GameMode, note?: string): boolean {
  const { parking, reviewStatus, reviewSummary, parkedRef, exerciseLoadRef, setParked, handleLoadFen } = ctx;
  const hold = parking.recoveryHoldRef.current;
  const asGame = gameMode !== 'PvP';
  const waiting = parkedRef.current;
  const held = waiting ? hold.held : hold.capture();
  // With nothing worth going back to, an endgame is simply the next game.
  if (asGame && !(held && isWorthAutoSaving(held))) return handleLoadFen(fen, gameMode, note);
  // An endgame in progress is a game of its own; keep it before the next exercise.
  if (waiting?.asGame) {
    const endgame = hold.capture();
    if (endgame?.moves.length && !hold.checkpoint(endgame)) return false;
  }
  const { captureGame, restoreGame: _restore, applyParked: _apply, recoveryHoldRef: _hold, ...view } = parking;
  const parked: ParkedGame = waiting ? { ...waiting, asGame } : {
    ...view, game: captureGame(), gameMode: ctx.gameMode, clock: held?.clock ?? null, asGame,
    reviewSummary: reviewStatus === 'done' ? reviewSummary : null,
  };
  exerciseLoadRef.current = true;
  if (!handleLoadFen(fen, gameMode, note, { skipCheckpoint: true })) {
    exerciseLoadRef.current = false;
    return false;
  }
  if (!waiting && held) hold.persist(held);
  hold.held = held;
  hold.keepExercise = asGame;
  parkedRef.current = parked;
  setParked(parked);
  return true;
}

/** Puts the waiting game back; does nothing when another game has already replaced the exercise. */
export function leaveExercise(ctx: TrainingQueueContext) {
  const { parking, parkedRef, setParked } = ctx;
  const parked = parkedRef.current;
  if (!parked) return;
  const hold = parking.recoveryHoldRef.current;
  if (parked.asGame) {
    const endgame = hold.capture();
    if (endgame?.moves.length && !hold.checkpoint(endgame)) return;
  }
  parkedRef.current = null;
  hold.held = null;
  setParked(null);
  parking.applyParked(parked);
  parking.restoreGame(parked.game);
}

/** Saved mistakes asked in one sitting, at most. */
const PUZZLE_SESSION_SIZE = 10;

export function askPuzzleCard(ctx: TrainingQueueContext, card: MistakeCard, onContinue?: () => void) {
  const { startEngineAnalysis, setMobileView, setDrill } = ctx;
  if (!loadExercise(ctx, card.fen, 'PvP')) return false;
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
  setDrill({ moments: [moment], index: 0, attempt: null, verdict: null, found: 0, finished: false, source: 'queue', onContinue });
  setMobileView('board');
  return true;
}

/** Asks the cards due, or the ones named, due or not. */
export function startPuzzleSession(ctx: TrainingQueueContext, cardIds?: readonly string[], onContinue?: () => void) {
  const { setPuzzleSession, mistakeCards } = ctx;
  const cards = cardIds ? mistakeCards.filter((card) => cardIds.includes(card.id)).slice(0, PUZZLE_SESSION_SIZE)
    : dueMistakes(mistakeCards, Date.now(), PUZZLE_SESSION_SIZE);
  if (cards.length === 0) return;
  if (!askPuzzleCard(ctx, cards[0], onContinue)) return;
  setPuzzleSession({ cardIds: cards.map((card) => card.id), index: 0, found: 0 });
}

export function nextPuzzleCard(ctx: TrainingQueueContext) {
  const { drill, puzzleSession, updateMistakeQueue } = ctx;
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
  askNextCard(ctx, drill, { ...puzzleSession, found: puzzleSession.found + (found ? 1 : 0) });
}

/** Takes the card being asked out of the queue: not the reader's mistake, or not worth repeating. */
export function discardPuzzleCard(ctx: TrainingQueueContext) {
  const { drill, puzzleSession, updateMistakeQueue } = ctx;
  if (!drill || drill.source !== 'queue' || !puzzleSession) return;
  const cardId = puzzleSession.cardIds[puzzleSession.index];
  updateMistakeQueue((cards) => cards.filter((card) => card.id !== cardId));
  // It no longer counts towards the sitting.
  const cardIds = puzzleSession.cardIds.filter((id) => id !== cardId);
  askNextCard(ctx, drill, { ...puzzleSession, cardIds, index: puzzleSession.index - 1 });
}

function askNextCard(ctx: TrainingQueueContext, drill: MistakeDrillState, session: { cardIds: string[]; index: number; found: number }) {
  const { setDrill, setPuzzleSession, mistakeCards } = ctx;
  let index = session.index + 1;
  while (index < session.cardIds.length) {
    const card = mistakeCards.find((entry) => entry.id === session.cardIds[index]);
    if (card && askPuzzleCard(ctx, card, drill.onContinue)) {
      setPuzzleSession({ ...session, index });
      return;
    }
    index += 1;
  }
  setPuzzleSession({ ...session, index: session.cardIds.length });
  setDrill({ ...drill, attempt: null, verdict: null, found: session.found, finished: true });
}

export function startPuzzle(ctx: TrainingQueueContext, next: ExerciseStart) {
  const { setOrientation, setEngineRequested, setMobileView, setPuzzle } = ctx;
  if (!loadExercise(ctx, next.fen, 'PvP')) return;
  // A finished drill keeps its banner until something replaces it.
  ctx.setDrill(null);
  ctx.setPuzzleSession(null);
  // The engine would give the answer away.
  setEngineRequested(false);
  setOrientation(next.side);
  setPuzzle(next);
  setMobileView('board');
}

/** Today's practice: the next thing to ask, or back to the reader's game when it is done. */
export async function runToday(ctx: TrainingQueueContext, progress: TodayProgress = TODAY_START) {
  const now = Date.now();
  const date = localDateKey(new Date(now));
  const daily = await loadPuzzleSet().then(({ puzzles }) => dailyPuzzle(puzzles, date), () => null);
  const record = dailyRecordFor(getPuzzleProgress(), date);
  const cards = getRepertoire();
  const step = nextTodayStep({
    mistakes: dueMistakes(ctx.mistakeCards, now).length,
    openings: dueRepertoire(cards, now).length,
    dailyDone: !daily || (record?.id === daily.id && Boolean(record.solved || record.revealed)),
  }, progress);
  if (step === 'mistakes') {
    startPuzzleSession(ctx, undefined, () => ctx.runToday({ ...progress, askedMistakes: true }));
    return;
  }
  const line = step === 'opening' ? nextRepertoireExercise(cards, now) : null;
  if (line) {
    startPuzzle(ctx, { ...openingStart(line), onContinue: () => ctx.runToday({ askedMistakes: true, lines: progress.lines + 1 }) });
  } else if (step && daily) startPuzzle(ctx, { ...daily, daily: date });
  else {
    ctx.setDrill(null);
    ctx.setPuzzleSession(null);
    ctx.setPuzzle(null);
    leaveExercise(ctx);
  }
}

export function playClassicEndgame(ctx: TrainingQueueContext, endgame: ClassicEndgame) {
  const { setMobileView, setLeftPanelTab } = ctx;
  if (!loadExercise(ctx, endgame.fen, 'PvAI-Black', `${endgame.chinese} ${endgame.name}: ${endgame.lesson}`)) return;
  setLeftPanelTab('graph');
  setMobileView('board');
}

/** Files the review's mistakes under the side the reader played; see `fileReviewMistakes`. */
export function fileMistakes(ctx: TrainingQueueContext, side: PlayedSide) {
  const { reviewSummary, i18n, t, treeNodes, getNodeFen, updateMistakeQueue } = ctx;
  if (!reviewSummary) return;
  const date = new Date(reviewSummary.reviewedAt).toLocaleDateString(i18n.locale === 'en' ? undefined : i18n.locale, { day: 'numeric', month: 'short' });
  updateMistakeQueue((cards) => fileReviewMistakes(cards, reviewSummary, side, (nodeId) => {
    const parentId = treeNodes[nodeId]?.parentId;
    return parentId ? getNodeFen(parentId) : null;
  }, (ply) => t('train.source', { date, move: Math.ceil(ply / 2) }), Date.now()));
}
