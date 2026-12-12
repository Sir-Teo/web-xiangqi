/** Utility modules kept out of startup; `preloadDeferredUi` loads them once the page is idle. */
import { deferredModule } from './deferredModule';

export const gameExportModule = deferredModule(() => import('./gameExport'));

export const deferredUtilityModules = [gameExportModule];
