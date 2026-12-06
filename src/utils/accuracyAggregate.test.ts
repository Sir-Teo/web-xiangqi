import { describe, expect, it } from 'vitest';
import {
    MAX_WEIGHT,
    MAX_WINDOW,
    MIN_WEIGHT,
    MIN_WINDOW,
    aggregateAccuracy,
    harmonicMean,
    standardDeviation,
    volatilityWeights,
    weightedMean,
} from './accuracyAggregate';

describe('accuracy aggregation', () => {
    it('has no opinion about an empty game', () => {
        expect(aggregateAccuracy([], [])).toBeNull()
        expect(volatilityWeights([])).toEqual([])
        expect(volatilityWeights([50])).toEqual([])
    })

    it('returns one weight per move, not per position', () => {
        const series = Array.from({ length: 41 }, (_, i) => 50 + Math.sin(i) * 10)
        expect(volatilityWeights(series)).toHaveLength(40)
    })

    it('scales the volatility window with the length of the game', () => {
        // Moves before the first full window borrow the opening window, so the run of
        // equal leading weights is window size - 1. A gentle series keeps weights below MAX_WEIGHT.
        const leadingRun = (weights: number[]) => {
            let run = 1;
            while (run < weights.length && weights[run] === weights[0]) run += 1;
            return run;
        };
        const series = (length: number) =>
            Array.from({ length }, (_, i) => 50 + Math.sin(i * 1.7) * 5);

        expect(leadingRun(volatilityWeights(series(30)))).toBe(2);   // floor(30/10) = 3
        expect(leadingRun(volatilityWeights(series(60)))).toBe(5);   // floor(60/10) = 6
        expect(leadingRun(volatilityWeights(series(100)))).toBe(7);  // 10, held at MAX_WINDOW = 8
    });

    it('keeps every weight inside the clamp', () => {
        const wild = Array.from({ length: 60 }, (_, i) => (i % 2 === 0 ? 0 : 100))
        const flat = Array.from({ length: 60 }, () => 50)
        for (const weight of volatilityWeights(wild)) {
            expect(weight).toBeLessThanOrEqual(MAX_WEIGHT)
            expect(weight).toBeGreaterThanOrEqual(MIN_WEIGHT)
        }
        expect(volatilityWeights(flat).every(weight => weight === MIN_WEIGHT)).toBe(true)
    })

    it('weighs a move played during a swing above one played in a dead position', () => {
        // Quiet for thirty moves, then the game turns over.
        const series = [...Array.from({ length: 30 }, () => 50), ...Array.from({ length: 30 }, (_, i) => 50 + i * 1.6)];
        const weights = volatilityWeights(series)
        const quiet = weights[5] as number;
        const swinging = weights[45] as number;
        expect(swinging).toBeGreaterThan(quiet)
    })

    it('scores a mistake made in a sharp position above one made in a dead one', () => {
        const accuracies = [95, 55];
        const flat = [MIN_WEIGHT, MIN_WEIGHT];
        const sharpOnTheSecondMove = [MIN_WEIGHT, 8];

        const evenly = aggregateAccuracy(accuracies, flat) as number;
        const weighted = aggregateAccuracy(accuracies, sharpOnTheSecondMove) as number;

        expect(evenly).toBeCloseTo(75, 5)
        expect(weighted).toBeLessThan(evenly)
    })

    it('leaves the harmonic mean available but out of the score', () => {
        // The harmonic half of the published method is deliberately left out: one near-zero move drags it to zero.
        const withZero = [90, 90, 0];
        expect(harmonicMean(withZero) as number).toBeLessThan(1)
        expect(aggregateAccuracy(withZero, [1, 1, 1]) as number).toBeCloseTo(60, 0)
    })

it('clamps the window at both ends, so short and long games both behave', () => {
        // Window is floor(positions / 10), clamped to [MIN_WINDOW, MAX_WINDOW].
        const short = Array.from({ length: 6 }, (_, i) => 50 + i)
        const long = Array.from({ length: 301 }, (_, i) => 50 + (i % 17))

        expect(volatilityWeights(short)).toHaveLength(short.length - 1)
        expect(volatilityWeights(long)).toHaveLength(long.length - 1)

        const shortWeights = volatilityWeights(short)
        expect(new Set(shortWeights).size).toBeGreaterThan(0)
        expect(shortWeights.every(weight => weight >= MIN_WEIGHT && weight <= MAX_WEIGHT)).toBe(true)
        expect(MIN_WINDOW).toBeLessThan(MAX_WINDOW)
    })

    it('never leaves the percentage range', () => {
        expect(aggregateAccuracy([100, 100, 100], [1, 1, 1])).toBeLessThanOrEqual(100)
        expect(aggregateAccuracy([0, 0, 0], [1, 1, 1])).toBeGreaterThanOrEqual(0)
    })

    it('ignores non-finite values rather than poisoning the result', () => {
        expect(weightedMean([90, Number.NaN, 70], [1, 1, 1])).toBeCloseTo(80, 5)
        expect(harmonicMean([Number.NaN, Number.POSITIVE_INFINITY])).toBeNull()
        expect(standardDeviation([])).toBe(0)
        expect(standardDeviation([5, 5, 5])).toBe(0)
    })

    it('falls back to an even weight when a weight is missing', () => {
        expect(weightedMean([50, 100], [])).toBeCloseTo(75, 5)
    })

    it('has no weight to report when nothing finite was passed', () => {
        // Without the `total > 0` guard this returns NaN.
        expect(weightedMean([], [])).toBeNull()
        expect(weightedMean([Number.NaN, Number.POSITIVE_INFINITY], [1, 1])).toBeNull()
    })

    /** Dropping a sliding window would still return the right length (the pad floors the last move), so only the last weight can tell. */
    it('measures the last move rather than padding it', () => {
        const quiet = Array.from({ length: 54 }, () => 50)
        const series = [...quiet, 50, 90, 10, 90, 10, 90]
        const weights = volatilityWeights(series)
        expect(weights).toHaveLength(series.length - 1)
        expect(weights[weights.length - 1]).toBeGreaterThan(MIN_WEIGHT)
        // The quiet stretch stays at the floor, so the value above came from the final window.
        expect(weights[20]).toBe(MIN_WEIGHT)
    })
})
