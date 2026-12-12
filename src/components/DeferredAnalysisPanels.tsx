import { lazy, memo, Suspense, useDeferredValue, type ComponentProps } from 'react';
import type { EvalGraph } from './Panels/EvalGraph';
import type { CandidatePanel } from './CandidatePanel';
import type { EnginePanelProps } from './EnginePanel';
import type { TrainPanelProps } from './TrainPanel';
import type { PlayOpponentCardProps } from './PlayOpponentCard';
import type { PhoneEngineStripProps } from './Board/PhoneEngineStrip';
import type { PuzzleRunnerProps } from './Puzzles/PuzzleRunner';
import type { ImportedGlyphs } from './ImportedGlyphs';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import './ImportedGlyphs.css';

const Graph = lazy(() => import('./Panels/EvalGraph').then(module => ({ default: module.EvalGraph })));
const Candidates = lazy(() => import('./CandidatePanel').then(module => ({ default: module.CandidatePanel })));
const Engine = lazy(() => import('./EnginePanel').then(module => ({ default: module.EnginePanel })));
const Train = lazy(() => import('./TrainPanel').then(module => ({ default: module.TrainPanel })));
const PlayCard = lazy(() => import('./PlayOpponentCard').then(module => ({ default: module.PlayOpponentCard })));
const Glyphs = lazy(() => import('./ImportedGlyphs').then(module => ({ default: module.ImportedGlyphs })));
const Puzzle = lazy(() => import('./Puzzles/PuzzleRunner').then(module => ({ default: module.PuzzleRunner })));
const PhoneStrip = lazy(() => import('./Board/PhoneEngineStrip').then(module => ({ default: module.PhoneEngineStrip })));

export const DeferredEvalGraph = memo(function DeferredEvalGraph(props: ComponentProps<typeof EvalGraph>) {
  const deferred = useDeferredValue(props);
  return <LazyPanelBoundary><Suspense fallback={<p role="status">Loading graph…</p>}><Graph {...deferred} onNavigate={props.onNavigate} /></Suspense></LazyPanelBoundary>;
});
export function DeferredEnginePanel(props: EnginePanelProps) {
  return <LazyPanelBoundary><Suspense fallback={<p role="status">Loading engine panel…</p>}><Engine {...props} /></Suspense></LazyPanelBoundary>;
}
// Not needed at startup.
export function DeferredTrainPanel(props: TrainPanelProps) {
  return <LazyPanelBoundary><Suspense fallback={<p role="status">…</p>}><Train {...props} /></Suspense></LazyPanelBoundary>;
}
export function DeferredPuzzleRunner(props: PuzzleRunnerProps) {
  return <LazyPanelBoundary><Suspense fallback={null}><Puzzle {...props} /></Suspense></LazyPanelBoundary>;
}
export function DeferredPlayOpponentCard(props: PlayOpponentCardProps) {
  return <LazyPanelBoundary><Suspense fallback={<p role="status">…</p>}><PlayCard {...props} /></Suspense></LazyPanelBoundary>;
}
// Shown once the engine is on; the placeholder keeps the strip's height.
export function DeferredPhoneEngineStrip(props: PhoneEngineStripProps) {
  return <LazyPanelBoundary><Suspense fallback={<div className="phone-engine-strip phone-engine-strip-loading" aria-hidden="true" />}><PhoneStrip {...props} /></Suspense></LazyPanelBoundary>;
}
// The editor's closed <details> is visible from the start, so its styles load eagerly and
// the placeholder matches it; otherwise the tree shrinks after scrolling to the move.
export function DeferredImportedGlyphs(props: ComponentProps<typeof ImportedGlyphs>) {
  const placeholder = <details className="imported-glyphs" data-testid="imported-glyphs-loading">
    <summary>Move annotations{props.nags?.length ? ` (${props.nags.length})` : ''}</summary>
  </details>;
  return <LazyPanelBoundary><Suspense fallback={placeholder}><Glyphs {...props} /></Suspense></LazyPanelBoundary>;
}
export function DeferredCandidatePanel(props: ComponentProps<typeof CandidatePanel>) {
  const notice = (failed = false) => <div role={failed ? 'alert' : 'status'}>
    <p>{failed ? 'Candidate comparison could not be loaded. Reload to try again.' : 'Loading candidate comparison…'}</p>
    <button type="button" className="chip-btn" onClick={props.onClose}>Close comparison</button>
  </div>;
  return <LazyPanelBoundary fallback={notice(true)}><Suspense fallback={notice()}><Candidates {...props} /></Suspense></LazyPanelBoundary>;
}
