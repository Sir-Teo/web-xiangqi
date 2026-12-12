/**
 * Items shared to the installed app arrive as a POST, which GitHub Pages cannot answer, so
 * `public/coi-sw.js` stores them in Cache Storage and opens the app with `?share-target=<id>`.
 * The page reads them here once and clears the store. The names below are repeated in the
 * worker; `shareTarget.test.ts` runs the worker's code against this reader.
 */
import type { IncomingDelivery } from './incomingRoute';

export const SHARE_TARGET_CACHE = 'web-xiangqi-share-target';
export const SHARE_TARGET_PARAM = 'share-target';
/** The worker keeps at most this many files from one share. */
export const MAX_SHARED_FILES = 8;

/** Where a part of share `id` is stored: `meta` (JSON) or a file's index. */
export function shareStashKey(scope: string, id: string, part: string | number): string {
    return new URL(`share-target/${id}/${part}`, scope).href;
}

type StashMeta = { title?: unknown; text?: unknown; url?: unknown; files?: unknown };

const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

/**
 * The share stored under `id`, or null when there is none (already picked up, or the worker could
 * not store it). Clears the store either way, so a share opens once. Never throws.
 */
export async function takeSharedStash(id: string, scope: string, storage: CacheStorage | undefined = globalThis.caches): Promise<IncomingDelivery | null> {
    if (!storage) return null;
    try {
        if (!/^[0-9a-z-]{1,64}$/i.test(id) || !(await storage.has(SHARE_TARGET_CACHE))) return null;
        const cache = await storage.open(SHARE_TARGET_CACHE);
        const metaResponse = await cache.match(shareStashKey(scope, id, 'meta'));
        if (!metaResponse) return null;
        const meta = await metaResponse.json() as StashMeta | null;
        if (!meta || typeof meta !== 'object') return null;
        const listed = Array.isArray(meta.files) ? meta.files.slice(0, MAX_SHARED_FILES) : [];
        const files: File[] = [];
        for (const [index, entry] of listed.entries()) {
            const response = await cache.match(shareStashKey(scope, id, index));
            if (!response) continue;
            const info = entry && typeof entry === 'object' ? entry as { name?: unknown; type?: unknown } : {};
            files.push(new File([await response.blob()], text(info.name) || `shared-${index + 1}`, { type: text(info.type) ?? '' }));
        }
        return { files, title: text(meta.title), text: text(meta.text), url: text(meta.url) };
    } catch {
        return null;
    } finally {
        await storage.delete(SHARE_TARGET_CACHE).catch(() => false);
    }
}
