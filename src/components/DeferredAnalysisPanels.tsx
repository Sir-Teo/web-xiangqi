import { lazy, memo, Suspense, useDeferredValue, type ComponentProps } from 'react';
import type { EvalGraph } from './Panels/EvalGraph';
import type { CandidatePanel } from './CandidatePanel';
import type { EnginePanelProps } from './EnginePanel';
import type { TrainPanelProps } from './TrainPanel';
import type { PlayOpponentCardProps } from './PlayOpponentCard';
import type { PhoneEngineStripProps } from './Board/PhoneEngineStrip';
import type { PuzzleRunnerProps } from './Puzzles/PuzzleRunner';
import type { ExerciseStart } from '../hooks/useTrainingQueue';
import type { EngineLinesStripProps } from './Panels/EngineLinesStrip';
import type { PhoneMoveStripProps } from './Board/PhoneMoveStrip';
import type { BoardClockProps } from './BoardClock';
import type { PieceValuesLayerProps } from './Board/PieceValuesLayer';
import type { ImportedGlyphs } from './ImportedGlyphs';
import type { LibraryExplorerCardsProps, OpeningBookCardsProps } from './shell/PositionBookCards';
import type { BottomReviewSummaryProps } from './shell/BottomReviewSummary';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import { useI18n } from '../i18n/react';
import './ImportedGlyphs.css';
import '../i18n/messages/en/panelsStartup';

const Graph = lazy(() => import('./Panels/EvalGraph').then(module => ({ default: module.EvalGraph })));
const Candidates = lazy(() => import('./CandidatePanel').then(module => ({ default: module.CandidatePanel })));
const Engine = lazy(() => import('./EnginePanel').then(module => ({ default: module.EnginePanel })));
const Train = lazy(() => import('./TrainPanel').then(module => ({ default: module.TrainPanel })));
const PlayCard = lazy(() => import('./PlayOpponentCard').then(module => ({ default: module.PlayOpponentCard })));
const Glyphs = lazy(() => import('./ImportedGlyphs').then(module => ({ default: module.ImportedGlyphs })));
const Puzzle = lazy(() => import('./Puzzles/PuzzleRunner').then(module => ({ default: module.PuzzleRunner })));
const ReturnBar = lazy(() => import('./ReturnToGame').then(module => ({ default: module.ReturnToGame })));
const Opening = lazy(() => import('./Openings/OpeningRunner').then(module => ({ default: module.OpeningRunner })));
const Clock = lazy(() => import('./BoardClock').then(module => ({ default: module.BoardClock })));
const PhoneActions = lazy(() => import('./shell/PlayActions').then(module => ({ default: module.PhonePlayActions })));
const Resign = lazy(() => import('./shell/PlayActions').then(module => ({ default: module.ResignButton })));
const Player = lazy(() => import('./BoardClock').then(module => ({ default: module.PlayerBar })));
const PieceValues = lazy(() => import('./Board/PieceValuesLayer').then(module => ({ default: module.PieceValuesLayer })));
const ReviewFigures = lazy(() => import('./shell/BottomReviewSummary').then(module => ({ default: module.BottomReviewSummary })));
const PhoneStrip = lazy(() => import('./Board/PhoneEngineStrip').then(module => ({ default: module.PhoneEngineStrip })));
const LinesStrip = lazy(() => import('./Panels/EngineLinesStrip').then(module => ({ default: module.EngineLinesStrip })));
const BookCards = lazy(() => import('./shell/PositionBookCards').then(module => ({ default: module.OpeningBookCards })));
const ExplorerCards = lazy(() => import('./shell/PositionBookCards').then(module => ({ default: module.LibraryExplorerCards })));
const MoveStrip = lazy(() => import('./Board/PhoneMoveStrip').then(module => ({ default: module.PhoneMoveStrip })));

export const DeferredEvalGraph = memo(function DeferredEvalGraph(props: ComponentProps<typeof EvalGraph>) {
  const { t } = useI18n();
  const deferred = useDeferredValue(props);
  return <LazyPanelBoundary><Suspense fallback={<p role="status">{t('panels.loading.graph')}</p>}><Graph {...deferred} onNavigate={props.onNavigate} /></Suspense></LazyPanelBoundary>;
});
export function DeferredEnginePanel(props: EnginePanelProps) {
  const { t } = useI18n();
  return <LazyPanelBoundary><Suspense fallback={<p role="status">{t('panels.loading.engine')}</p>}><Engine {...props} /></Suspense></LazyPanelBoundary>;
}
// Not needed at startup.
export function DeferredTrainPanel(props: TrainPanelProps) {
  return <LazyPanelBoundary><Suspense fallback={<p role="status">…</p>}><Train {...props} /></Suspense></LazyPanelBoundary>;
}
export type ExerciseRunnerProps = Omit<PuzzleRunnerProps, 'puzzle' | 'onStart'> & { exercise: ExerciseStart; onStart: (exercise: ExerciseStart) => void };
export function DeferredExerciseRunner({ exercise, ...props }: ExerciseRunnerProps) {
  return <LazyPanelBoundary><Suspense fallback={null}>
    {'kind' in exercise ? <Opening opening={exercise} {...props} /> : <Puzzle puzzle={exercise} {...props} />}
  </Suspense></LazyPanelBoundary>;
}
export function DeferredReturnToGame(props: { onReturn: () => void }) {
  return <LazyPanelBoundary><Suspense fallback={null}><ReturnBar {...props} /></Suspense></LazyPanelBoundary>;
}
export function DeferredBottomReviewSummary(props: BottomReviewSummaryProps) {
  return <LazyPanelBoundary><Suspense fallback={null}><ReviewFigures {...props} /></Suspense></LazyPanelBoundary>;
}
export function DeferredPlayOpponentCard(props: PlayOpponentCardProps) {
  return <LazyPanelBoundary><Suspense fallback={<p role="status">…</p>}><PlayCard {...props} /></Suspense></LazyPanelBoundary>;
}
// Only in a timed game; the board keeps its full size until the clocks arrive.
export function DeferredBoardClock(props: BoardClockProps) {
  return <LazyPanelBoundary><Suspense fallback={null}><Clock {...props} /></Suspense></LazyPanelBoundary>;
}
// The placeholder keeps the row's height, so the board does not resize when it arrives.
export function DeferredPhonePlayActions(props: ComponentProps<typeof PhoneActions>) {
  return <LazyPanelBoundary><Suspense fallback={<div className="phone-play-actions-loading" aria-hidden="true" />}><PhoneActions {...props} /></Suspense></LazyPanelBoundary>;
}
export function DeferredResignButton(props: ComponentProps<typeof Resign>) {
  return <LazyPanelBoundary><Suspense fallback={null}><Resign {...props} /></Suspense></LazyPanelBoundary>;
}
export function DeferredPlayerBar(props: ComponentProps<typeof Player>) {
  return <LazyPanelBoundary><Suspense fallback={null}><Player {...props} /></Suspense></LazyPanelBoundary>;
}
// Shown once the engine is on; the placeholder keeps the strip's height.
export function DeferredPhoneEngineStrip(props: PhoneEngineStripProps) {
  return <LazyPanelBoundary><Suspense fallback={<div className="phone-engine-strip phone-engine-strip-loading" aria-hidden="true" />}><PhoneStrip {...props} /></Suspense></LazyPanelBoundary>;
}
// Lines arrive after load anyway; the placeholder holds one line's height so the move list does not jump.
export function DeferredEngineLinesStrip(props: EngineLinesStripProps) {
  return <LazyPanelBoundary><Suspense fallback={<div className="engine-lines-strip engine-lines-strip-loading" aria-hidden="true" />}><LinesStrip {...props} /></Suspense></LazyPanelBoundary>;
}
// Shown only on request, over a board that is already there.
export function DeferredPieceValues(props: PieceValuesLayerProps) {
  return <LazyPanelBoundary><Suspense fallback={null}><PieceValues {...props} /></Suspense></LazyPanelBoundary>;
}
// Phones only, so desktop never loads it; the placeholder holds the row's height.
export function DeferredPhoneMoveStrip(props: PhoneMoveStripProps) {
  return <LazyPanelBoundary><Suspense fallback={<div className="phone-move-strip phone-move-strip-loading" aria-hidden="true" />}><MoveStrip {...props} /></Suspense></LazyPanelBoundary>;
}
// The editor's closed <details> is visible from the start, so its styles load eagerly and
// the placeholder matches it; otherwise the tree shrinks after scrolling to the move.
export function DeferredImportedGlyphs(props: ComponentProps<typeof ImportedGlyphs>) {
  const { t } = useI18n();
  const placeholder = <details className="imported-glyphs" data-testid="imported-glyphs-loading">
    <summary>{props.nags?.length ? t('panels.loading.annotationsCount', { count: props.nags.length }) : t('panels.loading.annotations')}</summary>
  </details>;
  return <LazyPanelBoundary><Suspense fallback={placeholder}><Glyphs {...props} /></Suspense></LazyPanelBoundary>;
}
export function DeferredCandidatePanel(props: ComponentProps<typeof CandidatePanel>) {
  const { t } = useI18n();
  const notice = (failed = false) => <div role={failed ? 'alert' : 'status'}>
    <p>{t(failed ? 'panels.loading.candidatesFailed' : 'panels.loading.candidates')}</p>
    <button type="button" className="chip-btn" onClick={props.onClose}>{t('panels.loading.closeComparison')}</button>
  </div>;
  return <LazyPanelBoundary fallback={notice(true)}><Suspense fallback={notice()}><Candidates {...props} /></Suspense></LazyPanelBoundary>;
}
// Below the graph, which also arrives after first paint.
export function DeferredOpeningBookCards(props: OpeningBookCardsProps) {
  return <LazyPanelBoundary><Suspense fallback={null}><BookCards {...props} /></Suspense></LazyPanelBoundary>;
}
export function DeferredLibraryExplorerCards(props: LibraryExplorerCardsProps) {
  return <LazyPanelBoundary><Suspense fallback={null}><ExplorerCards {...props} /></Suspense></LazyPanelBoundary>;
}
