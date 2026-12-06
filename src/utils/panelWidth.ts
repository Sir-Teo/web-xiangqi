export const PANEL_MIN_WIDTH = 60;
export const PANEL_MAX_WIDTH = 600;
export const PANEL_KEYBOARD_STEP = 40;
export const DEFAULT_PANEL_WIDTH = 320;

/** Starting width scales with the window so narrow screens keep room for the board. */
export function initialPanelWidth(fallback: number, viewportWidth?: number): number {
    const width = viewportWidth ?? (typeof window === 'undefined' ? undefined : window.innerWidth);
    // A zero/unknown width (hidden tab, embedded pane) is not a narrow window.
    if (width === undefined || !Number.isFinite(width) || width <= 0) return fallback;
    return Math.max(PANEL_MIN_WIDTH, Math.min(fallback, Math.round(width * 0.26)));
}

/** Below the minimum returns 0 (closed), not the minimum, so dragging can close a panel. */
export function clampPanelWidth(width: number): number {
    const nextWidth = Math.round(width);
    if (nextWidth < PANEL_MIN_WIDTH) return 0;
    return Math.min(nextWidth, PANEL_MAX_WIDTH);
}

/**
 * Growing from collapsed resumes at `fallback` (0 + step would clamp back to 0); shrinking a
 * collapsed panel stays at 0.
 */
export function stepPanelWidth(width: number, delta: number, fallback: number): number {
    if (width <= 0 && delta < 0) return 0;
    return clampPanelWidth((width > 0 ? width : fallback) + delta);
}
