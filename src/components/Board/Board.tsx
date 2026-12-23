import { isComposingKey } from '../../utils/keyboard';
import { boardFileLabel } from '../../utils/boardCoordinates';
import type { XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import React, { startTransition, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import './Board.css';
import { MOVE_ANIMATION_MS, needsThemeArt } from '../../utils/boardLook';
import { BoardLookContext } from './boardLookContext';
import type { BoardState } from '../../utils/xiangqi';
import { nextPieceIdentityState, type PieceIdentityState } from '../../utils/pieceIdentity';
import { pieceCorner, pieceLabel, type PieceStyle } from '../../utils/pieceStyle';
import { BoardArrows } from './BoardArrows';
import { useI18n } from '../../i18n/react';
import type { MessageKey, Translate } from '../../i18n/core';
import '../../i18n/messages/en/utilsTextStartup';
import type { BoardArrow } from '../../utils/boardArrows';

export type BoardOrientation = 'red' | 'black';

function leftFor(file: number, orientation: BoardOrientation) {
    const visualFile = orientation === 'black' ? 8 - file : file;
    return `${(visualFile / 8) * 100}%`;
}
function topFor(rank: number, orientation: BoardOrientation) {
    return orientation === 'black'
        ? `${(rank / 9) * 100}%`
        : `${((9 - rank) / 9) * 100}%`;
}

const RANKS_RED   = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0] as const;
const RANKS_BLACK = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const FILES_RED   = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;
const FILES_BLACK = [8, 7, 6, 5, 4, 3, 2, 1, 0] as const;

type ThemeArt = typeof import('./themeArt');
let loadedThemeArt: ThemeArt | null = null;
let themeArtRequest: Promise<ThemeArt> | null = null;

function loadThemeArt(): Promise<ThemeArt> {
    themeArtRequest ??= import('./themeArt').then(
        (module) => (loadedThemeArt = module),
        (error: unknown) => {
            // Let a later board try again (the chunk may load once back online).
            themeArtRequest = null;
            throw error;
        }
    );
    return themeArtRequest;
}

/**
 * The theme art module once loaded, when the look needs it. Until then (or if it cannot load)
 * the board keeps the default wood and drawn pieces.
 */
function useThemeArt(wanted: boolean): ThemeArt | null {
    const [art, setArt] = useState<ThemeArt | null>(loadedThemeArt);
    useEffect(() => {
        if (!wanted || art) return;
        let live = true;
        loadThemeArt().then((module) => { if (live) setArt(module); }, () => {});
        return () => { live = false; };
    }, [art, wanted]);
    return wanted ? art : null;
}

const FILE_LABELS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] as const;
const BOARD_RANKS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const BOARD_FILES = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;
const TOUCH_MARKER_DELAY_MS = 480;
const TOUCH_MARKER_MOVE_TOLERANCE_PX = 10;
/**
 * Mouse travel before a press becomes a drag; non-zero so a resting hand's jitter does
 * not swallow the click.
 */
const DRAG_THRESHOLD_PX = 4;

function formatSquareName(file: number, rank: number) {
    return `${FILE_LABELS[file]}${rank}`;
}

function formatSquareAriaLabel(
    t: Translate,
    locale: string,
    file: number,
    rank: number,
    piece: string,
    isSelected: boolean,
    target?: { capture: boolean },
    isHighlighted = false
) {
    const parts = [formatSquareName(file, rank)];
    // Piece names are capitalised for headings; inside a label they read as ordinary words.
    parts.push(piece ? t(`ut.piece.${piece}` as MessageKey).toLocaleLowerCase(locale) : t('board.square.empty'));
    if (isSelected) parts.push(t('board.square.selected'));
    if (isHighlighted) parts.push(t('board.square.highlighted'));
    if (target) parts.push(t(target.capture ? 'board.square.legalCapture' : 'board.square.legalMove'));
    return parts.join(t('board.square.separator'));
}

function squareFromElement(element: Element | null) {
    const squareElement = element?.closest<HTMLElement>('[data-file][data-rank]');
    if (!squareElement) return null;
    return {
        file: parseInt(squareElement.dataset.file!, 10),
        rank: parseInt(squareElement.dataset.rank!, 10),
    };
}

function clampSquare(value: number, max: number) {
    return Math.max(0, Math.min(max, value));
}

/** The board's default tab stop: the first occupied square in render order. */
function firstOccupiedSquare(
    board: BoardState,
    ranks: readonly number[],
    files: readonly number[],
    preferred?: (file: number, rank: number) => boolean
): { file: number; rank: number } | null {
    let first: { file: number; rank: number } | null = null;
    for (const rank of ranks) {
        for (const file of files) {
            if (!board[rank]?.[file]) continue;
            if (!preferred || preferred(file, rank)) return { file, rank };
            first ??= { file, rank };
        }
    }
    return first;
}

interface BoardProps {
    board: BoardState;
    /**
     * The side whose pieces may be dragged (it is to move and the caller accepts moves), or
     * null.
     */
    draggableSide?: 'w' | 'b' | null;
    /** Characters or WXF letters on the pieces; see `utils/pieceStyle`. */
    pieceStyle?: PieceStyle;
    notationStyle?: XiangqiNotationStyle;
    selected: { file: number, rank: number } | null;
    validTargets: { file: number, rank: number, capture: boolean }[];
    onSquareClick: (file: number, rank: number) => void;
    /** Leave Escape to the caller's dialog when selection cannot be canceled. */
    onCancelSelection?: () => void;
    orientation?: BoardOrientation;
    inCheck?: boolean;
    highlights?: Array<{ file: number; rank: number }>;
    onToggleHighlight?: (square: { file: number; rank: number }) => void;
    onAddArrow?: (
        from: { file: number; rank: number },
        to: { file: number; rank: number }
    ) => void;
    arrows?: BoardArrow[];
    /** Drawn over the board, in board coordinates (`PieceValuesLayer`). */
    overlay?: React.ReactNode;
}

export const Board = React.memo(function Board({
    board,
    draggableSide = null,
    pieceStyle = 'traditional',
    notationStyle = 'uci',
    selected,
    validTargets,
    onSquareClick,
    onCancelSelection,
    orientation = 'red',
    inCheck = false,
    highlights = [],
    onToggleHighlight,
    onAddArrow,
    arrows = [],
    overlay,
}: BoardProps) {
    const ranks = orientation === 'black' ? RANKS_BLACK : RANKS_RED;
    const files = orientation === 'black' ? FILES_BLACK : FILES_RED;
    const { t, locale } = useI18n();
    const look = useContext(BoardLookContext);
    const themeArt = useThemeArt(needsThemeArt(look));
    const boardTheme = themeArt ? look.boardTheme : 'wood';
    const pieceSet = themeArt ? look.pieceSet : 'classic';
    const boardStyle = useMemo(
        () => ({ '--piece-move-ms': `${MOVE_ANIMATION_MS[look.moveAnimation]}ms` }) as React.CSSProperties,
        [look.moveAnimation]
    );
    const hitboxesRef = useRef<HTMLDivElement | null>(null);
    /**
     * One tab stop for the whole board (arrow keys move inside); it follows focus, so
     * tabbing back returns to the last square.
     */
    const [rovingSquare, setRovingSquare] = useState<{ file: number; rank: number } | null>(null);
    const markerDragStartRef = useRef<{ file: number; rank: number } | null>(null);
    const touchMarkerTimerRef = useRef<number | null>(null);
    const touchMarkerPointerRef = useRef<{
        pointerId: number;
        file: number;
        rank: number;
        clientX: number;
        clientY: number;
        triggered: boolean;
    } | null>(null);
    const suppressNextClickRef = useRef(false);
    /**
     * Mouse drag beside click-to-move. Selection happens once the drag threshold is crossed,
     * since selecting on pointerdown would make the following click deselect. Mouse only:
     * touch drag would need `touch-action: none` and long press is taken by markers.
     */
    const dragStartRef = useRef<{
        pointerId: number;
        file: number;
        rank: number;
        clientX: number;
        clientY: number;
        started: boolean;
    } | null>(null);
    const [drag, setDrag] = useState<{ file: number; rank: number; dx: number; dy: number } | null>(null);
    // Keep the same DOM node across a single move so its position can animate.
    const pieceIdentityRef = useRef<PieceIdentityState | null>(null);
    pieceIdentityRef.current = nextPieceIdentityState(pieceIdentityRef.current, board);
    const pieceIds = pieceIdentityRef.current.ids;
    const movedTo = pieceIdentityRef.current.movedTo;

    /** Pieces sorted by their stable id, so a move only changes one entry's square. */
    const renderedPieces = useMemo(() => {
        const list: Array<{ id: string; file: number; rank: number; piece: string }> = [];
        for (let rank = 0; rank < 10; rank += 1) {
            for (let file = 0; file < 9; file += 1) {
                const piece = board[rank]?.[file];
                if (!piece) continue;
                list.push({ id: pieceIds[rank][file] || `sq-${file}-${rank}`, file, rank, piece });
            }
        }
        list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        return list;
    }, [board, pieceIds]);

    const targetBySquare = useMemo(() => {
        const map = new Map<string, { capture: boolean }>();
        for (const target of validTargets) {
            map.set(`${target.file}:${target.rank}`, { capture: target.capture });
        }
        return map;
    }, [validTargets]);

    const highlightedSquares = useMemo(() => {
        const set = new Set<string>();
        for (const highlight of highlights) set.add(`${highlight.file}:${highlight.rank}`);
        return set;
    }, [highlights]);

    const canDragFrom = useCallback((file: number, rank: number) => {
        if (!draggableSide) return false;
        const piece = board[rank]?.[file];
        if (!piece) return false;
        return (piece === piece.toUpperCase() ? 'w' : 'b') === draggableSide;
    }, [board, draggableSide]);

    const endDrag = useCallback(() => {
        dragStartRef.current = null;
        setDrag((previous) => (previous ? null : previous));
    }, []);

    const clearTouchMarkerTimer = useCallback(() => {
        if (touchMarkerTimerRef.current !== null) {
            window.clearTimeout(touchMarkerTimerRef.current);
            touchMarkerTimerRef.current = null;
        }
    }, []);

    const cancelTouchMarker = useCallback(() => {
        clearTouchMarkerTimer();
        touchMarkerPointerRef.current = null;
    }, [clearTouchMarkerTimer]);

    useEffect(() => cancelTouchMarker, [cancelTouchMarker]);

    const pressedRef = useRef(false);
    const handleHitboxFocus = useCallback((file: number, rank: number) => {
        const follow = () => setRovingSquare((previous) => (
            previous?.file === file && previous?.rank === rank ? previous : { file, rank }
        ));
        // Every tap focuses a square; the click after it must not wait for this render. Any
        // other focus may leave again at once, and has to be remembered by then.
        if (pressedRef.current) startTransition(follow);
        else follow();
        pressedRef.current = false;
    }, []);

    const handleHitboxClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        pressedRef.current = false;
        if (suppressNextClickRef.current) {
            suppressNextClickRef.current = false;
            return;
        }
        const square = squareFromElement(e.target as Element);
        if (!square) return;
        onSquareClick(square.file, square.rank);
    }, [onSquareClick]);

    const focusSquare = useCallback((file: number, rank: number) => {
        const target = hitboxesRef.current?.querySelector<HTMLButtonElement>(
            `.hitbox[data-file="${file}"][data-rank="${rank}"]`
        );
        target?.focus({ preventScroll: true });
    }, []);

    const handleHitboxKeyDown = useCallback((
        event: React.KeyboardEvent<HTMLButtonElement>,
        file: number,
        rank: number
    ) => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isComposingKey(event.nativeEvent)) return;
        if (event.key === 'Escape' && !event.shiftKey && selected && onCancelSelection) {
            event.preventDefault();
            event.stopPropagation();
            if (dragStartRef.current) {
                endDrag();
                suppressNextClickRef.current = true;
            }
            onCancelSelection();
            return;
        }
        if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
            event.preventDefault();
            if (event.shiftKey && onToggleHighlight) {
                onToggleHighlight({ file, rank });
                return;
            }
            onSquareClick(file, rank);
            return;
        }

        let nextFile = file;
        let nextRank = rank;

        switch (event.key) {
            case 'ArrowLeft':
                nextFile += orientation === 'black' ? 1 : -1;
                break;
            case 'ArrowRight':
                nextFile += orientation === 'black' ? -1 : 1;
                break;
            case 'ArrowUp':
                nextRank += orientation === 'black' ? -1 : 1;
                break;
            case 'ArrowDown':
                nextRank += orientation === 'black' ? 1 : -1;
                break;
            case 'Home':
                nextFile = orientation === 'red' ? 0 : 8;
                break;
            case 'End':
                nextFile = orientation === 'red' ? 8 : 0;
                break;
            default:
                return;
        }

        event.preventDefault();
        focusSquare(clampSquare(nextFile, 8), clampSquare(nextRank, 9));
    }, [endDrag, focusSquare, onCancelSelection, onSquareClick, onToggleHighlight, orientation, selected]);

    const handleMarkerPointerDown = useCallback((event: React.PointerEvent<HTMLButtonElement>, file: number, rank: number) => {
        pressedRef.current = true;
        // A cancelled gesture may never produce a click. Its suppression must
        // not swallow the first click of a new gesture.
        suppressNextClickRef.current = false;
        if (event.button === 2 && (onToggleHighlight || onAddArrow)) {
            event.preventDefault();
            markerDragStartRef.current = { file, rank };
            return;
        }

        if (event.pointerType === 'mouse' && event.button === 0 && canDragFrom(file, rank)) {
            // Capture now: the pointer may already be outside every hitbox.
            event.currentTarget.setPointerCapture(event.pointerId);
            // Armed only; the next few pixels decide drag versus click.
            dragStartRef.current = {
                pointerId: event.pointerId,
                file,
                rank,
                clientX: event.clientX,
                clientY: event.clientY,
                started: false,
            };
        }

        if (event.pointerType === 'mouse' || event.button !== 0 || !onToggleHighlight) return;
        cancelTouchMarker();
        const pointerId = event.pointerId;
        touchMarkerPointerRef.current = {
            pointerId,
            file,
            rank,
            clientX: event.clientX,
            clientY: event.clientY,
            triggered: false,
        };
        touchMarkerTimerRef.current = window.setTimeout(() => {
            const active = touchMarkerPointerRef.current;
            if (!active || active.pointerId !== pointerId) return;
            active.triggered = true;
            suppressNextClickRef.current = true;
            onToggleHighlight({ file: active.file, rank: active.rank });
        }, TOUCH_MARKER_DELAY_MS);
    }, [canDragFrom, cancelTouchMarker, onAddArrow, onToggleHighlight]);

    const handleMarkerPointerMove = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
        const dragStart = dragStartRef.current;
        if (dragStart && dragStart.pointerId === event.pointerId) {
            if ((event.buttons & 1) === 0) {
                endDrag();
                return;
            }
            const dx = event.clientX - dragStart.clientX;
            const dy = event.clientY - dragStart.clientY;
            if (!dragStart.started) {
                if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
                dragStart.started = true;
                // Select to show legal targets, unless already selected (a second call deselects).
                if (!(selected?.file === dragStart.file && selected?.rank === dragStart.rank)) {
                    onSquareClick(dragStart.file, dragStart.rank);
                }
            }
            setDrag({ file: dragStart.file, rank: dragStart.rank, dx, dy });
            return;
        }

        const active = touchMarkerPointerRef.current;
        if (!active || active.pointerId !== event.pointerId || active.triggered) return;
        const moved = Math.hypot(event.clientX - active.clientX, event.clientY - active.clientY);
        if (moved > TOUCH_MARKER_MOVE_TOLERANCE_PX) {
            cancelTouchMarker();
        }
    }, [cancelTouchMarker, endDrag, onSquareClick, selected]);

    const handleMarkerPointerUp = useCallback((event: React.PointerEvent<HTMLButtonElement>, file: number, rank: number) => {
        const dragStart = dragStartRef.current;
        if (dragStart && dragStart.pointerId === event.pointerId) {
            const wasDragging = dragStart.started;
            endDrag();
            if (wasDragging) {
                // Suppress the following click, which would deselect the piece.
                suppressNextClickRef.current = true;
                // The pieces layer ignores pointer events, so this hits the destination square.
                const dropped = squareFromElement(document.elementFromPoint(event.clientX, event.clientY));
                if (dropped && (dropped.file !== dragStart.file || dropped.rank !== dragStart.rank)) {
                    onSquareClick(dropped.file, dropped.rank);
                }
                // Dropped on its origin or off the board: the piece returns and stays selected.
                return;
            }
        }

        if (event.button === 2 && (onToggleHighlight || onAddArrow)) {
            event.preventDefault();
            const start = markerDragStartRef.current;
            markerDragStartRef.current = null;
            if (!start) return;
            const end = squareFromElement(document.elementFromPoint(event.clientX, event.clientY)) ?? { file, rank };
            if (start.file === end.file && start.rank === end.rank) {
                onToggleHighlight?.(end);
                return;
            }
            onAddArrow?.(start, end);
            return;
        }

        const active = touchMarkerPointerRef.current;
        if (!active || active.pointerId !== event.pointerId) return;
        const triggered = active.triggered;
        cancelTouchMarker();
        if (triggered) {
            event.preventDefault();
        }
    }, [cancelTouchMarker, endDrag, onAddArrow, onSquareClick, onToggleHighlight]);

    const handleMarkerPointerCancel = useCallback(() => {
        markerDragStartRef.current = null;
        endDrag();
        cancelTouchMarker();
    }, [cancelTouchMarker, endDrag]);

    useEffect(() => {
        window.addEventListener('blur', handleMarkerPointerCancel);
        return () => window.removeEventListener('blur', handleMarkerPointerCancel);
    }, [handleMarkerPointerCancel]);

    const handleContextMenu = useCallback((event: React.MouseEvent) => {
        if (!onToggleHighlight && !onAddArrow) return;
        event.preventDefault();
    }, [onAddArrow, onToggleHighlight]);
    // Tab stop: last focused square, then the selection, then a movable piece (reading order
    // starts on the opponent's side).
    const fallbackRovingSquare = firstOccupiedSquare(board, ranks, files, draggableSide ? canDragFrom : undefined);
    const tabStopSquare = rovingSquare ?? selected ?? fallbackRovingSquare;

    const squareKeyshortcuts = (onToggleHighlight
        ? 'Enter Space Shift+Enter Shift+Space ArrowUp ArrowDown ArrowLeft ArrowRight Home End'
        : 'Enter Space ArrowUp ArrowDown ArrowLeft ArrowRight Home End') + (onCancelSelection ? ' Escape' : '');

    return (
        <div
            className="xiangqi-board-container"
            data-orientation={orientation}
            data-board-theme={boardTheme}
            data-piece-set={pieceSet}
            data-move-animation={look.moveAnimation}
            style={boardStyle}
        >
            <div className="xiangqi-board" onContextMenu={handleContextMenu}>
                {themeArt && boardTheme !== 'wood' && (
                    <div className="board-art" aria-hidden="true">
                        <img src={themeArt.boardArtUrl(boardTheme)} alt="" draggable={false} decoding="async" />
                    </div>
                )}
                {/* One SVG for grid lines and palace diagonals; viewBox 0 0 8 9 matches piece coordinates. */}
                <svg className="board-svg-grid" viewBox="0 0 8 9" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                    {/* 10 horizontal lines (rank rows 0–9) */}
                    {([0,1,2,3,4,5,6,7,8,9] as const).map(y => (
                        <line key={`h${y}`} x1={0} y1={y} x2={8} y2={y} className="grid-line" />
                    ))}
                    {/* Outer vertical lines — full height */}
                    <line x1={0} y1={0} x2={0} y2={9} className="grid-line" />
                    <line x1={8} y1={0} x2={8} y2={9} className="grid-line" />
                    {/* Inner vertical lines — split at river (y 4→5) */}
                    {([1,2,3,4,5,6,7] as const).map(x => (
                        <React.Fragment key={`v${x}`}>
                            <line x1={x} y1={0} x2={x} y2={4} className="grid-line" />
                            <line x1={x} y1={5} x2={x} y2={9} className="grid-line" />
                        </React.Fragment>
                    ))}
                    {/* Palace diagonals (same coordinates in both orientations) */}
                    <line x1={3} y1={0} x2={5} y2={2} className="palace-line" />
                    <line x1={5} y1={0} x2={3} y2={2} className="palace-line" />
                    <line x1={3} y1={7} x2={5} y2={9} className="palace-line" />
                    <line x1={5} y1={7} x2={3} y2={9} className="palace-line" />
                </svg>

                {/* The river dividing the board */}
                <div className="river" aria-hidden="true">
                    <span className="river-text">楚{'\u3000'}河</span>
                    <span className="river-text river-text-flipped">漢{'\u3000'}界</span>
                </div>

                <div className="coords-layer" aria-hidden="true">
                    {BOARD_FILES.map(file => (
                        <React.Fragment key={`coord-file-${file}`}>
                            <span
                                className="coord-label coord-file coord-file-top"
                                style={{ left: leftFor(file, orientation) }}
                            >
                                {boardFileLabel(file, orientation === 'red' ? 'black' : 'red', notationStyle)}
                            </span>
                            <span
                                className="coord-label coord-file coord-file-bottom"
                                style={{ left: leftFor(file, orientation) }}
                            >
                                {boardFileLabel(file, orientation, notationStyle)}
                            </span>
                        </React.Fragment>
                    ))}
                    {notationStyle === 'uci' && BOARD_RANKS.map(rank => (
                        <React.Fragment key={`coord-rank-${rank}`}>
                            <span
                                className="coord-label coord-rank coord-rank-left"
                                style={{ top: topFor(rank, orientation) }}
                            >
                                {rank}
                            </span>
                            <span
                                className="coord-label coord-rank coord-rank-right"
                                style={{ top: topFor(rank, orientation) }}
                            >
                                {rank}
                            </span>
                        </React.Fragment>
                    ))}
                </div>

                {/* Invisible Hitbox Layer for clicking the exact intersections */}
                <div
                    className="hitboxes-layer"
                    onClick={handleHitboxClick}
                    ref={hitboxesRef}
                    data-dragging={drag ? 'true' : undefined}
                >
                    {ranks.map(rank => (
                        files.map(file => {
                            const piece = board[rank][file];
                            const isSelected = selected?.file === file && selected?.rank === rank;
                            const target = targetBySquare.get(`${file}:${rank}`);
                            return (
                                <button
                                    key={`hitbox-${file}-${rank}`}
                                    type="button"
                                    className="hitbox"
                                    style={{ left: leftFor(file, orientation), top: topFor(rank, orientation) }}
                                    data-file={file}
                                    data-rank={rank}
                                    data-draggable={canDragFrom(file, rank) ? 'true' : undefined}
                                    aria-label={formatSquareAriaLabel(t, locale, file, rank, piece, isSelected, target, highlightedSquares.has(`${file}:${rank}`))}
                                    aria-keyshortcuts={squareKeyshortcuts}
                                    tabIndex={tabStopSquare?.file === file && tabStopSquare?.rank === rank ? 0 : -1}
                                    onFocus={() => handleHitboxFocus(file, rank)}
                                    onKeyDown={(event) => handleHitboxKeyDown(event, file, rank)}
                                    onPointerDown={(event) => handleMarkerPointerDown(event, file, rank)}
                                    onPointerMove={handleMarkerPointerMove}
                                    onPointerUp={(event) => handleMarkerPointerUp(event, file, rank)}
                                    onPointerCancel={handleMarkerPointerCancel}
                                    onLostPointerCapture={handleMarkerPointerCancel}
                                />
                            );
                        })
                    ))}
                </div>

                {inCheck && (
                    <div className="check-overlay">
                        <span className="check-badge">CHECK</span>
                    </div>
                )}

                {/* Arrow overlay */}
                {arrows.length > 0 && (
                    <BoardArrows arrows={arrows} orientation={orientation} />
                )}

                {overlay}

                {/* The piece layer */}
                <div className="pieces-layer" aria-hidden="true">
                    {/* User analysis markers */}
                    {highlights.map(highlight => (
                        <div
                            key={`marker-${highlight.file}-${highlight.rank}`}
                            className="marker-highlight"
                            style={{ left: leftFor(highlight.file, orientation), top: topFor(highlight.rank, orientation) }}
                        />
                    ))}

                    {/* Valid Target overlays */}
                    {validTargets.map(target => {
                        if (target.capture) {
                            return (
                                <div
                                    key={`target-${target.file}-${target.rank}`}
                                    className="target-ring"
                                    style={{ left: leftFor(target.file, orientation), top: topFor(target.rank, orientation) }}
                                />
                            );
                        } else {
                            return (
                                <div
                                    key={`target-${target.file}-${target.rank}`}
                                    className="target-dot"
                                    style={{ left: leftFor(target.file, orientation), top: topFor(target.rank, orientation) }}
                                />
                            );
                        }
                    })}

                    {/* Stable identity order preserves each piece across moves. */}
                    <div className="piece-motion-grid">
                    {renderedPieces.map(({ id, file, rank, piece }) => {
                        const imageSet = pieceSet === 'classic' ? null : pieceSet;
                        const isSelected = selected?.file === file && selected?.rank === rank;
                        const isRed = piece === piece.toUpperCase();
                        const colorClass = isRed ? 'red' : 'black';
                        // A cannon slides over its screen, so lift it during the slide.
                        const isMoving = movedTo?.file === file && movedTo?.rank === rank;
                        const isDragging = drag?.file === file && drag?.rank === rank;

                        const styleClass = imageSet ? 'piece-image' : pieceStyle === 'letters' ? 'piece-letter' : '';

                        return (
                            <div
                                key={id}
                                className={`piece ${colorClass} ${styleClass} ${isSelected ? 'selected' : ''} ${isMoving ? 'moving' : ''} ${isDragging ? 'dragging' : ''}`}
                                data-file={file}
                                data-rank={rank}
                                data-letter={pieceCorner(piece, pieceStyle)}
                                style={{
                                    left: 0,
                                    top: 0,
                                    translate: `calc(${orientation === 'black' ? 8 - file : file} * 100cqw / 8 + ${isDragging ? drag.dx : 0}px) calc(${orientation === 'black' ? rank : 9 - rank} * 100cqh / 9 + ${isDragging ? drag.dy : 0}px)`,
                                }}
                            >
                                {imageSet && themeArt ? (
                                    <>
                                        <img className="piece-art" src={themeArt.pieceArtUrl(imageSet, piece)} alt="" draggable={false} />
                                        {/* The drawing replaces the glyph on screen; the text stays for forced colours. */}
                                        <span className="piece-glyph">{pieceLabel(piece, pieceStyle)}</span>
                                    </>
                                ) : pieceLabel(piece, pieceStyle)}
                            </div>
                        );
                    })}
                    </div>
                </div>
            </div>
        </div>
    );
});

Board.displayName = 'Board';
