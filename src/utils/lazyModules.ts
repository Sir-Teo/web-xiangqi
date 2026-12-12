/** Utility modules kept out of startup; `preloadDeferredUi` loads them once the page is idle. */
import { deferredModule } from './deferredModule';

export const gameExportModule = deferredModule(() => import('./gameExport'));

/** The saved library's reading and writing; `useGameLibrary` loads it right after first paint. */
export const libraryActionsModule = deferredModule(() => import('./libraryActions'));

/** Building a review from its searches; loaded when a review starts. */
export const reviewArtifactsModule = deferredModule(() => import('./reviewArtifacts'));

export const deferredUtilityModules = [gameExportModule, libraryActionsModule, reviewArtifactsModule];
