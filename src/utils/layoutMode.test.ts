import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    isSideTabShown,
    MOBILE_LAYOUT_QUERY,
    resolveLayoutMode,
    sideTabPanel,
    TWO_COLUMN_BREAKPOINT_PX,
    TWO_COLUMN_LAYOUT_QUERY,
    type SideTabVisibility,
} from './layoutMode';

/** A tiny media-query evaluator for the queries above: width, height and pointer only. */
function viewport(width: number, height: number, coarse = false) {
    return (query: string) => query.split(',').some((part) => part.trim().split(/\s+and\s+/).every((feature) => {
        const match = /^\((max|min)-(width|height):\s*([\d.]+)px\)$/.exec(feature.trim());
        if (match) {
            const value = match[2] === 'width' ? width : height;
            return match[1] === 'max' ? value <= Number(match[3]) : value >= Number(match[3]);
        }
        if (feature.trim() === '(pointer: coarse)') return coarse;
        throw new Error(`Unknown feature ${feature}`);
    }));
}

describe('resolveLayoutMode', () => {
    it('picks phone, two columns or three by width', () => {
        expect(resolveLayoutMode(viewport(390, 844, true))).toBe('phone');
        expect(resolveLayoutMode(viewport(900, 1000))).toBe('phone');
        expect(resolveLayoutMode(viewport(901, 800))).toBe('two-column');
        expect(resolveLayoutMode(viewport(1024, 768))).toBe('two-column');
        expect(resolveLayoutMode(viewport(1180, 820))).toBe('two-column');
        expect(resolveLayoutMode(viewport(1199, 800))).toBe('two-column');
        expect(resolveLayoutMode(viewport(TWO_COLUMN_BREAKPOINT_PX, 800))).toBe('three-column');
        expect(resolveLayoutMode(viewport(1280, 720))).toBe('three-column');
        expect(resolveLayoutMode(viewport(1920, 1080))).toBe('three-column');
    });

    it('keeps landscape phones on the phone layout', () => {
        expect(resolveLayoutMode(viewport(844, 390, true))).toBe('phone');
        expect(resolveLayoutMode(viewport(932, 430, true))).toBe('phone');
        // A short desktop window with a mouse is not a phone.
        expect(resolveLayoutMode(viewport(940, 480))).toBe('two-column');
    });

    it('stops the two-column query short of the breakpoint', () => {
        expect(TWO_COLUMN_LAYOUT_QUERY).toBe('(max-width: 1199.98px)');
    });
});

describe('the stylesheet', () => {
    const css = readFileSync(join(__dirname, '..', 'App.css'), 'utf8');

    it('mirrors the phone query', () => {
        // Every phone block in App.css repeats this pair; a drift would split markup from styles.
        const pair = MOBILE_LAYOUT_QUERY.replace(', ', ',\n       ');
        expect(css).toContain(`@media ${pair} {`);
    });

    it('reads the two-column mode from the shell, not from a width of its own', () => {
        expect(css).toContain('[data-layout="two-column"]');
        expect(css).not.toMatch(/@media[^{]*(?:max-width: 1199|min-width: 1200px)/);
    });
});

describe('isSideTabShown', () => {
    const base: SideTabVisibility = { layout: 'three-column', mobileView: 'board', selectedTab: 'moves', leftPanelOpen: true, rightPanelOpen: true };

    it('maps tabs to panels', () => {
        expect(['moves', 'review', 'engine'].map((tab) => sideTabPanel(tab as never))).toEqual(['right', 'right', 'right']);
        expect(['graph', 'library', 'train'].map((tab) => sideTabPanel(tab as never))).toEqual(['left', 'left', 'left']);
    });

    it('asks only for the panel width with three columns', () => {
        expect(isSideTabShown('moves', base)).toBe(true);
        expect(isSideTabShown('graph', base)).toBe(true);
        expect(isSideTabShown('graph', { ...base, leftPanelOpen: false })).toBe(false);
        expect(isSideTabShown('moves', { ...base, rightPanelOpen: false })).toBe(false);
    });

    it('shows one tab in the shared column with two columns', () => {
        const two = { ...base, layout: 'two-column' as const, selectedTab: 'graph' as const };
        expect(isSideTabShown('graph', two)).toBe(true);
        expect(isSideTabShown('moves', two)).toBe(false);
        // The shared column takes the right panel's width, whatever the left one was.
        expect(isSideTabShown('graph', { ...two, leftPanelOpen: false })).toBe(true);
        expect(isSideTabShown('graph', { ...two, rightPanelOpen: false })).toBe(false);
    });

    it('needs the analysis view on a phone', () => {
        const phone = { ...base, layout: 'phone' as const, selectedTab: 'library' as const };
        expect(isSideTabShown('library', phone)).toBe(false);
        expect(isSideTabShown('library', { ...phone, mobileView: 'analysis' })).toBe(true);
        expect(isSideTabShown('moves', { ...phone, mobileView: 'analysis' })).toBe(false);
    });
});
