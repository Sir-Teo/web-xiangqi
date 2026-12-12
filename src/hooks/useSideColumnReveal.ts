import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { initialPanelWidth } from '../utils/panelWidth';

/**
 * Two columns put every panel in the one side column, so a panel opened while that column is
 * collapsed (a command, the toolbar's Library) reopens it. Three columns open their own panel.
 * Only a change of tab reopens the column: entering two columns keeps a collapse.
 */
export function useSideColumnReveal(
    twoColumn: boolean,
    selectedTab: string,
    leftPanelTab: string,
    setColumnWidth: Dispatch<SetStateAction<number>>,
    defaultWidth: number,
): void {
    const lastTab = useRef(`${selectedTab}:${leftPanelTab}`);
    useEffect(() => {
        const tab = `${selectedTab}:${leftPanelTab}`;
        if (tab === lastTab.current) return;
        lastTab.current = tab;
        if (twoColumn) setColumnWidth(width => width === 0 ? initialPanelWidth(defaultWidth) : width);
    }, [defaultWidth, leftPanelTab, selectedTab, setColumnWidth, twoColumn]);
}
