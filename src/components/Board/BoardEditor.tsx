import { isComposingKey } from '../../utils/keyboard';
import { editorHistory } from '../../utils/editorHistory';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState, useReducer } from 'react';
import './Board.css';
import './BoardEditor.css';
import { START_FEN, parseFenBoard, type BoardState, type Side } from '../../utils/xiangqi';
import { describeFenProblem, describeSetupProblem, emptyBoard, setupFen } from '../../utils/positionSetup';
import { copyToClipboard } from '../../utils/gameExport';
import { pieceLabel, type PieceStyle } from '../../utils/pieceStyle';
import { IconX } from '../icons';
import { keepTabWithin } from '../../utils/focusTrap';
import type { MessageKey } from '../../i18n/core';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/dialogs';
import '../../i18n/messages/en/dialogsStartup';

export type EditorBrush = string | 'erase';

const RED_PIECES = ['K', 'A', 'B', 'N', 'R', 'C', 'P'] as const;
const BLACK_PIECES = ['k', 'a', 'b', 'n', 'r', 'c', 'p'] as const;
const NAMES: Record<string, MessageKey> = {
    K: 'dlg.editor.redGeneral', A: 'dlg.editor.redAdvisor', B: 'dlg.editor.redElephant', N: 'dlg.editor.redHorse',
    R: 'dlg.editor.redChariot', C: 'dlg.editor.redCannon', P: 'dlg.editor.redSoldier',
    k: 'dlg.editor.blackGeneral', a: 'dlg.editor.blackAdvisor', b: 'dlg.editor.blackElephant', n: 'dlg.editor.blackHorse',
    r: 'dlg.editor.blackChariot', c: 'dlg.editor.blackCannon', p: 'dlg.editor.blackSoldier',
};
const FILE_LABELS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] as const;
const RANKS_TOP_DOWN = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0] as const;
const FILES = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;

function leftFor(file: number) {
    return `${(file / 8) * 100}%`;
}
function topFor(rank: number) {
    return `${((9 - rank) / 9) * 100}%`;
}

export interface BoardEditorProps {
    initialBoard: BoardState;
    initialSide: Side;
    pieceStyle?: PieceStyle;
    onCancel: () => void;
    onApply: (fen: string) => void;
}

/**
 * Hand-built position editor. Pick a piece and click points to place it (the same piece
 * again removes it); Done is offered only for a legal position. Red is always at the
 * bottom, as diagrams are printed.
 */
export function BoardEditor({ initialBoard, initialSide, pieceStyle = 'traditional', onCancel, onApply }: BoardEditorProps) {
    const { t, locale } = useI18n();
    const [history, dispatch] = useReducer(editorHistory, { past: [], present: { board: initialBoard, side: initialSide }, future: [] });
    const { board, side } = history.present;
    const setBoard = useCallback((value: BoardState | ((board: BoardState) => BoardState)) => {
        dispatch({ type: 'edit', update: p => ({ ...p, board: typeof value === 'function' ? value(p.board) : value }) });
    }, []);
    const setSide = useCallback((value: Side) => dispatch({ type: 'edit', update: p => ({ ...p, side: value }) }), []);
    const letterClass = pieceStyle === 'letters' ? ' piece-letter' : '';
    const [brush, setBrush] = useState<EditorBrush>('K');
    /**
     * FEN field for both import and export. `null` shows the board's FEN; a draft is kept
     * until loaded or the board is touched, so typing is never overwritten.
     */
    const [fenDraft, setFenDraft] = useState<string | null>(null);
    const [fenNotice, setFenNotice] = useState<{ message: string; invalid?: true } | null>(null);
    const [copied, setCopied] = useState(false);
    const copiedTimerRef = useRef<number | null>(null);
    const copyRequestRef = useRef(0);
    const dialogRef = useRef<HTMLDivElement | null>(null);
    const [focusedSquare, setFocusedSquare] = useState({ file: 0, rank: 9 });
    const keyboardHelpId = useId();

    const problem = useMemo(() => describeSetupProblem(board, side, t, locale), [board, side, t, locale]);
    const fen = useMemo(() => setupFen(board, side), [board, side]);

    useEffect(() => () => {
        if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    }, []);
    useEffect(() => {
        const request = copyRequestRef;
        return () => { request.current++; };
    }, []);

    const clearCopyFeedback = useCallback(() => {
        copyRequestRef.current++;
        if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
        setCopied(false);
    }, []);

    /** Any edit to the board means the field is describing the board again. */
    const followBoard = useCallback(() => {
        clearCopyFeedback();
        setFenDraft(null);
        setFenNotice(null);
    }, [clearCopyFeedback]);

    const loadFenDraft = useCallback(() => {
        clearCopyFeedback();
        const text = (fenDraft ?? fen).trim().replace(/\s+/g, ' ');
        const parts = text.split(' ');
        let next: BoardState;
        try {
            next = parseFenBoard(parts[0]);
        } catch {
            setFenNotice({ message: t('dlg.editor.unreadable'), invalid: true });
            return;
        }
        // Keep the current side when the FEN omits one.
        const nextSide: Side = parts[1] === 'b' ? 'b' : parts[1] === 'w' ? 'w' : side;
        dispatch({ type: 'edit', update: () => ({ board: next, side: nextSide }) });
        setFenDraft(null);
        // An illegal position still loads: the editor exists to fix it, and the problem line
        // explains what is wrong.
        setFenNotice(null);
    }, [clearCopyFeedback, fen, fenDraft, side, t]);

    const applyPosition = () => {
        clearCopyFeedback();
        const draft = fenDraft?.trim().replace(/\s+/g, ' ');
        const candidate = draft === undefined ? fen : draft.includes(' ') ? draft : `${draft} ${side} - - 0 1`;
        const issue = describeFenProblem(candidate, t, locale);
        if (issue) { setFenNotice({ message: issue, invalid: true }); return; }
        onApply(candidate);
    };

    const copyFen = useCallback(async () => {
        clearCopyFeedback();
        setFenNotice(null);
        const request = copyRequestRef.current;
        const ok = await copyToClipboard(fenDraft ?? fen);
        if (request !== copyRequestRef.current) return;
        setCopied(ok);
        setFenNotice(ok ? null : { message: t('dlg.editor.clipboardRefused') });
        if (!ok) return;
        copiedTimerRef.current = window.setTimeout(() => {
            copiedTimerRef.current = null;
            setCopied(false);
        }, 1800);
    }, [clearCopyFeedback, fen, fenDraft, t]);

    /**
     * App's `inert` handling may have blurred focus to `body`; never restore to `body`,
     * since App has already put focus back.
     */
    useEffect(() => {
        const previouslyFocused = document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        dialogRef.current?.querySelector<HTMLElement>('[data-editor-first]')?.focus({ preventScroll: true });
        return () => {
            if (!previouslyFocused || previouslyFocused === document.body) return;
            if (previouslyFocused.isConnected) previouslyFocused.focus({ preventScroll: true });
        };
    }, []);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (isComposingKey(event)) return;
            keepTabWithin(dialogRef.current, event);
            const target = event.target;
            if ((event.metaKey || event.ctrlKey) && !event.altKey && !(target instanceof HTMLElement && (target.matches('input, textarea') || target.isContentEditable))) {
                const key = event.key.toLowerCase();
                if (key === 'z' || key === 'y') {
                    event.preventDefault(); event.stopPropagation(); followBoard();
                    dispatch({ type: key === 'y' || event.shiftKey ? 'redo' : 'undo' });
                    return;
                }
            }
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                onCancel();
            }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [onCancel, followBoard]);

    const paint = useCallback((file: number, rank: number) => {
        followBoard();
        setBoard((previous) => {
            const next = previous.map((row) => row.slice());
            const current = next[rank][file];
            next[rank][file] = brush === 'erase' || current === brush ? '' : brush;
            return next;
        });
    }, [brush, followBoard, setBoard]);

    const handleBoardClick = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
        const target = (event.target as Element).closest<HTMLElement>('[data-file][data-rank]');
        if (!target) return;
        paint(Number(target.dataset.file), Number(target.dataset.rank));
    }, [paint]);

    const handleSquareKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, file: number, rank: number) => {
        if (event.defaultPrevented || isComposingKey(event.nativeEvent)) return;
        if (event.altKey || event.metaKey || (event.ctrlKey && event.key !== 'Home' && event.key !== 'End')) return;
        let nextFile = file;
        let nextRank = rank;
        switch (event.key) {
            case 'ArrowLeft': nextFile--; break;
            case 'ArrowRight': nextFile++; break;
            case 'ArrowUp': nextRank++; break;
            case 'ArrowDown': nextRank--; break;
            case 'Home': nextFile = 0; if (event.ctrlKey) nextRank = 9; break;
            case 'End': nextFile = 8; if (event.ctrlKey) nextRank = 0; break;
            default: return; // Enter/Space fall through to the native click.
        }
        event.preventDefault();
        event.stopPropagation();
        dialogRef.current?.querySelector<HTMLButtonElement>(
            `.hitbox[data-file="${Math.max(0, Math.min(8, nextFile))}"][data-rank="${Math.max(0, Math.min(9, nextRank))}"]`
        )?.focus();
    };

    const brushButton = (piece: string) => (
        <button
            key={piece}
            type="button"
            className={`board-editor-brush ${piece === piece.toUpperCase() ? 'board-editor-brush-red' : ''}${letterClass}`}
            onClick={() => setBrush(piece)}
            aria-pressed={brush === piece}
            aria-label={t('dlg.editor.brush', { piece: t(NAMES[piece]) })}
            title={t(NAMES[piece])}
            data-testid={`editor-brush-${piece}`}
        >
            {pieceLabel(piece, pieceStyle)}
        </button>
    );

    return (
        <>
            <div className="board-editor-backdrop" onClick={onCancel} aria-hidden="true" />
            <div
                className="board-editor"
                role="dialog"
                aria-modal="true"
                aria-label={t('dlg.editor.title')}
                ref={dialogRef}
                data-testid="board-editor"
            >
                <div className="xiangqi-board-container board-editor-board">
                    <div className="xiangqi-board">
                        <svg className="board-svg-grid" viewBox="0 0 8 9" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                            {([0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const).map((y) => (
                                <line key={`h${y}`} x1={0} y1={y} x2={8} y2={y} className="grid-line" />
                            ))}
                            <line x1={0} y1={0} x2={0} y2={9} className="grid-line" />
                            <line x1={8} y1={0} x2={8} y2={9} className="grid-line" />
                            {([1, 2, 3, 4, 5, 6, 7] as const).map((x) => (
                                <React.Fragment key={`v${x}`}>
                                    <line x1={x} y1={0} x2={x} y2={4} className="grid-line" />
                                    <line x1={x} y1={5} x2={x} y2={9} className="grid-line" />
                                </React.Fragment>
                            ))}
                            <line x1={3} y1={0} x2={5} y2={2} className="palace-line" />
                            <line x1={5} y1={0} x2={3} y2={2} className="palace-line" />
                            <line x1={3} y1={7} x2={5} y2={9} className="palace-line" />
                            <line x1={5} y1={7} x2={3} y2={9} className="palace-line" />
                        </svg>
                        <div className="river" aria-hidden="true">
                            <span className="river-text">楚{'　'}河</span>
                            <span className="river-text river-text-flipped">漢{'　'}界</span>
                        </div>
                        <div className="hitboxes-layer" onClick={handleBoardClick} role="grid" aria-label={t('dlg.editor.board')} aria-describedby={keyboardHelpId}>
                            {RANKS_TOP_DOWN.map((rank) => <div role="row" key={rank}>{FILES.map((file) => {
                                const piece = board[rank][file];
                                return (
                                    <div role="gridcell" key={file}><button
                                        type="button"
                                        className="hitbox"
                                        style={{ left: leftFor(file), top: topFor(rank) }}
                                        data-file={file}
                                        data-rank={rank}
                                        data-brush={brush === 'erase' ? 'erase' : undefined}
                                        aria-label={t('dlg.editor.square', {
                                            square: `${FILE_LABELS[file]}${rank}`,
                                            content: piece ? t(NAMES[piece]) : t('dlg.editor.empty'),
                                            action: brush === 'erase' || piece === brush ? t('dlg.editor.clear') : t('dlg.editor.place', { piece: t(NAMES[brush]) }),
                                        })}
                                        aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Home End Control+Home Control+End Enter Space"
                                        tabIndex={focusedSquare.file === file && focusedSquare.rank === rank ? 0 : -1}
                                        onFocus={() => setFocusedSquare({ file, rank })}
                                        onKeyDown={event => handleSquareKeyDown(event, file, rank)}
                                    /></div>
                                );
                            })}</div>)}
                        </div>
                        <div className="pieces-layer" aria-hidden="true">
                            {RANKS_TOP_DOWN.map((rank) => FILES.map((file) => {
                                const piece = board[rank][file];
                                if (!piece) return null;
                                const isRed = piece === piece.toUpperCase();
                                return (
                                    <div
                                        key={`piece-${file}-${rank}`}
                                        className={`piece ${isRed ? 'red' : 'black'}${letterClass}`}
                                        style={{ left: leftFor(file), top: topFor(rank) }}
                                    >
                                        {pieceLabel(piece, pieceStyle)}
                                    </div>
                                );
                            }))}
                        </div>
                    </div>
                </div>

                <div className="board-editor-side">
                    <div className="board-editor-row board-editor-titlebar">
                        <h2>{t('dlg.editor.title')}</h2>
                        <button type="button" className="settings-close-btn" onClick={onCancel} aria-label={t('dlg.editor.close')}>
                            <IconX />
                        </button>
                    </div>
                    <div className="board-editor-palette" role="group" aria-label={t('dlg.editor.palette')}>
                        {RED_PIECES.map(brushButton)}
                        <button
                            type="button"
                            className="board-editor-brush board-editor-brush-erase"
                            onClick={() => setBrush('erase')}
                            aria-pressed={brush === 'erase'}
                            aria-label={t('dlg.editor.erase')}
                            title={t('dlg.editor.eraseTitle')}
                            data-testid="editor-brush-erase"
                            data-editor-first
                        >
                            ✕
                        </button>
                        {BLACK_PIECES.map(brushButton)}
                    </div>
                    <p id={keyboardHelpId} className="board-editor-keyboard-help">{t('dlg.editor.keyboardHelp')}</p>
                    <div className="board-editor-row" role="group" aria-label={t('dlg.editor.history')}>
                        <button type="button" className="pill-btn" disabled={!history.past.length} onClick={() => { followBoard(); dispatch({ type: 'undo' }); }} data-testid="editor-undo">{t('dlg.editor.undo')}</button>
                        <button type="button" className="pill-btn" disabled={!history.future.length} onClick={() => { followBoard(); dispatch({ type: 'redo' }); }} data-testid="editor-redo">{t('dlg.editor.redo')}</button>
                    </div>
                    <div className="board-editor-row" role="group" aria-label={t('dlg.editor.sideToMove')}>
                        <button type="button" className={`pill-btn ${side === 'w' ? 'pill-btn-active' : ''}`} onClick={() => { followBoard(); setSide('w'); }} aria-pressed={side === 'w'} data-testid="editor-side-red">{t('dlg.editor.redToMove')}</button>
                        <button type="button" className={`pill-btn ${side === 'b' ? 'pill-btn-active' : ''}`} onClick={() => { followBoard(); setSide('b'); }} aria-pressed={side === 'b'} data-testid="editor-side-black">{t('dlg.editor.blackToMove')}</button>
                    </div>
                    <div className="board-editor-row">
                        <button type="button" className="pill-btn" onClick={() => { followBoard(); setBoard(parseFenBoard(START_FEN)); }} data-testid="editor-start">{t('dlg.editor.startPosition')}</button>
                        <button type="button" className="pill-btn" onClick={() => { followBoard(); setBoard(emptyBoard()); }} data-testid="editor-clear">{t('dlg.editor.clearBoard')}</button>
                    </div>
                    <p className="board-editor-problem" role="status" data-ok={problem ? undefined : 'true'} data-testid="editor-problem">
                        {problem ?? t('dlg.editor.legal')}
                    </p>
                    <div className="board-editor-fen-row">
                        <label className="sr-only" htmlFor="board-editor-fen">{t('dlg.editor.fenLabel')}</label>
                        <input
                            id="board-editor-fen"
                            className="board-editor-fen"
                            data-testid="editor-fen"
                            type="text"
                            spellCheck={false}
                            autoComplete="off"
                            autoCapitalize="off"
                            autoCorrect="off"
                            value={fenDraft ?? fen}
                            /* Persistent description for when the reader returns; the notice below announces once. */
                            aria-invalid={fenNotice?.invalid}
                            aria-describedby={fenNotice ? 'board-editor-fen-notice' : undefined}
                            onChange={(event) => { clearCopyFeedback(); setFenDraft(event.target.value); setFenNotice(null); }}
                            onKeyDown={(event) => { if (!isComposingKey(event.nativeEvent) && event.key === 'Enter') { event.preventDefault(); loadFenDraft(); } }}
                        />
                        <button type="button" className="pill-btn" onClick={loadFenDraft} data-testid="editor-fen-load">{t('dlg.load')}</button>
                        <button type="button" className="pill-btn" onClick={() => void copyFen()} title={t('dlg.editor.copyTitle')} data-testid="editor-fen-copy">
                            {copied ? t('game.copied') : t('dlg.editor.copy')}
                        </button>
                    </div>
                    {fenNotice ? <p id="board-editor-fen-notice" className="board-editor-fen-notice" role="status" data-testid="editor-fen-notice">{fenNotice.message}</p> : null}
                    <div className="board-editor-row">
                        <button type="button" className="gc-btn" onClick={onCancel}>{t('dlg.editor.cancel')}</button>
                        <button
                            type="button"
                            className="gc-btn new-game-start-btn"
                            onClick={applyPosition}
                            disabled={fenDraft === null && problem !== null}
                            title={fenDraft !== null ? t('dlg.editor.validateTitle') : problem ?? t('dlg.editor.loadTitle')}
                            data-testid="editor-done"
                        >
                            {t('dlg.editor.done')}
                        </button>
                    </div>
                </div>
            </div>
        </>
    );
}
