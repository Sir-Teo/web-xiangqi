import { ASSET_PROGRESS_STEP_BYTES, type EngineAssetProgress } from './engineAssetProgress';

/**
 * When the engine download's progress is worth showing again; used by the engine session.
 */

export function shouldPublishAssetProgress(
    published: EngineAssetProgress | null,
    next: EngineAssetProgress
): boolean {
    if (!published) return true;
    if (next.done !== published.done) return true;
    // A restart goes backwards, which is a change.
    if (next.loaded < published.loaded) return true;
    return next.loaded - published.loaded >= ASSET_PROGRESS_STEP_BYTES;
}
