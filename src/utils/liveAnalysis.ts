/**
 * What the engine's streaming lines mean for the position on screen. The lines live in an
 * external store (`useEngine`); views that show them read these through `useLiveAnalysis`,
 * so a batch of engine output re-renders those views and not App.
 */
import type { PvLine, WdlStats } from '../hooks/useEngine';
import type { Translate } from '../i18n/core';
import type { CloudPvReading } from './cloudPv';
import type { Side } from './xiangqi';
import { parseAnalysisTag, parseThreatTag } from './engineTags';
import { parseCandidateTag } from './candidateSearch';
import { evaluationKindOverride, formatEvaluationText, type EvaluationScoreKind } from './engineEvalReading';
import { formatRedPovEngineScore, normalizeEvalForSide, normalizeScoreBoundForSide, normalizeWdlForSide } from './engineScore';
import { CLOUD_BOOK_SITE_NAME } from './cloudBook';
import '../i18n/messages/en/appStartup';

/** The search the board is showing, from App's state; a line from any other search is ignored. */
export interface LiveAnalysisInputs {
    engineEnabled: boolean;
    analysisRequestKey: string;
    /** The candidate comparison on screen, or null. */
    candidate: { key: string; moves: readonly string[] } | null;
    threatActive: boolean;
    spotlightPvIndex: number | null;
}

export interface LiveAnalysisReading {
    /** This position's analysis lines. */
    current: PvLine[];
    /** The compared candidates' lines, while a comparison is on screen. */
    candidates: PvLine[];
    /** The lines the board draws and the Keep button keeps: the candidates' while comparing. */
    analysisLines: PvLine[];
    threatMove: string | null;
    spotlight: PvLine | null;
    top: PvLine | null;
}

const NO_LINES: PvLine[] = [];

export function readLiveAnalysis(lines: readonly PvLine[], inputs: LiveAnalysisInputs): LiveAnalysisReading {
    const { engineEnabled, analysisRequestKey, candidate, threatActive, spotlightPvIndex } = inputs;
    const current = engineEnabled ? lines.filter((pv) => parseAnalysisTag(pv.searchTag)?.requestKey === analysisRequestKey) : NO_LINES;
    const candidates = engineEnabled && candidate
        ? lines.filter((pv) => parseCandidateTag(pv.searchTag) === candidate.key && candidate.moves.includes(pv.moves[0]))
        : NO_LINES;
    // The threat search evaluates another position (the move passed), so it stays apart.
    const threat = engineEnabled && threatActive
        ? lines.find((pv) => parseThreatTag(pv.searchTag)?.requestKey === analysisRequestKey) ?? null
        : null;
    return {
        current,
        candidates,
        analysisLines: candidate ? candidates : current,
        threatMove: threat?.moves[0] ?? null,
        spotlight: spotlightPvIndex == null ? null : current[spotlightPvIndex] ?? null,
        top: current[0] ?? null,
    };
}

/** What the eval bar, the phone's chip and strip, and the graph and WDL bar show. */
export interface EvalDisplayContext {
    engineEnabled: boolean;
    isReady: boolean;
    engineRequired: boolean;
    engineDetailEnabled: boolean;
    sideToMove: Side;
    candidateActive: boolean;
    threatActive: boolean;
    /** The position's stored evaluation, shown when no live line is. */
    storedScore: number | undefined;
    storedKind: EvaluationScoreKind | undefined;
    /** The cloud book's line for this position; it stands in while the engine downloads. */
    cloudPv: { status: string; line: CloudPvReading | null };
    t: Translate;
}

export interface EvalDisplay {
    displayEvalScore: number | null;
    displayEvalScoreKind: EvaluationScoreKind | undefined;
    displayEvalBoundText: string | undefined;
    displayWdl: WdlStats | null;
    shouldShowWdlBar: boolean;
    evalBarScore: number | null;
    evalBarText: string | null;
    evalBarSource: string | undefined;
    displayEvalClass: '' | 'eval-positive' | 'eval-negative';
    liveEvalLabel: string | undefined;
    cloudStandIn: CloudPvReading | null;
    phoneStripPv: string[] | null;
    /** Waiting for the engine (AI play needs the same download). */
    mobileEngineLoading: boolean;
}

export function readEvalDisplay(reading: LiveAnalysisReading, context: EvalDisplayContext): EvalDisplay {
    const { engineEnabled, isReady, engineRequired, engineDetailEnabled, sideToMove, candidateActive, threatActive, t } = context;
    const top = reading.top;
    const liveEvalScore = top?.score ?? null;
    const displayEvalScore = typeof liveEvalScore === 'number' ? normalizeEvalForSide(liveEvalScore, sideToMove) : null;
    const displayEvalScoreKind = liveEvalScore === null ? undefined
        : evaluationKindOverride(liveEvalScore, top?.scoreStr.includes('M') ? 'mate' : 'cp');
    // WDL from the same position-tagged PV as the eval, so a stale search cannot paint
    // the new position's bar.
    const displayWdl = threatActive || candidateActive ? null : normalizeWdlForSide(top?.wdl ?? null, sideToMove);
    const shouldShowWdlBar = engineEnabled && !candidateActive && (engineDetailEnabled || displayWdl !== null);
    const currentEvalText = top ? formatRedPovEngineScore(top, sideToMove) : null;
    const redPerspectiveEvalText = currentEvalText ? t('app.eval.redPov', { score: currentEvalText }) : null;
    const displayEvalBound = normalizeScoreBoundForSide(top?.bound, sideToMove);
    const displayEvalBoundText = top?.bounded
        ? t(displayEvalBound === 'lower' ? 'app.eval.boundLower' : displayEvalBound === 'upper' ? 'app.eval.boundUpper' : 'app.eval.bound')
        : undefined;
    // With no live line (mate, idle after review), fall back to the stored eval; not while
    // comparing candidates or showing a threat, where "—" is intentional.
    const storedEvalScore = !top && !candidateActive && !threatActive && typeof context.storedScore === 'number'
        ? context.storedScore : null;
    // While the engine downloads, an opted-in cloud line stands in for the eval (marked
    // as the cloud's) until the engine reports.
    const engineStillLoading = engineEnabled && !isReady;
    const cloudPv = context.cloudPv;
    const cloudStandIn = engineStillLoading && displayEvalScore === null && storedEvalScore === null
        && cloudPv.status === 'ok' && cloudPv.line ? cloudPv.line : null;
    const cloudStandInScore = cloudStandIn ? (sideToMove === 'b' ? -cloudStandIn.score : cloudStandIn.score) : null;
    const evalBarScore = displayEvalScore ?? storedEvalScore ?? cloudStandInScore;
    const evalBarText = currentEvalText
        ?? (storedEvalScore !== null ? formatEvaluationText(storedEvalScore, 1, context.storedKind)
            : cloudStandInScore !== null ? formatEvaluationText(cloudStandInScore, 1) : null);
    const liveEvalLabel = currentEvalText
        ? displayEvalBoundText
            ? t('app.eval.liveBound', { eval: redPerspectiveEvalText ?? '', bound: displayEvalBoundText })
            : t('app.eval.live', { eval: redPerspectiveEvalText ?? '' })
        : cloudStandIn && evalBarText ? t('app.eval.cloud', { site: CLOUD_BOOK_SITE_NAME, eval: evalBarText })
        : evalBarText ? t('app.eval.stored', { eval: evalBarText }) : undefined;
    return {
        displayEvalScore,
        displayEvalScoreKind,
        displayEvalBoundText,
        displayWdl,
        shouldShowWdlBar,
        evalBarScore,
        evalBarText,
        evalBarSource: cloudStandIn ? t('app.eval.cloudSource') : undefined,
        displayEvalClass: evalBarScore === null ? '' : evalBarScore > 0 ? 'eval-positive' : evalBarScore < 0 ? 'eval-negative' : '',
        liveEvalLabel,
        cloudStandIn,
        phoneStripPv: threatActive || candidateActive ? null : top?.moves ?? null,
        mobileEngineLoading: engineRequired && !isReady && (!engineEnabled || displayEvalScore === null),
    };
}

/** Field by field, over the fields a view picked; a WDL or line that reads the same counts as the same. */
export function sameEvalDisplay<T extends Partial<EvalDisplay>>(left: T, right: T): boolean {
    for (const key of Object.keys(left) as (keyof T & keyof EvalDisplay)[]) {
        const a = left[key];
        const b = right[key];
        if (a === b) continue;
        if (key === 'displayWdl') {
            const x = a as WdlStats | null;
            const y = b as WdlStats | null;
            if (x && y && x.win === y.win && x.draw === y.draw && x.loss === y.loss) continue;
        } else if (key === 'phoneStripPv') {
            const x = a as string[] | null;
            const y = b as string[] | null;
            if (x && y && x.length === y.length && x.every((move, index) => move === y[index])) continue;
        }
        return false;
    }
    return true;
}

/**
 * The evaluation a save records for the position: the live one, unless the live line is
 * only a bound, when the position's stored exact reading stays.
 */
export function readSnapshotEval(reading: LiveAnalysisReading, sideToMove: Side, stored: { evalScore?: number; evalScoreKind?: EvaluationScoreKind } | undefined) {
    const top = reading.top;
    if (top?.bounded) return { score: stored?.evalScore, kind: stored?.evalScoreKind };
    if (!top) return { score: undefined, kind: undefined };
    return {
        score: normalizeEvalForSide(top.score, sideToMove),
        kind: evaluationKindOverride(top.score, top.scoreStr.includes('M') ? 'mate' : 'cp'),
    };
}
