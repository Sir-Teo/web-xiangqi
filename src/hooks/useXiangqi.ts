import { validateMoveSequence, validateMoveTree } from '../utils/moveValidation';
import { studyCapacityError, studyCapacityMessage } from '../utils/studyLimits';
import { normalizeRecordedResult, type RecordedResult } from '../utils/recordedResult';
import { type EvaluationScoreKind } from '../utils/engineEvalReading';
import { makeEnginePositionCommand } from '../utils/engineTags';
import { normalizeMoveEvaluation, replaceMoveEvaluation, type MoveEvaluation } from '../utils/moveEvaluation';
import { normalizeMoveGlyphs, type MoveGlyphs } from '../utils/moveGlyphs';
import { normalizeStudyAnalysis, type StudyAnalysis } from '../utils/studyAnalysis';
import type { GameMetadata } from '../utils/gameMetadata';
import { describeFenProblem } from '../utils/positionSetup';
import { useMemo, useRef, useState, useCallback } from 'react';
import type {
    BoardState,
    Side
} from '../utils/xiangqi';
import {
    START_FEN,
    parseFenBoard,
    legalMovesFrom,
    validatePieceMove,
    boardToFen,
    squareToUci,
    uciToSquare,
    pieceSide,
    isInCheck,
    hasAnyLegalMove,
} from '../utils/xiangqi';
import type { ReviewMoveQuality } from '../utils/review';
import type { ReviewMoveLabel } from '../utils/reviewLabels';
import { getMovesToNode } from '../utils/moveTreePath';
import { findSavedTreePath } from '../utils/savedTreePath';
import { halfmoveClockAtNode } from '../utils/moveHalfmoveClock';
import { removeSubtree } from '../utils/moveTreeEdit';
import { getStudyMainLine, pinStudyMainLine, unpinStudyMainLine } from '../utils/studyMainLine';
import { restoreRemovedSubtree } from '../utils/restoreRemovedSubtree';
import { appendMoveTreeLine } from '../utils/appendMoveTreeLine';
import { MAX_STUDY_LINE_MOVES as MAX_SAVED_MOVES, MAX_STUDY_TREE_NODES as MAX_SAVED_TREE_NODES } from '../utils/studyLimits';
import { isSameMoveComment, normalizeMoveComment } from '../utils/moveComment';
import { bestLineForMove } from '../utils/engineBestLine';

export type GameResult = 'red-wins' | 'black-wins' | 'draw' | null;

export interface MoveRecord extends MoveEvaluation, MoveGlyphs {
    recordedResult?: RecordedResult;
    /** Imported/saved annotations are durable; ordinary live scores remain transient. */
    persistEvaluation?: boolean;
    uci: string;
    piece: string;
    captured: string;
    evalScore?: number;
    bestMove?: string; // engine's best move from the parent position (set during review)
    /** The engine's full line from the parent position, starting with `bestMove`. */
    bestLine?: string[];
    quality?: ReviewMoveQuality;
    swing?: number;
    winPercentLoss?: number;
    reviewNote?: string;
    /** Only move, missed win or slower mate; see `utils/reviewLabels`. */
    reviewLabel?: ReviewMoveLabel;
    /** The reader's note; separate from `reviewNote`, which each review re-run overwrites. */
    comment?: string;
    analysis?: StudyAnalysis;
    board: BoardState;
    sideToMove: Side;
    inCheck: boolean;
    ply: number;
}

export interface MoveTreeNode {
    /** Root-position declaration; move declarations live on record. */
    recordedResult?: RecordedResult;
    /** Root only: first children define an explicitly chosen study main line. */
    mainLinePinned?: true;
    /** Session-local revision distinguishes a later promotion from deletion Undo. */
    mainLineRevision?: number;
    /** Prose about the starting position; move notes live on record. */
    comment?: string;
    id: string;
    parentId: string | null;
    childrenIds: string[];
    record?: MoveRecord;
}

/** Physical moves and child order; annotations deliberately cannot be read here. */
export type MoveTreeStructure = Record<string, Pick<MoveTreeNode, 'id' | 'parentId' | 'childrenIds' | 'mainLinePinned'> & {
    record?: Pick<MoveRecord, 'uci' | 'piece' | 'captured' | 'board' | 'sideToMove' | 'inCheck' | 'ply'>;
}>;

export type MoveTreeSnapshot = {
    treeNodes: Record<string, MoveTreeNode>;
    activeLineNodeIds: string[];
    currentMoveIndex: number;
    rootFen: string;
    gameIdentity: object;
};

/** The whole game as it stands, for putting back after an exercise borrowed the board. */
export interface GameOnBoard {
    treeNodes: Record<string, MoveTreeNode>;
    moveStructure: MoveTreeStructure;
    gameMetadata: GameMetadata | undefined;
    rootPosition: RootPosition;
    activeLineNodeIds: string[];
    currentMoveIndex: number;
    gameResult: GameResult;
    nodeCounter: number;
}

export type MoveSequenceValidation =
    | { ok: true }
    | { ok: false; failedIndex: number; move: string; reason: string };

export type SerializableMoveTreeNode = MoveEvaluation & MoveGlyphs & {
    recordedResult?: RecordedResult;
    uci: string;
    comment?: string;
    analysis?: StudyAnalysis;
    children?: SerializableMoveTreeNode[];
};

function logMoveDiagnosticWarning(message: string, ...details: unknown[]) {
    if (import.meta.env.DEV) {
        console.warn(message, ...details);
    }
}

function logMoveDiagnosticError(message: string, ...details: unknown[]) {
    if (import.meta.env.DEV) {
        console.error(message, ...details);
    }
}

export interface RootPosition {
    board: BoardState;
    sideToMove: Side;
    inCheck: boolean;
    fullmove: number;
    /** Halfmove clock from the starting FEN; Pikafish adjudicates the move limit from it. */
    halfmove: number;
}

const ROOT_NODE_ID = 'root';

function createRootTree(comment?: string): Record<string, MoveTreeNode> {
    return {
        [ROOT_NODE_ID]: {
            id: ROOT_NODE_ID,
            comment: normalizeMoveComment(comment),
            parentId: null,
            childrenIds: [],
        },
    };
}

function createStartRootPosition(): RootPosition {
    return {
        board: parseFenBoard(START_FEN),
        sideToMove: 'w',
        inCheck: false,
        fullmove: 1,
        halfmove: 0,
    };
}

function parseRootPositionFromFen(fen: string): RootPosition | null {
    try {
        // Same check the New Game field explains, so refusal and message never disagree.
        if (describeFenProblem(fen)) return null;
        const parts = fen.trim().split(/\s+/);
        const board = parseFenBoard(parts[0]);
        const side = parts[1] as Side;
        const fullmove = parts[5] === undefined ? 1 : Number(parts[5]);
        const halfmove = parts[4] === undefined ? 0 : Number(parts[4]);
        return {
            board,
            sideToMove: side,
            inCheck: isInCheck(board, side),
            fullmove,
            halfmove,
        };
    } catch {
        return null;
    }
}

function fullmoveForPly(rootPosition: RootPosition, ply: number) {
    const normalizedPly = Math.max(0, Math.trunc(ply));
    const blackRootOffset = rootPosition.sideToMove === 'b' ? 1 : 0;
    return rootPosition.fullmove + Math.floor((normalizedPly + blackRootOffset) / 2);
}

/**
 * Pikafish’s rule-60 counter at a node, reset by captures and adjusted for checks.
 * Derived from ancestry rather than stored, so it cannot go stale on replay or branching.
 */
function halfmoveForNode(
    treeNodes: MoveTreeStructure,
    nodeId: string,
    rootPosition: RootPosition
): number {
    return halfmoveClockAtNode(treeNodes, nodeId, ROOT_NODE_ID, rootPosition.halfmove);
}

function findPathToNode(treeNodes: Record<string, MoveTreeNode>, nodeId: string): string[] {
    if (!treeNodes[nodeId]) return [];
    const path: string[] = [];
    let cursor: string | null = nodeId;
    while (cursor && cursor !== ROOT_NODE_ID) {
        path.push(cursor);
        cursor = treeNodes[cursor]?.parentId ?? null;
    }
    return path.reverse();
}

function preferredContinuation(treeNodes: Record<string, MoveTreeNode>, startNodeId: string): string[] {
    const continuation: string[] = [];
    let cursor = startNodeId;
    while (treeNodes[cursor]?.childrenIds.length) {
        const children = treeNodes[cursor].childrenIds;
        // Outside the selected line, follow the most recently added branch.
        const preferredChild = children[children.length - 1];
        continuation.push(preferredChild);
        cursor = preferredChild;
    }
    return continuation;
}

function getPositionFromNode(treeNodes: Record<string, MoveTreeNode>, nodeId: string, rootPosition: RootPosition) {
    if (nodeId === ROOT_NODE_ID) {
        return {
            board: rootPosition.board,
            sideToMove: rootPosition.sideToMove,
            inCheck: rootPosition.inCheck,
        };
    }
    const node = treeNodes[nodeId];
    if (!node?.record) {
        return {
            board: rootPosition.board,
            sideToMove: rootPosition.sideToMove,
            inCheck: rootPosition.inCheck,
        };
    }
    return {
        board: node.record.board,
        sideToMove: node.record.sideToMove,
        inCheck: node.record.inCheck,
    };
}

function gameResultForPosition(board: BoardState, sideToMove: Side): GameResult {
    if (!hasAnyLegalMove(board, sideToMove)) {
        return sideToMove === 'w' ? 'black-wins' : 'red-wins';
    }

    // Xiangqi repetition adjudication depends on perpetual check/chase patterns,
    // so a repeated board position alone is not enough to end the game.
    return null;
}

export function useXiangqi() {
    const [treeNodes, setTreeNodes] = useState<Record<string, MoveTreeNode>>(() => createRootTree());
    const [moveStructure, setMoveStructure] = useState<MoveTreeStructure>(treeNodes);
    const [moveCapacityError, setMoveCapacityError] = useState<string | null>(null);
    const [gameMetadata, setGameMetadata] = useState<GameMetadata>();
    const [rootPosition, setRootPosition] = useState<RootPosition>(() => createStartRootPosition());
    const [activeLineNodeIds, setActiveLineNodeIds] = useState<string[]>([]);
    const [currentMoveIndex, setCurrentMoveIndex] = useState<number>(-1);

    const [board, setBoard] = useState<BoardState>(() => parseFenBoard(START_FEN));
    const [sideToMove, setSideToMove] = useState<Side>('w');
    const [selected, setSelected] = useState<{ file: number; rank: number } | null>(null);
    const [validTargets, setValidTargets] = useState<{ file: number; rank: number; capture: boolean }[]>([]);
    const [inCheck, setInCheck] = useState<boolean>(false);
    const [gameResult, setGameResult] = useState<GameResult>(null);

    const nodeCounterRef = useRef(1);

    const currentNodeId = currentMoveIndex >= 0 ? activeLineNodeIds[currentMoveIndex] ?? ROOT_NODE_ID : ROOT_NODE_ID;
    const moveHistory = useMemo(
        () => activeLineNodeIds.map((nodeId) => treeNodes[nodeId]?.record).filter((record): record is MoveRecord => Boolean(record)),
        [activeLineNodeIds, treeNodes]
    );
    // Telemetry re-renders this hook too; reuse unchanged FENs instead of rebuilding paths.
    const currentFen = useMemo(() => boardToFen(
        board,
        sideToMove,
        fullmoveForPly(rootPosition, currentMoveIndex + 1),
        halfmoveForNode(moveStructure, currentNodeId, rootPosition)
    ), [board, sideToMove, rootPosition, currentMoveIndex, moveStructure, currentNodeId]);
    const rootFen = useMemo(() => boardToFen(
        rootPosition.board,
        rootPosition.sideToMove,
        rootPosition.fullmove,
        rootPosition.halfmove
    ), [rootPosition]);

    const syncPositionForNode = useCallback((nextTree: Record<string, MoveTreeNode>, nodeId: string) => {
        const position = getPositionFromNode(nextTree, nodeId, rootPosition);
        setBoard(position.board);
        setSideToMove(position.sideToMove);
        setInCheck(position.inCheck);
        setSelected(null);
        setValidTargets([]);
    }, [rootPosition]);

    const resetBoard = useCallback(() => {
        const rootTree = createRootTree();
        const root = createStartRootPosition();
        setTreeNodes(rootTree);
        setMoveStructure(rootTree);
        setRootPosition(root);
        setGameMetadata(undefined);
        setMoveCapacityError(null);
        setActiveLineNodeIds([]);
        setCurrentMoveIndex(-1);
        setBoard(root.board);
        setSideToMove(root.sideToMove);
        setSelected(null);
        setValidTargets([]);
        setInCheck(root.inCheck);
        setGameResult(null);
        nodeCounterRef.current = 1;
    }, []);

    const loadFen = useCallback((fen: string, rootComment?: string): boolean => {
        const root = parseRootPositionFromFen(fen);
        if (!root) return false;
        const rootTree = createRootTree(rootComment);
        const nextGameResult = gameResultForPosition(root.board, root.sideToMove);
        setTreeNodes(rootTree);
        setMoveStructure(rootTree);
        setRootPosition(root);
        setGameMetadata(undefined);
        setMoveCapacityError(null);
        setActiveLineNodeIds([]);
        setCurrentMoveIndex(-1);
        setBoard(root.board);
        setSideToMove(root.sideToMove);
        setSelected(null);
        setValidTargets([]);
        setInCheck(root.inCheck);
        setGameResult(nextGameResult);
        nodeCounterRef.current = 1;
        return true;
    }, []);

    const loadMoves = useCallback((moves: string[], startFen?: string, initialPly?: number, rootComment?: string, mainLinePinned = false) => {
        const root = startFen ? parseRootPositionFromFen(startFen) ?? createStartRootPosition() : createStartRootPosition();
        let currentBoard = root.board;
        let currentSide: Side = root.sideToMove;
        const tree: Record<string, MoveTreeNode> = createRootTree(rootComment);
        if (mainLinePinned) tree[ROOT_NODE_ID] = { ...tree[ROOT_NODE_ID], mainLinePinned: true, mainLineRevision: 1 };
        let parentNodeId = ROOT_NODE_ID;
        const activeLine: string[] = [];
        let counter = 1;
        let lastIndex = -1;

        for (const uci of moves) {
            const from = uciToSquare(uci.substring(0, 2));
            const to = uciToSquare(uci.substring(2, 4));
            if (!from || !to) break;
            const mv = { fromFile: from.file, fromRank: from.rank, toFile: to.file, toRank: to.rank, raw: uci };
            const result = validatePieceMove(currentBoard, mv, currentSide);
            if (!result.ok) break;

            const nextBoard = currentBoard.map(row => [...row]) as BoardState;
            nextBoard[to.rank][to.file] = result.piece || '';
            nextBoard[from.rank][from.file] = '';
            const nextSide: Side = currentSide === 'w' ? 'b' : 'w';
            const nextInCheck = isInCheck(nextBoard, nextSide);

            const nodeId = `n${counter++}`;
            tree[parentNodeId].childrenIds.push(nodeId);
            tree[nodeId] = {
                id: nodeId,
                parentId: parentNodeId,
                childrenIds: [],
                record: {
                    uci,
                    piece: result.piece!,
                    captured: result.captured || '',
                    board: nextBoard,
                    sideToMove: nextSide,
                    inCheck: nextInCheck,
                    ply: lastIndex + 2,
                },
            };

            activeLine.push(nodeId);
            parentNodeId = nodeId;
            lastIndex++;
            currentBoard = nextBoard;
            currentSide = nextSide;
        }

        const selectedPly = Number.isFinite(initialPly)
            ? Math.max(0, Math.min(activeLine.length, Math.trunc(initialPly!))) : activeLine.length;
        const position = getPositionFromNode(tree, activeLine[selectedPly - 1] ?? ROOT_NODE_ID, root);
        nodeCounterRef.current = counter;
        setRootPosition(root);
        setGameMetadata(undefined);
        setMoveCapacityError(null);
        setTreeNodes(tree);
        setMoveStructure(tree);
        setActiveLineNodeIds(activeLine);
        setCurrentMoveIndex(selectedPly - 1);
        setBoard(position.board);
        setSideToMove(position.sideToMove);
        setInCheck(position.inCheck);
        setGameResult(gameResultForPosition(position.board, position.sideToMove));
        setSelected(null);
        setValidTargets([]);
        return activeLine;
    }, []);

    const loadMoveTree = useCallback((moveTree: SerializableMoveTreeNode[], mainLineMoves: string[], startFen?: string, initialPly?: number, rootComment?: string, mainLinePinned = false, navigationMoves?: string[], paths?: { saved?: number[]; navigation?: number[] }) => {
        const root = startFen ? parseRootPositionFromFen(startFen) ?? createStartRootPosition() : createStartRootPosition();
        const tree: Record<string, MoveTreeNode> = createRootTree(rootComment);
        if (mainLinePinned) tree[ROOT_NODE_ID] = { ...tree[ROOT_NODE_ID], mainLinePinned: true, mainLineRevision: 1 };
        let counter = 1;
        const sourceRootFen = boardToFen(root.board, root.sideToMove, root.fullmove, root.halfmove);
        const sourceRootCommand = makeEnginePositionCommand(sourceRootFen, []);

        const appendChildren = (
            children: SerializableMoveTreeNode[] | undefined,
            parentNodeId: string,
            parentBoard: BoardState,
            parentSide: Side,
            plyIndex: number,
            parentPosition: string
        ) => {
            if (!children?.length) return;

            for (const child of children) {
                const uci = String(child.uci || '').trim().toLowerCase();
                const from = uciToSquare(uci.substring(0, 2));
                const to = uciToSquare(uci.substring(2, 4));
                if (!from || !to) continue;
                const mv = { fromFile: from.file, fromRank: from.rank, toFile: to.file, toRank: to.rank, raw: uci };
                const result = validatePieceMove(parentBoard, mv, parentSide);
                if (!result.ok) continue;

                const nextBoard = parentBoard.map(row => [...row]) as BoardState;
                nextBoard[to.rank][to.file] = result.piece || '';
                nextBoard[from.rank][from.file] = '';
                const nextSide: Side = parentSide === 'w' ? 'b' : 'w';
                const nextInCheck = isInCheck(nextBoard, nextSide);
                const nodeId = `n${counter++}`;
                const evaluation = normalizeMoveEvaluation(child);
                const nags = normalizeMoveGlyphs(child.nags);

                tree[parentNodeId].childrenIds.push(nodeId);
                tree[nodeId] = {
                    id: nodeId,
                    parentId: parentNodeId,
                    childrenIds: [],
                    record: {
                        uci,
                        piece: result.piece!,
                        captured: result.captured || '',
                        board: nextBoard,
                        sideToMove: nextSide,
                        inCheck: nextInCheck,
                        ply: plyIndex + 1,
                        ...evaluation,
                        ...(nags ? { nags } : {}),
                        ...(normalizeRecordedResult(child.recordedResult) ? { recordedResult: normalizeRecordedResult(child.recordedResult) } : {}),
                        ...(evaluation.evalScore !== undefined || evaluation.quality ? { persistEvaluation: true } : {}),
                        ...(normalizeMoveComment(child.comment) ? { comment: normalizeMoveComment(child.comment) } : {}),
                        ...(child.analysis ? { analysis: normalizeStudyAnalysis(child.analysis, parentPosition, uci) } : {}),
                    },
                };

                // Extend the branch-local position command instead of re-walking ancestors.
                if (child.children?.length) appendChildren(child.children, nodeId, nextBoard, nextSide, plyIndex + 1,
                    `${parentPosition}${plyIndex === 0 ? ' moves' : ''} ${uci}`);
            }
        };

        appendChildren(moveTree, ROOT_NODE_ID, root.board, root.sideToMove, 0, sourceRootCommand);

        const resolveLine = (moves: string[], preferred?: number[]) => {
            const path = findSavedTreePath(moveTree, moves, preferred);
            const line: string[] = [];
            let cursor = ROOT_NODE_ID;
            for (let i = 0; i < moves.length; i++) {
                const childId = path ? tree[cursor]?.childrenIds[path[i]]
                    : tree[cursor]?.childrenIds.find(id => tree[id]?.record?.uci === moves[i]);
                if (!childId || tree[childId]?.record?.uci !== moves[i]) break;
                line.push(childId); cursor = childId;
            }
            return { line, cursor };
        };
        let { line: activeLine, cursor } = resolveLine(mainLineMoves, paths?.saved);
        // Review annotations and legacy results belong to the saved path even
        // when an explorer match opens another primary-line occurrence.
        const savedLine = activeLine;
        if (navigationMoves) {
            ({ line: activeLine, cursor } = resolveLine(navigationMoves, paths?.navigation));
        }

        // Extend the active line past the saved cursor along first children (the
        // stored main line) so later moves stay reachable; the cursor stays put.
        const cursorIndex = (Number.isFinite(initialPly)
            ? Math.max(0, Math.min(activeLine.length, Math.trunc(initialPly!))) : activeLine.length) - 1;
        while (tree[cursor]?.childrenIds.length) {
            const childId = tree[cursor].childrenIds[0];
            activeLine.push(childId);
            cursor = childId;
        }

        const shouldKeepRootSelected = cursorIndex < 0;
        const activeNodeId = shouldKeepRootSelected ? ROOT_NODE_ID : activeLine[cursorIndex] ?? ROOT_NODE_ID;
        const position = getPositionFromNode(tree, activeNodeId, root);
        nodeCounterRef.current = counter;
        setRootPosition(root);
        setGameMetadata(undefined);
        setMoveCapacityError(null);
        setTreeNodes(tree);
        setMoveStructure(tree);
        setActiveLineNodeIds(activeLine);
        setCurrentMoveIndex(shouldKeepRootSelected ? -1 : cursorIndex);
        setBoard(position.board);
        setSideToMove(position.sideToMove);
        setInCheck(position.inCheck);
        setGameResult(gameResultForPosition(position.board, position.sideToMove));
        setSelected(null);
        setValidTargets([]);
        return navigationMoves ? savedLine : activeLine;
    }, []);

    const jumpToNode = useCallback((nodeId: string) => {
        const targetId = nodeId && treeNodes[nodeId] ? nodeId : ROOT_NODE_ID;
        const activeIndex = targetId === ROOT_NODE_ID ? -1 : activeLineNodeIds.indexOf(targetId);
        const isOnActiveLine = activeLineNodeIds.length > 0 && (targetId === ROOT_NODE_ID || activeIndex >= 0);
        // Viewing an earlier position keeps the selected child at each fork.
        let nextActiveLine = activeLineNodeIds;
        let nextIndex = activeIndex;
        if (!isOnActiveLine) {
            const path = findPathToNode(treeNodes, targetId);
            nextActiveLine = [...path, ...preferredContinuation(treeNodes, targetId)];
            nextIndex = path.length - 1;
        }

        setActiveLineNodeIds(nextActiveLine);
        setCurrentMoveIndex(nextIndex);
        const position = getPositionFromNode(treeNodes, targetId, rootPosition);
        setGameResult(gameResultForPosition(position.board, position.sideToMove));
        syncPositionForNode(treeNodes, targetId);
    }, [activeLineNodeIds, rootPosition, treeNodes, syncPositionForNode]);

    const pinActiveStudyLine = useCallback(() => {
        const next = pinStudyMainLine(treeNodes, ROOT_NODE_ID, activeLineNodeIds);
        setTreeNodes(next); setMoveStructure(next);
    }, [activeLineNodeIds, treeNodes]);

    const unpinMainLine = useCallback(() => {
        const next = unpinStudyMainLine(treeNodes, ROOT_NODE_ID);
        setTreeNodes(next); setMoveStructure(next);
    }, [treeNodes]);

    const openStudyMainLine = useCallback(() => {
        const line = getStudyMainLine(treeNodes, ROOT_NODE_ID);
        if (!line.length) return;
        const nodeId = line[line.length - 1];
        setActiveLineNodeIds(line);
        setCurrentMoveIndex(line.length - 1);
        const position = getPositionFromNode(treeNodes, nodeId, rootPosition);
        setGameResult(gameResultForPosition(position.board, position.sideToMove));
        syncPositionForNode(treeNodes, nodeId);
    }, [treeNodes, rootPosition, syncPositionForNode]);

    /**
     * Remove a move and its whole subtree. The active line is re-extended from the
     * parent; if the board was inside the removed part it steps back to the parent.
     */
    const deleteNode = useCallback((nodeId: string): boolean => {
        const { tree: nextTree, removedIds } = removeSubtree(treeNodes, ROOT_NODE_ID, nodeId);
        if (removedIds.length === 0) return false;
        const parentId = treeNodes[nodeId]?.parentId ?? ROOT_NODE_ID;
        const removed = new Set(removedIds);
        const cutAt = activeLineNodeIds.findIndex((id) => removed.has(id));
        setTreeNodes(nextTree);
        setMoveStructure(nextTree);
        if (cutAt === -1) return true;

        const prefix = activeLineNodeIds.slice(0, cutAt);
        const nextActiveLine = [...prefix, ...preferredContinuation(nextTree, parentId)];
        setActiveLineNodeIds(nextActiveLine);
        if (currentMoveIndex >= cutAt) {
            const nextIndex = cutAt - 1;
            setCurrentMoveIndex(nextIndex);
            const position = getPositionFromNode(nextTree, parentId, rootPosition);
            setGameResult(gameResultForPosition(position.board, position.sideToMove));
            syncPositionForNode(nextTree, parentId);
        }
        return true;
    }, [activeLineNodeIds, currentMoveIndex, rootPosition, syncPositionForNode, treeNodes]);

    const captureGame = useCallback((): GameOnBoard => ({
        treeNodes, moveStructure, gameMetadata, rootPosition, activeLineNodeIds, currentMoveIndex, gameResult,
        nodeCounter: nodeCounterRef.current,
    }), [activeLineNodeIds, currentMoveIndex, gameMetadata, gameResult, moveStructure, rootPosition, treeNodes]);

    /** Puts a captured game back, under the identity it had. */
    const restoreGame = useCallback((game: GameOnBoard) => {
        const nodeId = game.activeLineNodeIds[game.currentMoveIndex] ?? ROOT_NODE_ID;
        const position = getPositionFromNode(game.treeNodes, nodeId, game.rootPosition);
        setTreeNodes(game.treeNodes);
        setMoveStructure(game.moveStructure);
        setGameMetadata(game.gameMetadata);
        setRootPosition(game.rootPosition);
        setMoveCapacityError(null);
        setActiveLineNodeIds(game.activeLineNodeIds);
        setCurrentMoveIndex(game.currentMoveIndex);
        setBoard(position.board);
        setSideToMove(position.sideToMove);
        setInCheck(position.inCheck);
        setSelected(null);
        setValidTargets([]);
        setGameResult(game.gameResult);
        nodeCounterRef.current = game.nodeCounter;
    }, []);

    /**
     * Snapshot for undoing a deletion. `gameIdentity` lets restore refuse snapshots
     * from before a New Game or import, since games often share a starting FEN.
     */
    const captureTreeSnapshot = useCallback((): MoveTreeSnapshot => ({
        treeNodes,
        activeLineNodeIds,
        currentMoveIndex,
        rootFen,
        gameIdentity: rootPosition,
    }), [activeLineNodeIds, currentMoveIndex, rootFen, rootPosition, treeNodes]);

    const restoreDeletedSubtree = useCallback((snapshot: MoveTreeSnapshot, removedId: string): boolean => {
        if (snapshot.gameIdentity !== rootPosition || snapshot.rootFen !== rootFen) return false;
        const preserveNewMainLine = Boolean(treeNodes[ROOT_NODE_ID]?.mainLinePinned)
            && treeNodes[ROOT_NODE_ID]?.mainLineRevision !== snapshot.treeNodes[ROOT_NODE_ID]?.mainLineRevision;
        const restored = restoreRemovedSubtree(treeNodes, snapshot.treeNodes, removedId, preserveNewMainLine);
        if (!restored) return false;
        const previousNodeId = snapshot.currentMoveIndex === -1
            ? ROOT_NODE_ID
            : snapshot.activeLineNodeIds[snapshot.currentMoveIndex];
        const nodeId = restored.restoredIds.get(previousNodeId) ?? previousNodeId;
        if (!restored.tree[nodeId]) return false;
        const line = snapshot.activeLineNodeIds.map(id => restored.restoredIds.get(id) ?? id);
        let parentId = ROOT_NODE_ID;
        for (const id of line) {
            if (restored.tree[id]?.parentId !== parentId) return false;
            parentId = id;
        }
        setTreeNodes(restored.tree);
        setMoveStructure(restored.tree);
        // Keep the selected continuation (also when Undo returns to the root).
        setActiveLineNodeIds([...line, ...preferredContinuation(restored.tree, parentId)]);
        setCurrentMoveIndex(snapshot.currentMoveIndex);
        const position = getPositionFromNode(restored.tree, nodeId, rootPosition);
        setGameResult(gameResultForPosition(position.board, position.sideToMove));
        syncPositionForNode(restored.tree, nodeId);
        return true;
    }, [rootFen, rootPosition, syncPositionForNode, treeNodes]);

    const jumpToMove = useCallback((index: number) => {
        if (index < -1 || index >= activeLineNodeIds.length) return;
        const nodeId = index === -1 ? ROOT_NODE_ID : activeLineNodeIds[index];
        const position = getPositionFromNode(treeNodes, nodeId, rootPosition);
        setCurrentMoveIndex(index);
        setGameResult(gameResultForPosition(position.board, position.sideToMove));
        syncPositionForNode(treeNodes, nodeId);
    }, [activeLineNodeIds, rootPosition, treeNodes, syncPositionForNode]);

    const applyUciMoveAtNode = useCallback((parentNodeId: string, uci: string, evalScore?: number) => {
        const parentNode = treeNodes[parentNodeId];
        if (!parentNode) return false;

        const normalizedUci = String(uci || '').trim().toLowerCase();
        if (!/^[a-i][0-9][a-i][0-9]$/.test(normalizedUci)) {
            logMoveDiagnosticError('Invalid UCI move format:', uci);
            return false;
        }

        const fromSquare = normalizedUci.substring(0, 2);
        const toSquare = normalizedUci.substring(2, 4);

        const from = uciToSquare(fromSquare);
        const to = uciToSquare(toSquare);

        if (!from || !to) {
            logMoveDiagnosticError('Invalid UCI move format:', uci);
            return false;
        }

        const parentPosition = getPositionFromNode(treeNodes, parentNodeId, rootPosition);
        const parentBoard = parentPosition.board;
        const parentSide = parentPosition.sideToMove;
        const mv = {
            fromFile: from.file,
            fromRank: from.rank,
            toFile: to.file,
            toRank: to.rank,
            raw: normalizedUci
        };

        const result = validatePieceMove(parentBoard, mv, parentSide);
        if (!result.ok) {
            logMoveDiagnosticWarning('Invalid programmatic move (engine move rejected):', result.reason, uci, 'Side:', parentSide, 'Piece:', parentBoard[mv.fromRank][mv.fromFile]);
            return false;
        }

        const nextBoard = parentBoard.map((row) => [...row]);
        nextBoard[to.rank][to.file] = result.piece || '';
        nextBoard[from.rank][from.file] = '';

        const nextSide = parentSide === 'w' ? 'b' : 'w';
        const nextInCheck = isInCheck(nextBoard, nextSide);

        const activePrefix = findPathToNode(treeNodes, parentNodeId);
        const existingChildId = parentNode?.childrenIds.find((childId) => treeNodes[childId]?.record?.uci === mv.raw);

        if (!existingChildId) {
            const error = studyCapacityError(Object.keys(treeNodes).length, activePrefix.length + 1);
            if (error) { setMoveCapacityError(studyCapacityMessage(error)); return false; }
        }
        setMoveCapacityError(null);
        if (existingChildId) {
            const existingChild = treeNodes[existingChildId];
            const updatedRecord: MoveRecord | undefined = existingChild.record ? {
                ...existingChild.record,
                evalScore: evalScore ?? existingChild.record.evalScore,
                evalDepth: evalScore !== undefined ? undefined : existingChild.record.evalDepth,
                evalScoreKind: evalScore !== undefined ? undefined : existingChild.record.evalScoreKind,
            } : undefined;

            const nextTree: Record<string, MoveTreeNode> = updatedRecord ? {
                ...treeNodes,
                [existingChildId]: {
                    ...existingChild,
                    record: updatedRecord,
                }
            } : treeNodes;

            setTreeNodes(nextTree);

            const activeFutureStartsWithExistingMove =
                parentNodeId === currentNodeId &&
                activeLineNodeIds[currentMoveIndex + 1] === existingChildId;
            const keptFuture = activeFutureStartsWithExistingMove
                ? activeLineNodeIds.slice(currentMoveIndex + 1)
                : [existingChildId, ...preferredContinuation(nextTree, existingChildId)];
            const nextActiveLine = [...activePrefix, ...keptFuture];
            const nextIndex = activePrefix.length;

            setActiveLineNodeIds(nextActiveLine);
            setCurrentMoveIndex(nextIndex);
            setGameResult(gameResultForPosition(nextBoard, nextSide));
            syncPositionForNode(nextTree, existingChildId);
            return true;
        }

        const newNodeId = `n${nodeCounterRef.current++}`;
        const newRecord: MoveRecord = {
            uci: mv.raw,
            piece: result.piece!,
            captured: result.captured || '',
            evalScore,
            board: nextBoard,
            sideToMove: nextSide,
            inCheck: nextInCheck,
            ply: activePrefix.length + 1,
        };

        const nextTree: Record<string, MoveTreeNode> = {
            ...treeNodes,
            [parentNodeId]: {
                ...parentNode,
                childrenIds: [...parentNode.childrenIds, newNodeId],
            },
            [newNodeId]: {
                id: newNodeId,
                parentId: parentNodeId,
                childrenIds: [],
                record: newRecord,
            },
        };

        setTreeNodes(nextTree);
        setMoveStructure(nextTree);
        setActiveLineNodeIds([...activePrefix, newNodeId]);
        setCurrentMoveIndex(activePrefix.length);
        setGameResult(gameResultForPosition(nextBoard, nextSide));
        syncPositionForNode(nextTree, newNodeId);
        return true;
    }, [activeLineNodeIds, currentMoveIndex, currentNodeId, rootPosition, syncPositionForNode, treeNodes]);

    const applyUciMove = useCallback((uci: string, evalScore?: number) => {
        return applyUciMoveAtNode(currentNodeId, uci, evalScore);
    }, [applyUciMoveAtNode, currentNodeId]);

    /**
     * Play several moves in one state update, reusing existing children (a loop of
     * `applyUciMoveAtNode` would read a stale tree). Stops at the first illegal move;
     * false means nothing was played.
     */
    const applyUciLineAtNode = useCallback((parentNodeId: string, moves: string[]): boolean => {
        const result = appendMoveTreeLine(treeNodes, parentNodeId, moves,
            rootPosition.board, rootPosition.sideToMove, nodeCounterRef.current);
        if (result.capacityError) { setMoveCapacityError(studyCapacityMessage(result.capacityError)); return false; }
        setMoveCapacityError(null);
        const { tree, tipId: cursor, nextNodeId: counter, played } = result;
        const position = getPositionFromNode(tree, cursor, rootPosition);
        if (played === 0) return false;
        nodeCounterRef.current = counter;
        const path = findPathToNode(tree, cursor);
        setTreeNodes(tree);
        setMoveStructure(tree);
        setActiveLineNodeIds([...path, ...preferredContinuation(tree, cursor)]);
        setCurrentMoveIndex(path.length - 1);
        setGameResult(gameResultForPosition(position.board, position.sideToMove));
        syncPositionForNode(tree, cursor);
        return true;
    }, [rootPosition, syncPositionForNode, treeNodes]);

    /** Keep the entire line atomically, preserving the board and chosen future. */
    const keepUciLineAtNode = useCallback((parentNodeId: string, moves: string[], analysis?: StudyAnalysis): 'kept' | 'invalid' | 'full' | 'line-full' => {
        const sourceMoves = getMovesToNode(treeNodes, parentNodeId, ROOT_NODE_ID);
        if (sourceMoves.length + moves.length > MAX_SAVED_MOVES) return 'line-full';
        const result = appendMoveTreeLine(treeNodes, parentNodeId, moves,
            rootPosition.board, rootPosition.sideToMove, nodeCounterRef.current);
        if (result.capacityError) return result.capacityError;
        if (!result.played || result.played !== moves.length) return 'invalid';
        // Root excluded (not serialized); refuse a line storage would reject on reload.
        if (Object.keys(result.tree).length - 1 > MAX_SAVED_TREE_NODES) return 'full';
        const snapshot = normalizeStudyAnalysis(analysis,
            makeEnginePositionCommand(rootFen, sourceMoves), moves[0]);
        if (analysis && !snapshot) return 'invalid';
        const firstId = result.tree[parentNodeId].childrenIds.find(id => result.tree[id]?.record?.uci === moves[0])!;
        const nextTree = snapshot && result.tree === treeNodes ? { ...result.tree } : result.tree;
        if (snapshot) nextTree[firstId] = { ...nextTree[firstId], record: { ...nextTree[firstId].record!, analysis: snapshot } };
        nodeCounterRef.current = result.nextNodeId;
        setTreeNodes(nextTree);
        if (result.tree !== treeNodes) setMoveStructure(result.tree);
        if (parentNodeId === currentNodeId && currentMoveIndex === activeLineNodeIds.length - 1) {
            setActiveLineNodeIds([...activeLineNodeIds, ...preferredContinuation(result.tree, currentNodeId)]);
        }
        return 'kept';
    }, [activeLineNodeIds, currentMoveIndex, currentNodeId, rootFen, rootPosition, treeNodes]);

    const setCurrentNodeEval = useCallback((evalScore: number, evalScoreKind?: EvaluationScoreKind) => {
        if (!Number.isFinite(evalScore) || currentNodeId === ROOT_NODE_ID) return;
        setTreeNodes((prevTree) => {
            const node = prevTree[currentNodeId];
            if (!node?.record) return prevTree;
            const record = replaceMoveEvaluation(node.record, evalScore, undefined, evalScoreKind);
            if (record === node.record) return prevTree;
            return {
                ...prevTree,
                [currentNodeId]: {
                    ...node,
                    record,
                },
            };
        });
    }, [currentNodeId]);

    const getNodeFen = useCallback((nodeId: string): string => {
        const pos = getPositionFromNode(treeNodes, nodeId, rootPosition);
        const node = treeNodes[nodeId];
        const ply = node?.record?.ply ?? 0;
        return boardToFen(
            pos.board,
            pos.sideToMove,
            fullmoveForPly(rootPosition, ply),
            halfmoveForNode(treeNodes, nodeId, rootPosition)
        );
    }, [rootPosition, treeNodes]);

    const getNodeMoves = useCallback((nodeId: string): string[] => (
        getMovesToNode(treeNodes, nodeId, ROOT_NODE_ID)
    ), [treeNodes]);

    const setNodeEval = useCallback((nodeId: string, evalScore: number) => {
        if (!Number.isFinite(evalScore) || nodeId === ROOT_NODE_ID) return;
        setTreeNodes((prevTree) => {
            const node = prevTree[nodeId];
            if (!node?.record) return prevTree;
            const record = replaceMoveEvaluation(node.record, evalScore);
            if (record === node.record) return prevTree;
            return {
                ...prevTree,
                [nodeId]: {
                    ...node,
                    record,
                },
            };
        });
    }, []);

    const setNodeEvals = useCallback((updates: Array<{ nodeId: string; evalScore: number }>) => {
        if (updates.length === 0) return;
        setTreeNodes((prevTree) => {
            let nextTree = prevTree;

            for (const update of updates) {
                const { nodeId, evalScore } = update;
                if (!Number.isFinite(evalScore) || nodeId === ROOT_NODE_ID) continue;
                const node = nextTree[nodeId];
                if (!node?.record) continue;
                const record = replaceMoveEvaluation(node.record, evalScore);
                if (record === node.record) continue;

                if (nextTree === prevTree) {
                    nextTree = { ...prevTree };
                }

                nextTree[nodeId] = {
                    ...node,
                    record,
                };
            }

            return nextTree;
        });
    }, []);

    /** Attach imported/legacy declarations without replacing newer annotations. */
    const restoreRecordedResult = useCallback((nodeId: string, value: unknown, replaceExisting = false) => {
        const recordedResult = normalizeRecordedResult(value);
        if (!recordedResult) return;
        setTreeNodes(tree => {
            const node = tree[nodeId];
            if (!node) return tree;
            const target = node.record ?? node;
            if (target.recordedResult === recordedResult || (target.recordedResult && !replaceExisting)) return tree;
            return { ...tree, [nodeId]: node.record
                ? { ...node, record: { ...node.record, recordedResult } }
                : { ...node, recordedResult } };
        });
    }, []);

    /** An explicit edit can replace or remove a declaration at any position. */
    const setNodeRecordedResult = useCallback((nodeId: string, value: unknown) => {
        const recordedResult = normalizeRecordedResult(value);
        if (value !== undefined && !recordedResult) return;
        setTreeNodes(tree => {
            const node = tree[nodeId];
            if (!node || (node.record ?? node).recordedResult === recordedResult) return tree;
            return { ...tree, [nodeId]: node.record
                ? { ...node, record: { ...node.record, recordedResult } }
                : { ...node, recordedResult } };
        });
    }, []);

    const setNodeGlyphs = useCallback((nodeId: string, value: number[] | undefined) => {
        const nags = normalizeMoveGlyphs(value);
        setTreeNodes(tree => {
            const node = tree[nodeId];
            if (!node?.record || (node.record.nags ?? []).join(',') === (nags ?? []).join(',')) return tree;
            // Keep an explicit undefined so branch Undo cannot resurrect cleared glyphs.
            const record = { ...node.record, nags };
            return { ...tree, [nodeId]: { ...node, record } };
        });
    }, []);

    /** Empty notes are not stored, but an explicit clearing survives branch Undo. */
    const setNodeComment = useCallback((nodeId: string, comment: string) => {
        const normalized = normalizeMoveComment(comment);
        setTreeNodes((prevTree) => {
            const node = prevTree[nodeId];
            if (nodeId === ROOT_NODE_ID && node) {
                if (isSameMoveComment(node.comment, normalized)) return prevTree;
                return { ...prevTree, [nodeId]: { ...node, comment: normalized } };
            }
            if (!node?.record || isSameMoveComment(node.record.comment, normalized)) return prevTree;
            const record = { ...node.record, comment: normalized };
            return { ...prevTree, [nodeId]: { ...node, record } };
        });
    }, []);

    /** Batch note update for imports. */
    const setNodeComments = useCallback((updates: Array<{ nodeId: string; comment: string }>) => {
        if (updates.length === 0) return;
        setTreeNodes((prevTree) => {
            let changed = false;
            const nextTree = { ...prevTree };
            for (const { nodeId, comment } of updates) {
                if (nodeId === ROOT_NODE_ID) continue;
                const node = nextTree[nodeId];
                const normalized = normalizeMoveComment(comment);
                if (!node?.record || !normalized || isSameMoveComment(node.record.comment, normalized)) continue;
                nextTree[nodeId] = { ...node, record: { ...node.record, comment: normalized } };
                changed = true;
            }
            return changed ? nextTree : prevTree;
        });
    }, []);

    const setNodeBestMove = useCallback((nodeId: string, bestMove: string, bestLine?: string[]) => {
        if (!bestMove || nodeId === ROOT_NODE_ID) return;
        const line = bestLineForMove(bestMove, bestLine);
        setTreeNodes((prevTree) => {
            const node = prevTree[nodeId];
            if (!node?.record) return prevTree;
            const sameMove = node.record.bestMove === bestMove;
            const sameLine = (node.record.bestLine ?? []).join(' ') === (line ?? []).join(' ');
            if (sameMove && sameLine) return prevTree;
            const record = { ...node.record, bestMove };
            if (line) record.bestLine = line;
            else delete record.bestLine;
            return { ...prevTree, [nodeId]: { ...node, record } };
        });
    }, []);

    const setNodeReviewDataBulk = useCallback((updates: Array<{
        nodeId: string;
        evalScore?: number;
        evalDepth?: number;
        evalScoreKind?: EvaluationScoreKind;
        persistEvaluation?: boolean;
        bestMove?: string;
        quality?: ReviewMoveQuality;
        swing?: number;
        winPercentLoss?: number;
        reviewNote?: string;
        reviewLabel?: ReviewMoveLabel;
        bestLine?: string[];
    }>, options?: { replaceRecommendations: boolean }) => {
        if (updates.length === 0) return;
        setTreeNodes((prevTree) => {
            let nextTree = prevTree;

            for (const update of updates) {
                if (update.nodeId === ROOT_NODE_ID) continue;
                const node = nextTree[update.nodeId];
                const record = node?.record;
                if (!record) continue;

                const bestMove = options?.replaceRecommendations ? update.bestMove : (update.bestMove ?? record.bestMove);
                const bestLine = options?.replaceRecommendations ? update.bestLine : (update.bestLine ?? record.bestLine);
                const nextLine = bestLineForMove(bestMove, bestLine);
                const nextRecord: MoveRecord = {
                    ...(typeof update.evalScore === 'number' ? replaceMoveEvaluation(record, update.evalScore, update.evalDepth, update.evalScoreKind) : record),
                    bestMove,
                    bestLine: nextLine,
                    quality: update.quality,
                    persistEvaluation: update.persistEvaluation ?? record.persistEvaluation,
                    swing: typeof update.swing === 'number' ? update.swing : undefined,
                    winPercentLoss: typeof update.winPercentLoss === 'number' ? update.winPercentLoss : undefined,
                    reviewNote: update.reviewNote,
                    reviewLabel: update.reviewLabel,
                };

                const changed =
                    nextRecord.evalScore !== record.evalScore ||
                    nextRecord.evalDepth !== record.evalDepth ||
                    nextRecord.evalScoreKind !== record.evalScoreKind ||
                    nextRecord.persistEvaluation !== record.persistEvaluation ||
                    nextRecord.bestMove !== record.bestMove ||
                    (nextRecord.bestLine ?? []).join(' ') !== (record.bestLine ?? []).join(' ') ||
                    nextRecord.quality !== record.quality ||
                    nextRecord.swing !== record.swing ||
                    nextRecord.winPercentLoss !== record.winPercentLoss ||
                    nextRecord.reviewNote !== record.reviewNote ||
                    nextRecord.reviewLabel !== record.reviewLabel;
                if (!changed) continue;

                if (nextTree === prevTree) {
                    nextTree = { ...prevTree };
                }

                nextTree[update.nodeId] = {
                    ...node,
                    record: nextRecord,
                };
            }

            return nextTree;
        });
    }, []);

    const clearReviewData = useCallback((nodeIds: readonly string[]) => {
        setTreeNodes((prevTree) => {
            let nextTree = prevTree;

            for (const nodeId of nodeIds) {
                const node = prevTree[nodeId];
                const record = node?.record;
                if (!record) continue;
                if (
                    record.bestMove === undefined &&
                    record.bestLine === undefined &&
                    record.quality === undefined &&
                    record.swing === undefined &&
                    record.winPercentLoss === undefined &&
                    record.reviewNote === undefined &&
                    record.reviewLabel === undefined
                ) {
                    continue;
                }

                if (nextTree === prevTree) {
                    nextTree = { ...prevTree };
                }

                nextTree[nodeId] = {
                    ...node,
                    record: {
                        ...record,
                        bestMove: undefined,
                        bestLine: undefined,
                        quality: undefined,
                        swing: undefined,
                        winPercentLoss: undefined,
                        reviewNote: undefined,
                        reviewLabel: undefined,
                    },
                };
            }

            return nextTree;
        });
    }, []);

    const onSquareClick = useCallback((file: number, rank: number): string | null => {
        const piece = board[rank][file];

        if (!selected) {
            if (piece && pieceSide(piece) === sideToMove) {
                setSelected({ file, rank });
                setValidTargets(legalMovesFrom(board, file, rank, sideToMove));
            }
            return null;
        }

        if (selected.file === file && selected.rank === rank) {
            setSelected(null);
            setValidTargets([]);
            return null;
        }

        if (piece && pieceSide(piece) === sideToMove) {
            setSelected({ file, rank });
            setValidTargets(legalMovesFrom(board, file, rank, sideToMove));
            return null;
        }

        const uci = squareToUci(selected.file, selected.rank) + squareToUci(file, rank);
        const moved = applyUciMove(uci);
        if (!moved) return null;
        return uci;
    }, [board, selected, sideToMove, applyUciMove]);

    return {
        board,
        sideToMove,
        moveHistory,
        currentMoveIndex,
        currentNodeId,
        rootNodeId: ROOT_NODE_ID,
        gameIdentity: rootPosition,
        gameMetadata,
        setGameMetadata,
        moveCapacityError,
        dismissMoveCapacityError: () => setMoveCapacityError(null),
        treeNodes,
        moveStructure,
        activeLineNodeIds,
        selected,
        validTargets,
        currentFen,
        rootFen,
        inCheck,
        gameResult,
        setGameResult,
        onSquareClick,
        resetBoard,
        applyUciMove,
        applyUciMoveAtNode,
        applyUciLineAtNode,
        keepUciLineAtNode,
        setCurrentNodeEval,
        setNodeEval,
        setNodeEvals,
        setNodeBestMove,
        restoreRecordedResult,
        setNodeRecordedResult,
        setNodeComment,
        setNodeGlyphs,
        setNodeComments,
        setNodeReviewDataBulk,
        clearReviewData,
        getNodeFen,
        getNodeMoves,
        loadMoves,
        loadMoveTree,
        validateMoveTree,
        validateMoveSequence,
        loadFen,
        jumpToMove,
        jumpToNode,
        deleteNode,
        pinActiveStudyLine,
        unpinMainLine,
        openStudyMainLine,
        captureTreeSnapshot,
        restoreDeletedSubtree,
        captureGame,
        restoreGame,
    };
}
