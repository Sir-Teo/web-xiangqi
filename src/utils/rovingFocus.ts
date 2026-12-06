/** Roving tabindex helpers: one tab stop per list. */

/** Last focused item, else the current one, else the last item (the line's tip). */
export function rovingTabStopIndex(
    count: number,
    rovingIndex: number | null,
    currentIndex: number | null
): number | null {
    if (count <= 0) return null;
    const inRange = (index: number | null): index is number =>
        index !== null && Number.isInteger(index) && index >= 0 && index < count;
    if (inRange(rovingIndex)) return rovingIndex;
    if (inRange(currentIndex)) return currentIndex;
    return count - 1;
}

/** Null for keys we don't handle, so the caller leaves them alone. Stops at the ends, no wrapping. */
export function rovingIndexForKey(key: string, count: number, from: number): number | null {
    if (count <= 0) return null;
    const clamp = (index: number) => Math.max(0, Math.min(count - 1, index));
    switch (key) {
        case 'ArrowLeft':
            return clamp(from - 1);
        case 'ArrowRight':
            return clamp(from + 1);
        case 'Home':
            return 0;
        case 'End':
            return count - 1;
        default:
            return null;
    }
}

/** Moves one rendered row up or down, nearest by x; handles items wrapped onto several rows. */
export function verticalRovingIndexForKey(
    key: string,
    rects: Array<{ left: number; top: number; bottom: number }>,
    from: number,
): number | null {
    if (key !== 'ArrowUp' && key !== 'ArrowDown') return null;
    const rows: Array<{ top: number; bottom: number; indices: number[] }> = [];
    rects.forEach((rect, index) => {
        if (rect.bottom <= rect.top) return;
        const previous = rows.at(-1);
        // Different-height controls on one flex/grid row still overlap.
        if (previous && Math.min(previous.bottom, rect.bottom) - Math.max(previous.top, rect.top) > 1) {
            previous.top = Math.min(previous.top, rect.top);
            previous.bottom = Math.max(previous.bottom, rect.bottom);
            previous.indices.push(index);
        } else rows.push({ top: rect.top, bottom: rect.bottom, indices: [index] });
    });
    const row = rows.findIndex(item => item.indices.includes(from));
    if (row < 0) return null;
    const next = rows[row + (key === 'ArrowDown' ? 1 : -1)];
    if (!next) return from;
    const x = rects[from].left;
    return next.indices.reduce((best, index) => Math.abs(rects[index].left - x) < Math.abs(rects[best].left - x) ? index : best);
}
