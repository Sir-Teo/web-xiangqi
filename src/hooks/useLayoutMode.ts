import { useEffect, useState } from 'react';
import { MOBILE_LAYOUT_QUERY, resolveLayoutMode, TWO_COLUMN_LAYOUT_QUERY, type LayoutMode } from '../utils/layoutMode';

function readLayoutMode(): LayoutMode {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'three-column';
    return resolveLayoutMode((query) => window.matchMedia(query).matches);
}

/**
 * The layout from media queries, read before the first render and on every change, so markup and
 * stylesheet switch in the same frame (a debounced width left the board collapsed mid-resize).
 */
export function useLayoutMode(): LayoutMode {
    const [mode, setMode] = useState(readLayoutMode);
    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
        const queries = [MOBILE_LAYOUT_QUERY, TWO_COLUMN_LAYOUT_QUERY].map((query) => window.matchMedia(query));
        const onChange = () => setMode(readLayoutMode());
        onChange();
        queries.forEach((query) => query.addEventListener('change', onChange));
        return () => queries.forEach((query) => query.removeEventListener('change', onChange));
    }, []);
    return mode;
}
