/** Utility modules kept out of startup; `preloadDeferredUi` loads them once the page is idle. */
import { deferredModule } from './deferredModule';

export const gameExportModule = deferredModule(() => import('./gameExport'));

/** The saved library's reading and writing; `useGameLibrary` loads it right after first paint. */
export const libraryActionsModule = deferredModule(() => import('./libraryActions'));

/** Building a review from its searches; loaded when a review starts. */
export const reviewArtifactsModule = deferredModule(() => import('./reviewArtifacts'));

/** A review's searching: what to search next and how each result counts; loaded when a review starts. */
export const reviewRunModule = deferredModule(() => import('./reviewRun'));

/** Reading a shared link; `main.tsx` loads it before the first render of a visit that has one. */
export const sharedLinkPlanModule = deferredModule(() => import('./sharedLinkPlan'));

/** The import worker's client; loaded on idle so an import starts its worker at once. */
export const directImportModule = deferredModule(() => import('./directImport'));

/** The engine's protocol (`useEngine` keeps the React state); loaded on idle or when the engine is first enabled. */
export const engineSessionModule = deferredModule(() => import('./engineSession'));

export const deferredUtilityModules = [gameExportModule, libraryActionsModule, reviewArtifactsModule, reviewRunModule, directImportModule, engineSessionModule];
