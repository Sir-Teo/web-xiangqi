/**
 * Game accuracy from per-move accuracies, weighted by volatility (Lichess's shape):
 * moves played while winning chances swing count for more than quiet ones.
 * The harmonic-mean half is not used: without a known input floor, one near-zero
 * move drags the whole game towards zero. Kept in step with web-chess's copy.
 */

/** Lichess clamps the window to this range; n/10 for a normal game. */
export const MIN_WINDOW = 2
export const MAX_WINDOW = 8

/** And clamps each weight, so a flat game still counts and a wild one is bounded. */
export const MIN_WEIGHT = 0.5
export const MAX_WEIGHT = 12

function isFiniteNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

export function standardDeviation(values: number[]): number {
    if (values.length === 0) return 0
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
    return Math.sqrt(variance);
}

/**
 * One weight per move. `winPercents` includes the start position (n moves, n + 1
 * entries). Early moves borrow the opening window rather than a shorter, steadier one.
 */
export function volatilityWeights(winPercents: number[]): number[] {
    const moves = Math.max(0, winPercents.length - 1);
    if (moves === 0) return []

    const windowSize = Math.min(MAX_WINDOW, Math.max(MIN_WINDOW, Math.floor(winPercents.length / 10)));
    const windows: number[][] = [];
    const opening = winPercents.slice(0, windowSize);
    for (let i = 0; i < windowSize - 2; i++) windows.push(opening);
    for (let start = 0; start + windowSize <= winPercents.length; start++) {
        windows.push(winPercents.slice(start, start + windowSize));
    }

    const weights = windows
        .slice(0, moves)
        .map((window) => Math.min(MAX_WEIGHT, Math.max(MIN_WEIGHT, standardDeviation(window))));

    // A game shorter than one window has no sliding windows; weight those moves evenly.
    while (weights.length < moves) weights.push(MIN_WEIGHT);
    return weights;
}

export function weightedMean(values: number[], weights: number[]): number | null {
    let weighted = 0;
    let total = 0;
    for (const [index, value] of values.entries()) {
        if (!isFiniteNumber(value)) continue
        const weight = isFiniteNumber(weights[index]) ? weights[index] : MIN_WEIGHT;
        weighted += value * weight;
        total += weight;
    }
    return total > 0 ? weighted / total : null;
}

/** Not used by `aggregateAccuracy` until its input floor is settled. */
export function harmonicMean(values: number[]): number | null {
    let total = 0;
    let count = 0;
    for (const value of values) {
        if (!isFiniteNumber(value)) continue
        total += 1 / Math.max(value, 0.01);
        count += 1;
    }
    return count > 0 ? count / total : null;
}

/** One player's game accuracy: the volatility-weighted mean, clamped to 0..100. */
export function aggregateAccuracy(accuracies: number[], weights: number[]): number | null {
    if (accuracies.length === 0) return null;
    const weighted = weightedMean(accuracies, weights);
    if (weighted === null) return null;
    return Math.max(0, Math.min(100, weighted));
}
