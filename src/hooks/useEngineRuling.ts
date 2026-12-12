/**
 * The engine's ruling on a repetition, labelled "Asian rules (approximate)": asked once the
 * position on the board has occurred a third time, which is when Pikafish's rules code rules
 * (`rulejudge`, `utils/engineRuleJudge.ts`). Only an engine already running answers; nothing
 * boots the engine for this. The words and the reply reader load with the first ruling.
 */
import { useEffect, useRef, useState } from 'react';
import { BoundedLruCache } from '../utils/boundedCache';
import type { Translate } from '../i18n/core';
import type { Side } from '../utils/xiangqi';
import type { GameResult } from './useXiangqi';
import type { EngineRuleJudgement, RulingGameOverReason } from '../utils/engineRuling';

type RulingModule = typeof import('../utils/engineRuling');

/** Asks the running engine to rule on a `position` command: its `rulejudge` line, or null. */
export type RuleJudgeRequest = (positionCommand: string) => Promise<string | null>;

export interface EngineRuling {
    /** `off`: not asked (no third occurrence, or no engine running). */
    status: 'off' | 'checking' | 'ok' | 'unavailable';
    /** The `position` command the ruling is for. */
    key: string;
    text: string | null;
    /** What the ruling is and how far to trust it, once its words have loaded. */
    about: string | null;
    /** The result the ruling gives the game, or null without a claim. */
    result: GameResult;
    reason: RulingGameOverReason | null;
}

/** Rulings depend only on the moves, so a line ruled on once is not asked again. */
const rulings = new BoundedLruCache<EngineRuleJudgement>(100);
let rulingModule: Promise<RulingModule> | null = null;
const loadRulingModule = () => (rulingModule ??= import('../utils/engineRuling'));
/** Fetches the ruling's code and words ahead of the third occurrence. */
export function preloadEngineRuling(): void {
    void loadRulingModule().catch(() => { rulingModule = null; });
}

export function useEngineRuling(
    positionCommand: string,
    sideToMove: Side,
    wanted: boolean,
    request: RuleJudgeRequest | null,
    t: Translate,
): EngineRuling {
    const [state, setState] = useState<{ key: string; status: EngineRuling['status']; judgement?: EngineRuleJudgement }>(
        { key: positionCommand, status: 'off' });
    const moduleRef = useRef<RulingModule | null>(null);

    useEffect(() => {
        if (!wanted || !request) {
            setState({ key: positionCommand, status: 'off' });
            return;
        }
        let cancelled = false;
        const known = rulings.get(positionCommand);
        setState(known && moduleRef.current
            ? { key: positionCommand, status: 'ok', judgement: known }
            : { key: positionCommand, status: 'checking' });
        void loadRulingModule().then(async (module) => {
            moduleRef.current = module;
            const judgement = known ?? module.parseEngineRuleJudge((await request(positionCommand)) ?? '');
            if (cancelled) return;
            if (!judgement) {
                setState({ key: positionCommand, status: 'unavailable' });
                return;
            }
            rulings.set(positionCommand, judgement);
            setState({ key: positionCommand, status: 'ok', judgement });
        }, () => {
            // Offline without the chunk: the local verdict stands alone.
            if (!cancelled) setState({ key: positionCommand, status: 'unavailable' });
        });
        return () => { cancelled = true; };
    }, [positionCommand, request, wanted]);

    const module = moduleRef.current;
    const known = state.key === positionCommand ? state : null;
    // Asked but not yet answered, including the render before the effect runs, so a computer
    // move waiting on the ruling never starts in between.
    const status: EngineRuling['status'] = !wanted || !request ? 'off'
        : !known ? 'checking'
            : known.status === 'ok' && !(known.judgement && module) ? 'checking'
                : known.status === 'off' ? 'checking' : known.status;
    const about = module ? module.rulingAboutText(t) : null;
    if (status === 'ok' && known?.judgement && module) {
        return {
            status,
            key: positionCommand,
            text: module.rulingText(known.judgement, sideToMove, t),
            about,
            result: module.rulingResult(known.judgement, sideToMove),
            reason: module.rulingGameOverReason(known.judgement),
        };
    }
    const text = module && status !== 'off' ? module.rulingStatusText(status === 'ok' ? 'checking' : status, t) : null;
    return { status, key: positionCommand, text, about, result: null, reason: null };
}
