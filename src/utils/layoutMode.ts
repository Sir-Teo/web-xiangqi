/**
 * The app's layout breakpoints, in one place.
 *
 * - Phones match `MOBILE_LAYOUT_QUERY` (the CSS phone queries mirror it): one column, with Board and
 *   Analysis views and six analysis tabs.
 * - Wider windows below `TWO_COLUMN_BREAKPOINT_PX` show the board and one side column, whose six tabs
 *   combine both side panels. The CSS reads this mode from `data-layout` on the shell, so the width is
 *   written only here.
 * - Anything wider shows the board between the two side panels.
 */
export const MOBILE_LAYOUT_QUERY = '(max-width: 900px), (max-width: 960px) and (max-height: 500px) and (pointer: coarse)';

/** Narrower than this, and not a phone, the side panels share one column. */
export const TWO_COLUMN_BREAKPOINT_PX = 1200;
/** `max-width` includes its value, so stop a fraction short of the breakpoint. */
export const TWO_COLUMN_LAYOUT_QUERY = `(max-width: ${TWO_COLUMN_BREAKPOINT_PX - 0.02}px)`;

export type LayoutMode = 'phone' | 'two-column' | 'three-column';

/** The six tabs phones and the two-column layout show; the first three are the right panel's. */
export type SideTab = 'moves' | 'review' | 'engine' | 'graph' | 'library' | 'train';

const RIGHT_PANEL_TABS: ReadonlySet<SideTab> = new Set(['moves', 'review', 'engine']);

export function resolveLayoutMode(matches: (query: string) => boolean): LayoutMode {
    if (matches(MOBILE_LAYOUT_QUERY)) return 'phone';
    return matches(TWO_COLUMN_LAYOUT_QUERY) ? 'two-column' : 'three-column';
}

/** The side panel that holds a tab's content. */
export function sideTabPanel(tab: SideTab): 'left' | 'right' {
    return RIGHT_PANEL_TABS.has(tab) ? 'right' : 'left';
}

export interface SideTabVisibility {
    layout: LayoutMode;
    /** The phone's Board/Analysis switch. */
    mobileView: 'board' | 'analysis';
    /** The selected tab of the six (phones and two columns). */
    selectedTab: SideTab;
    leftPanelOpen: boolean;
    rightPanelOpen: boolean;
}

/**
 * Whether the panel holding `tab` is on screen with that tab selected, so hidden panels can skip
 * work. With three columns each panel shows its own tab, so only the panel's width is asked; the
 * caller checks which of the panel's tabs is open. Two columns use the right panel's width for the
 * shared column.
 */
export function isSideTabShown(tab: SideTab, state: SideTabVisibility): boolean {
    switch (state.layout) {
        case 'phone':
            return state.mobileView === 'analysis' && state.selectedTab === tab;
        case 'two-column':
            return state.rightPanelOpen && state.selectedTab === tab;
        case 'three-column':
            return sideTabPanel(tab) === 'right' ? state.rightPanelOpen : state.leftPanelOpen;
    }
}
