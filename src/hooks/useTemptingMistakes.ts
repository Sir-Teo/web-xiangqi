import { useEffect, useState } from 'react';
import { deferredModule } from '../utils/deferredModule';
import type { MoveTreePathNode } from '../utils/moveTreePath';
import type { ReviewSummary } from '../utils/review';

const temptingModule = deferredModule(() => import('../utils/temptingMistakes'));
const NONE: ReadonlyMap<number, number> = new Map();

/** The finished review's tempting mistakes; empty until the human move network has answered. */
export function useTemptingMistakes(
  summary: ReviewSummary | null, treeNodes: Record<string, MoveTreePathNode | undefined> | undefined, rootFen: string | undefined,
): ReadonlyMap<number, number> {
  const [found, setFound] = useState<{ summary: ReviewSummary; tempting: ReadonlyMap<number, number> } | null>(null);
  const ready = Boolean(treeNodes && rootFen) && Boolean(summary?.keyMoments.some((moment) => moment.quality !== 'inaccuracy'));
  useEffect(() => {
    if (!ready || !summary) return;
    let stale = false;
    temptingModule.load().then((module) => module.findTemptingMistakes(summary.keyMoments, treeNodes!, rootFen!)).catch(() => NONE)
      .then((tempting) => { if (!stale) setFound({ summary, tempting }); });
    return () => { stale = true; };
    // A line's moves cannot change under a review of it; the tree's notes and evaluations can.
  }, [ready, summary]); // eslint-disable-line react-hooks/exhaustive-deps
  return found && found.summary === summary ? found.tempting : NONE;
}
