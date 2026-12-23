/** Loaders for the on-demand parts in `LazyComponents`, and their idle-time preload. */
import { deferredUtilityModules } from '../utils/lazyModules';

export const deferredUiLoaders = {
  notices: () => import('./shell/NoticeStack'),
  gameOver: () => import('./GameOverModal'),
  practice: () => import('./StudyPracticeDialog'),
  shareMenu: () => import('./shell/ShareMenu'),
  actionMenu: () => import('./BoardActionMenu'),
  guide: () => import('./BeginnerGuide'),
  mainLine: () => import('./Controls/StudyMainLineControls'),
  studyAnalysis: () => import('./StudyAnalysisCard'),
  gameDetails: () => import('./GameMetadataEditor'),
  positionResult: () => import('./PositionResultEditor'),
  studyNotes: () => import('./StudyNotes'),
};

let preloaded = false;
/** Fetch every deferred part once the browser has nothing better to do, and warm up the first tap. */
export function preloadDeferredUi(renderAgain: () => void): void {
  if (preloaded || typeof window === 'undefined') return;
  preloaded = true;
  const run = () => {
    for (const load of Object.values(deferredUiLoaders)) void load().catch(() => undefined);
    for (const module of deferredUtilityModules) void module.load().catch(() => undefined);
    void import('./firstTap').then(({ warmFirstTap }) => warmFirstTap(renderAgain), () => undefined);
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 4000 });
  else globalThis.setTimeout(run, 1500);
}
