import { lazy, memo, Suspense, useDeferredValue, type ComponentProps } from 'react';
import type { EvalGraph } from './Panels/EvalGraph';
import type { CandidatePanel } from './CandidatePanel';
import type { EnginePanelProps } from './EnginePanel';
import type { TrainPanelProps } from './TrainPanel';
import type { PlayOpponentCardProps } from './PlayOpponentCard';
import type { PhoneEngineStripProps } from './Board/PhoneEngineStrip';
import type { ImportedGlyphs } from './ImportedGlyphs';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import './ImportedGlyphs.css';

const Graph = lazy(() => import('./Panels/EvalGraph').then(module => ({ default: module.EvalGraph })));
const Candidates = lazy(() => import('./CandidatePanel').then(module => ({ default: module.CandidatePanel })));
const Engine = lazy(() => import('./EnginePanel').then(module => ({ default: module.EnginePanel })));
const Train = lazy(() => import('./TrainPanel').then(module => ({ default: module.TrainPanel })));
const PlayCard = lazy(() => import('./PlayOpponentCard').then(module => ({ default: module.PlayOpponentCard })));
const Glyphs = lazy(() => import('./ImportedGlyphs').then(module => ({ default: module.ImportedGlyphs })));
const PhoneStrip = lazy(() => import('./Board/PhoneEngineStrip').then(module => ({ default: module.PhoneEngineStrip })));

export const DeferredEvalGraph = memo(function DeferredEvalGraph(props: ComponentProps<typeof EvalGraph>) {
  const deferred = useDeferredValue(props);
  return <LazyPanelBoundary><Suspense fallback={<p role="status">Loading graph…</p>}><Graph {...deferred} onNavigate={props.onNavigate} /></Suspense></LazyPanelBoundary>;
});
export function DeferredEnginePanel(props: EnginePanelProps) {
  return <LazyPanelBoundary><Suspense fallback={<p role="status">Loading engine panel…</p>}><Engine {...props} /></Suspense></LazyPanelBoundary>;
}
// Practice and play are one tab or one mode away from the board a reader
// opens on, and the endgame list is data; neither is startup code.
export function DeferredTrainPanel(props: TrainPanelProps) {
  return <LazyPanelBoundary><Suspense fallback={<p role="status">…</p>}><Train {...props} /></Suspense></LazyPanelBoundary>;
}
export function DeferredPlayOpponentCard(props: PlayOpponentCardProps) {
  return <LazyPanelBoundary><Suspense fallback={<p role="status">…</p>}><PlayCard {...props} /></Suspense></LazyPanelBoundary>;
}
// Shown only once the engine is on, which is a download of its own; the
// placeholder holds the strip's height so the board does not jump.
export function DeferredPhoneEngineStrip(props: PhoneEngineStripProps) {
  return <LazyPanelBoundary><Suspense fallback={<div className="phone-engine-strip phone-engine-strip-loading" aria-hidden="true" />}><PhoneStrip {...props} /></Suspense></LazyPanelBoundary>;
}
// The editor's code loads on first use, but its closed shape is on screen from
// the start: it sits under the move tree, and appearing a beat later shrank the
// tree after it had scrolled to the current move, leaving that move below the
// fold. So the styles load with the page and the placeholder is the same closed
// <details>, one line high, until the real one replaces it.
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
