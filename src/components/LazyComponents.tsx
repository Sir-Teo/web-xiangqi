/**
 * Parts of the page that appear only after something happens: a game ends, a notice is
 * raised, a dialog or menu opens, a first-time player gets the guide, a study grows branches
 * carries saved analysis or notes. (The autosave recovery dialog stays in startup: it is
 * what a returning reader sees first.) Each loads as its own chunk, so startup carries none of
 * them; `preloadDeferredUi` fetches them once the page is idle, so they are ready before
 * they are needed and appear without a gap.
 */
import { lazy, Suspense, type ComponentProps } from 'react';
import type { NoticeStackProps } from './shell/NoticeStack';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import { deferredUiLoaders as loaders } from './deferredUi';
import { useI18n } from '../i18n/react';
import './GameMetadataEditor.css';
import '../i18n/messages/en/studyStartup';

const Notices = lazy(() => loaders.notices().then(module => ({ default: module.NoticeStack })));
const GameOver = lazy(() => loaders.gameOver().then(module => ({ default: module.GameOverModal })));
const Practice = lazy(() => loaders.practice().then(module => ({ default: module.StudyPracticeDialog })));
const Guide = lazy(() => loaders.guide().then(module => ({ default: module.BeginnerGuide })));
const MainLine = lazy(() => loaders.mainLine().then(module => ({ default: module.StudyMainLineControls })));
const StudyAnalysis = lazy(() => loaders.studyAnalysis().then(module => ({ default: module.StudyAnalysisCard })));
const Notes = lazy(() => loaders.studyNotes().then(module => ({ default: module.StudyNotes })));
const GameDetails = lazy(() => loaders.gameDetails().then(module => ({ default: module.GameMetadataEditor })));
const PositionResult = lazy(() => loaders.positionResult().then(module => ({ default: module.PositionResultEditor })));
const Share = lazy(() => loaders.shareMenu().then(module => ({ default: module.ShareMenu })));
const ActionMenu = lazy(() => loaders.actionMenu().then(module => ({ default: module.BoardActionMenu })));

/** The stack's row stays in the layout; its notices load the first time one is raised. */
export function LazyNoticeStack(props: NoticeStackProps) {
  const empty = <div className="app-notice-stack" />;
  const anyNotice = Boolean(props.discardedAutoSave || props.libraryUndo || props.deleteUndo || props.moveCapacityError
    || (props.saveFailedToast && props.librarySaveError) || (props.recoveryProblems.length > 0 && !props.autoSaveRecovery)
    || props.autoSaveIssue || props.emptySavedStudy);
  if (!anyNotice) return empty;
  return <LazyPanelBoundary fallback={empty}><Suspense fallback={empty}><Notices {...props} /></Suspense></LazyPanelBoundary>;
}

export function LazyGameOverModal(props: ComponentProps<typeof GameOver>) {
  return <LazyPanelBoundary><Suspense fallback={null}><GameOver {...props} /></Suspense></LazyPanelBoundary>;
}

export function LazyStudyPracticeDialog(props: ComponentProps<typeof Practice>) {
  return <LazyPanelBoundary><Suspense fallback={null}><Practice {...props} /></Suspense></LazyPanelBoundary>;
}

export function LazyShareMenu(props: ComponentProps<typeof Share>) {
  return <LazyPanelBoundary><Suspense fallback={null}><Share {...props} /></Suspense></LazyPanelBoundary>;
}

export function LazyBoardActionMenu(props: ComponentProps<typeof ActionMenu>) {
  return <LazyPanelBoundary><Suspense fallback={null}><ActionMenu {...props} /></Suspense></LazyPanelBoundary>;
}

export function LazyBeginnerGuide(props: ComponentProps<typeof Guide>) {
  return <LazyPanelBoundary><Suspense fallback={props.compact ? <div className="beginner-guide-loading" aria-hidden="true" /> : null}><Guide {...props} /></Suspense></LazyPanelBoundary>;
}

/** Its closed heading is on screen from the start, so the placeholder is that heading. */
export function LazyGameMetadataEditor(props: ComponentProps<typeof GameDetails>) {
  const { t } = useI18n();
  const closed = <details className="game-metadata"><summary>{t('studyUi.metadata.summary')}</summary></details>;
  return <LazyPanelBoundary fallback={closed}><Suspense fallback={closed}><GameDetails {...props} /></Suspense></LazyPanelBoundary>;
}

export function LazyPositionResultEditor(props: ComponentProps<typeof PositionResult>) {
  return <LazyPanelBoundary><Suspense fallback={null}><PositionResult {...props} /></Suspense></LazyPanelBoundary>;
}

export function LazyStudyMainLineControls(props: ComponentProps<typeof MainLine>) {
  return <LazyPanelBoundary><Suspense fallback={null}><MainLine {...props} /></Suspense></LazyPanelBoundary>;
}

/** The notes finder shows nothing until the study has a note, so it loads with the first one. */
export function LazyStudyNotes(props: ComponentProps<typeof Notes>) {
  if (props.notes.length === 0) return null;
  return <LazyPanelBoundary><Suspense fallback={null}><Notes {...props} /></Suspense></LazyPanelBoundary>;
}

export function LazyStudyAnalysisCard(props: ComponentProps<typeof StudyAnalysis>) {
  return <LazyPanelBoundary><Suspense fallback={null}><StudyAnalysis {...props} /></Suspense></LazyPanelBoundary>;
}
