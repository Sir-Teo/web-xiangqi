/** Utility modules kept out of startup; `preloadDeferredUi` loads them once the page is idle. */
import { deferredModule } from './deferredModule';

export const gameExportModule = deferredModule(() => import('./gameExport'));

/** The saved library's reading and writing; `useGameLibrary` loads it right after first paint. */
export const libraryActionsModule = deferredModule(() => import('./libraryActions'));

/** Building a review from its searches; loaded when a review starts. */
export const reviewArtifactsModule = deferredModule(() => import('./reviewArtifacts'));

/** A review's searching: what to search next and how each result counts; loaded when a review starts. */
export const reviewRunModule = deferredModule(() => import('./reviewRun'));

/** The extra engines a review runs on a desktop; loaded when a review starts. */
export const reviewHelpersModule = deferredModule(() => import('./reviewHelpers'));

/** Reading a shared link; `main.tsx` loads it before the first render of a visit that has one. */
export const sharedLinkPlanModule = deferredModule(() => import('./sharedLinkPlan'));

/** The import worker's client; loaded on idle so an import starts its worker at once. */
export const directImportModule = deferredModule(() => import('./directImport'));

/** The engine's protocol (`useEngine` keeps the React state); loaded on idle or when the engine is first enabled. */
export const engineSessionModule = deferredModule(() => import('./engineSession'));

/** Loading an imported game (`useGameImports` fetches it after first paint, via `useLazyActions`). */
export const gameImportActionsModule = deferredModule(() => import('../hooks/gameImportActions'));

/** The engine panel's commands (`useEngineTools`, fetched after first paint). */
export const engineToolsActionsModule = deferredModule(() => import('../hooks/engineToolsActions'));

/** Copying and saving the game (`useExportActions`, fetched after first paint so a copy keeps the click's activation). */
export const exportActionsModule = deferredModule(() => import('../hooks/exportActions'));

/** Starting and grading Train-tab sessions (`useTrainingQueue`, fetched after first paint). */
export const trainingActionsModule = deferredModule(() => import('../hooks/trainingActions'));
/** What the engine's answers do (`engineOutputActions`, fetched after first paint; the engine answers later). */
export const engineOutputActionsModule = deferredModule(() => import('../hooks/engineOutputActions'));

/** Preparing a large auto-save in a worker; `useAutoSaveRecovery` loads it after first paint. */
export const autoSaveWorkerModule = deferredModule(() => import('./autoSaveWorker'));

/** chessdb.cn's book, line and ruling reads; loaded on idle, and a read waits out its debounce first. */
export const cloudReadsModule = deferredModule(() => import('./cloudReads'));

/** App's board, line and panel commands (`appActions`, fetched after first paint). */
export const appActionsModule = deferredModule(() => import('../hooks/appActions'));

/** Saving the study and deleting moves or saved studies (`useStudyStorage`, fetched after first paint). */
export const studyStorageActionsModule = deferredModule(() => import('../hooks/studyStorageActions'));

export const deferredUtilityModules = [studyStorageActionsModule, appActionsModule, engineOutputActionsModule, gameImportActionsModule, cloudReadsModule, autoSaveWorkerModule, trainingActionsModule, exportActionsModule, engineToolsActionsModule, gameExportModule, libraryActionsModule, reviewArtifactsModule, reviewRunModule, reviewHelpersModule, directImportModule, engineSessionModule];
