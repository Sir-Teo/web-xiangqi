import { useEffect, useRef } from 'react';

type EngineSize = { threads: number; hashMB: number };

/**
 * Switches the engine to the review's thread count and table size while a review runs, and
 * back to the analysis settings after (docs/grading.md). Options sent while a search runs
 * are held until the next search starts, so they always reach the first review search.
 */
export function useReviewEngineRegime({ isReady, readySessionId, running, setOption, review, analysis }: {
    isReady: boolean;
    /** A replacement engine boots with the analysis settings. */
    readySessionId: number;
    running: boolean;
    setOption: (name: string, value?: string | number | boolean) => void;
    review: EngineSize;
    analysis: EngineSize;
}) {
    const applied = useRef<{ session: number; review: boolean }>({ session: -1, review: false });
    const { threads: reviewThreads, hashMB: reviewHashMB } = review;
    const { threads: analysisThreads, hashMB: analysisHashMB } = analysis;
    useEffect(() => {
        if (!isReady) return;
        const current = applied.current.session === readySessionId ? applied.current.review : false;
        if (current === running) {
            applied.current = { session: readySessionId, review: running };
            return;
        }
        applied.current = { session: readySessionId, review: running };
        setOption('Threads', running ? reviewThreads : analysisThreads);
        setOption('Hash', running ? reviewHashMB : analysisHashMB);
    }, [analysisHashMB, analysisThreads, isReady, readySessionId, reviewHashMB, reviewThreads, running, setOption]);
}
