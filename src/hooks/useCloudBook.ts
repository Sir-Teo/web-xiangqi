import { readCloudResponse } from '../utils/cloudResponse';
import { useCallback, useEffect, useState } from 'react';
import {
    CloudBookCache,
    buildCloudBookUrl,
    parseCloudBookResponse,
    type CloudBookMove,
} from '../utils/cloudBook';

export type CloudBookStatus = 'off' | 'loading' | 'ok' | 'unknown' | 'error';

export interface CloudBookState {
    status: CloudBookStatus;
    moves: CloudBookMove[];
    /** The position the reading is for, so a stale answer is never drawn. */
    fen: string;
}

/** Long enough that stepping through a game asks once per pause, not per ply. */
const CLOUD_BOOK_DEBOUNCE_MS = 350;
/** Past this, assume no answer. */
const CLOUD_BOOK_TIMEOUT_MS = 8000;

const cache = new CloudBookCache(200);

/**
 * chessdb.cn cloud book reading for `fen`, fetched only while `enabled`. Answers are
 * cached per FEN for the page's life; failures are not, so they retry.
 */
export function useCloudBook(fen: string, enabled: boolean): CloudBookState & { retry: () => void } {
    const [state, setState] = useState<CloudBookState>({ status: 'off', moves: [], fen });
    const [attempt, setAttempt] = useState(0);
    const retry = useCallback(() => setAttempt(value => value + 1), []);

    useEffect(() => {
        if (!enabled) {
            setState({ status: 'off', moves: [], fen });
            return;
        }
        const cached = cache.get(fen);
        if (cached) {
            setState(cached.status === 'ok'
                ? { status: 'ok', moves: cached.moves, fen }
                : { status: 'unknown', moves: [], fen });
            return;
        }

        setState({ status: 'loading', moves: [], fen });
        const controller = new AbortController();
        let timeout: number | null = null;
        const timer = window.setTimeout(async () => {
            timeout = window.setTimeout(() => {
                // A deadline is a visible failure; cleanup cancellation is silent.
                controller.abort();
                setState({ status: 'error', moves: [], fen });
            }, CLOUD_BOOK_TIMEOUT_MS);
            try {
                const response = await fetch(buildCloudBookUrl(fen), { signal: controller.signal, cache: 'no-store' });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const reading = parseCloudBookResponse(await readCloudResponse(response));
                if (controller.signal.aborted) return;
                if (reading.status === 'unreadable') throw new Error('unreadable reply');
                cache.set(fen, reading);
                if (controller.signal.aborted) return;
                setState(reading.status === 'ok'
                    ? { status: 'ok', moves: reading.moves, fen }
                    : { status: 'unknown', moves: [], fen });
            } catch {
                if (controller.signal.aborted) return;
                setState({ status: 'error', moves: [], fen });
            } finally {
                if (timeout !== null) window.clearTimeout(timeout);
            }
        }, CLOUD_BOOK_DEBOUNCE_MS);

        return () => {
            window.clearTimeout(timer);
            if (timeout !== null) window.clearTimeout(timeout);
            controller.abort();
        };
    }, [enabled, fen, attempt]);

    return { ...state, retry };
}
