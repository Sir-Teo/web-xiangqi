import type { Translate } from '../i18n/core';
import { englishTranslate } from '../i18n/english';
import '../i18n/messages/en/utilsTextStartup';

/**
 * Download progress of the NNUE weights, which the engine needs before it can answer.
 * Worker fetches are invisible to the page, so `templates/pikafish.js` streams the body
 * and posts byte counts out.
 */
export interface EngineAssetProgress {
    /** Bytes decoded so far. */
    loaded: number;
    /** `content-length`, or the final count once it is known; 0 when neither. */
    total: number;
    done: boolean;
}

/** Mebibytes, labelled MB as browsers and file managers do. */
const BYTES_PER_MB = 1024 * 1024;

/**
 * Publish at most once per megabyte, the smallest step the readout shows, to avoid
 * re-rendering on every chunk.
 */
export const ASSET_PROGRESS_STEP_BYTES = BYTES_PER_MB;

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

/** Whole percent downloaded, or null when the size was never declared. */
export function engineDownloadPercent(progress: EngineAssetProgress | null): number | null {
    if (!progress || !Number.isFinite(progress.total) || progress.total <= 0) return null;
    if (!Number.isFinite(progress.loaded) || progress.loaded < 0) return null;
    // `content-length` is the encoded length but `loaded` counts decoded bytes; clamp.
    return Math.max(0, Math.min(100, Math.round((progress.loaded / progress.total) * 100)));
}

function megabytes(bytes: number): string {
    const value = bytes / BYTES_PER_MB;
    // One decimal below 10 MB so the readout moves, without a trailing `.0`.
    if (value >= 10) return `${Math.round(value)}`;
    return value.toFixed(1).replace(/\.0$/, '');
}

/** The readout beside "Loading engine"; null before the first byte and once downloaded. */
export function formatEngineDownload(progress: EngineAssetProgress | null, t: Translate = englishTranslate): string | null {
    if (!progress || progress.done) return null;
    if (!Number.isFinite(progress.loaded) || progress.loaded <= 0) return null;
    if (progress.total > 0) {
        return t('ut.download.partOf', { loaded: megabytes(progress.loaded), total: megabytes(progress.total) });
    }
    return t('ut.download.loaded', { loaded: megabytes(progress.loaded) });
}

/** The same in the shortest form that still says what it is, for a phone. */
export function formatEngineDownloadShort(progress: EngineAssetProgress | null): string | null {
    const percent = engineDownloadPercent(progress);
    if (!progress || progress.done) return null;
    if (percent === null) {
        return Number.isFinite(progress.loaded) && progress.loaded > 0 ? `${megabytes(progress.loaded)}MB` : null;
    }
    // "0%" says less than the word it would replace.
    return percent > 0 ? `${percent}%` : null;
}
