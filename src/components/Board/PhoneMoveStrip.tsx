import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MoveRecord } from '../../hooks/useXiangqi';
import { phoneMoveStripEntries } from '../../utils/phoneMoveStrip';
import { isComposingKey } from '../../utils/keyboard';
import { rovingIndexForKey, rovingTabStopIndex } from '../../utils/rovingFocus';
import type { XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/panels';

export interface PhoneMoveStripProps {
    /** The active line, first move first. */
    moves: readonly MoveRecord[];
    /** The viewed move, -1 at the start position. */
    currentMoveIndex: number;
    rootFen: string;
    notationStyle: XiangqiNotationStyle;
    onJump: (index: number) => void;
}

/**
 * The game's moves under the board on a phone, one scrolling row with the viewed move centred.
 * One tab stop, Left/Right/Home/End along it; a tap goes to that move.
 */
export const PhoneMoveStrip = React.memo(function PhoneMoveStrip({
    moves,
    currentMoveIndex,
    rootFen,
    notationStyle,
    onJump,
}: PhoneMoveStripProps) {
    const { t } = useI18n();
    const rowRef = useRef<HTMLDivElement>(null);
    const [rovingIndex, setRovingIndex] = useState<number | null>(null);
    const pendingFocus = useRef<number | null>(null);
    const current = currentMoveIndex >= 0 && currentMoveIndex < moves.length ? currentMoveIndex : null;
    const tabStop = rovingTabStopIndex(moves.length, rovingIndex, current ?? 0) ?? 0;
    const entries = useMemo(
        () => phoneMoveStripEntries(moves, rootFen, notationStyle, tabStop),
        [moves, notationStyle, rootFen, tabStop],
    );

    // A new viewed move takes the tab stop back from wherever arrows left it.
    useEffect(() => { setRovingIndex(null); }, [currentMoveIndex]);

    // Keep the viewed move in the middle of the row, without scrolling the page.
    useEffect(() => {
        const row = rowRef.current;
        const active = row?.querySelector<HTMLElement>('[aria-current="step"]');
        if (!row || !active) return;
        const centre = () => {
            const rowRect = row.getBoundingClientRect();
            const rect = active.getBoundingClientRect();
            const target = row.scrollLeft + rect.left - rowRect.left + rect.width / 2 - row.clientWidth / 2;
            const left = Math.max(0, Math.min(row.scrollWidth - row.clientWidth, target));
            if (Math.abs(left - row.scrollLeft) > 1) row.scrollTo({ left, behavior: 'auto' });
        };
        // In the next frame, not inside the observer's delivery (see TreeBreadcrumb).
        let frame: number | null = null;
        const observer = new ResizeObserver(() => {
            if (frame === null) frame = requestAnimationFrame(() => { frame = null; centre(); });
        });
        observer.observe(row);
        return () => { observer.disconnect(); if (frame !== null) cancelAnimationFrame(frame); };
    }, [current, moves.length, notationStyle]);

    useLayoutEffect(() => {
        const index = pendingFocus.current;
        if (index === null) return;
        const target = rowRef.current?.querySelector<HTMLButtonElement>(`[data-move-index="${index}"]`);
        if (!target) return;
        pendingFocus.current = null;
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [entries]);

    const focusIndex = useCallback((index: number) => {
        pendingFocus.current = index;
        setRovingIndex(index);
    }, []);

    const handleKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isComposingKey(event.nativeEvent)) return;
        const target = event.target;
        if (!(target instanceof HTMLButtonElement)) return;
        const from = Number(target.dataset.moveIndex);
        if (!Number.isInteger(from)) return;
        const next = rovingIndexForKey(event.key, moves.length, from);
        if (next === null) return;
        event.preventDefault();
        focusIndex(next);
    }, [focusIndex, moves.length]);

    if (moves.length === 0) return null;

    return (
        <div
            className="phone-move-strip"
            ref={rowRef}
            role="toolbar"
            aria-label={t('panels.moveStrip.label')}
            aria-orientation="horizontal"
            onKeyDown={handleKeyDown}
            data-testid="phone-move-strip"
        >
            {entries.map(entry => entry.kind === 'gap' ? (
                <button
                    key={`gap-${entry.reveal}`}
                    type="button"
                    className="phone-move-gap"
                    tabIndex={-1}
                    aria-label={t('panels.moveStrip.showHidden', { count: entry.hidden })}
                    onClick={() => focusIndex(entry.reveal)}
                >
                    … {entry.hidden}
                </button>
            ) : (
                <button
                    key={entry.index}
                    type="button"
                    className={`phone-move${entry.index === current ? ' phone-move-current' : ''}`}
                    data-move-index={entry.index}
                    tabIndex={entry.index === tabStop ? 0 : -1}
                    aria-current={entry.index === current ? 'step' : undefined}
                    aria-label={t('panels.moveStrip.goTo', { move: `${entry.fullNumber} ${entry.text}` })}
                    aria-keyshortcuts="ArrowLeft ArrowRight Home End"
                    onFocus={() => setRovingIndex(entry.index)}
                    onClick={() => onJump(entry.index)}
                    data-testid={`phone-move-${entry.index}`}
                >
                    {entry.number ? <span className="phone-move-number">{entry.number}</span> : null}
                    {entry.text}
                </button>
            ))}
        </div>
    );
});
