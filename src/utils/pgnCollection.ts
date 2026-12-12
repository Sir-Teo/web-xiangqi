import { type RecordedResult } from './recordedResult';
import { parseResultTag, readRecordedResultPgn } from './recordedResultPgn';
import { MAX_STUDY_LINE_MOVES, MAX_STUDY_TREE_NODES } from './studyLimits';
import { stripDelimited } from './stripDelimited';
import { atPgnLineStart, pgnLineEnd } from './pgnText';
import { extractPgnEvalCommands, parsePgnMoveQuality } from './pgnEvaluation';
import { appendPgnGlyph } from './moveGlyphs';
import { readStudyAnalysisPgn } from './studyAnalysisText';
import { normalizeSavedGame, type SavedGame, type SavedMoveTreeNode, MAX_SAVED_GAMES } from './savedGameFormat';
import { extractPgnMetadata } from './pgnMetadata';
import { MAX_MOVE_COMMENT_LENGTH, normalizeMoveComment } from './moveComment';
import { findFenProblem } from './positionSetup';
import { FileProblemError, fileProblemOf, type FileProblem } from './fileProblem';
import { START_FEN, parseFenBoard, validateMoveStr, type BoardState, type Side } from './xiangqi';

// Snapshot histories can make a study several MB; parsing runs in a cancellable worker.
export const MAX_COLLECTION_TEXT_LENGTH = 8_000_000;
/** The problem for a collection over `MAX_COLLECTION_TEXT_LENGTH` characters. */
export const COLLECTION_TOO_LARGE: FileProblem = { code: 'collectionTooLarge', max: MAX_COLLECTION_TEXT_LENGTH };
function fail(problem: FileProblem): never { throw new FileProblemError(problem); }
export type CollectionGame = Omit<SavedGame, 'id' | 'savedAt'>;
type Token = { kind: 'tag' | 'comment' | 'symbol'; value: string };
const RESULTS: Record<string, SavedGame['result']> = { '1-0': 'red', '0-1': 'black', '1/2-1/2': 'draw', '*': 'ongoing' };

/** Sticky, exhaustive scanning: unknown movetext is rejected, never skipped. */
function* tokens(text: string): Generator<Token> {
    const tag = /\[\s*([A-Za-z][A-Za-z0-9_]*)\s+"(?:\\.|[^"\\])*"\s*\]/y;
    const symbol = /(?:1\/2-1\/2|1-0|0-1|\*|\d+\.+|\$\d+|[!?]+|[()]|[^\s{}[\]();!?$*]+)/y;
    let i = 0;
    while (i < text.length) {
        if (/\s|\uFEFF/.test(text[i])) { i++; continue; }
        // Lines end at CR as well as LF.
        if (text[i] === '%' && atPgnLineStart(text, i)) {
            i = pgnLineEnd(text, i) + 1; continue;
        }
        if (text[i] === ';' || text[i] === '{') {
            const brace = text[i] === '{';
            const end = brace ? text.indexOf('}', i + 1) : pgnLineEnd(text, i + 1);
            if (brace && end < 0) fail({ code: 'pgnUnclosedComment' });
            yield { kind: 'comment', value: text.slice(i + 1, end < 0 ? text.length : end) };
            i = end < 0 ? text.length : end + 1;
            continue;
        }
        const pattern = text[i] === '[' ? tag : symbol;
        pattern.lastIndex = i;
        const match = pattern.exec(text);
        if (!match) fail({ code: 'pgnUnrecognized', near: text.slice(i, i + 24) });
        yield { kind: text[i] === '[' ? 'tag' : 'symbol', value: match[0] };
        i = pattern.lastIndex;
    }
}

/** Decides refusal without building the normalized string for an oversized note. */
function exceedsPlainCommentLimit(previous: string | undefined, text: string): boolean {
    let length = previous?.length ?? 0;
    for (const word of text.matchAll(/\S+/g)) {
        if (length) length++;
        length += word[0].length;
        if (length > MAX_MOVE_COMMENT_LENGTH) return true;
    }
    return false;
}

type Cursor = { board: BoardState; side: Side; children: SavedMoveTreeNode[]; ply: number; node?: SavedMoveTreeNode; parent?: Cursor };
function parseGame(input: Token[]): CollectionGame {
    let seenMovetext = false;
    for (const token of input) {
        if (token.kind === 'symbol') seenMovetext = true;
        if (token.kind === 'tag' && seenMovetext) fail({ code: 'pgnHeaderInMoves' });
    }
    const headers = input.filter(t => t.kind === 'tag').map(t => t.value).join('\n');
    const tags: Record<string, string> = Object.create(null);
    for (const token of input.filter(t => t.kind === 'tag')) {
        const match = /^\[\s*(\w+)\s+"((?:\\.|[^"\\])*)"/.exec(token.value)!;
        const key = match[1].toLowerCase();
        if (key in tags) fail({ code: 'pgnDuplicateHeader', header: match[1] });
        tags[key] = match[2].replace(/\\(["\\])/g, '$1');
    }
    if (tags.variant && !/^(xiangqi|chinese chess)$/i.test(tags.variant)) fail({ code: 'pgnVariant', variant: tags.variant });
    if (tags.result && !(Object.hasOwn(RESULTS, tags.result))) fail({ code: 'pgnResultHeader' });
    const fen = tags.fen || `${START_FEN} w - - 0 1`;
    const base = normalizeSavedGame({ id: 'preview', savedAt: 1, gameMode: 'PvP', moves: [], startFen: fen });
    // Explain why, using the same sentence as the FEN field.
    if (!base) {
        const setup = findFenProblem(fen);
        fail({ code: 'pgnFen', ...(setup ? { setup } : {}) });
    }
    const root: SavedMoveTreeNode[] = [];
    let cursor: Cursor = { board: parseFenBoard(fen), side: fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w', children: root, ply: 0 };
    const stack: Cursor[] = [];
    let nodes = 0;
    let result: string | undefined;
    let rootComment: string | undefined;
    let rootResult: RecordedResult | undefined;
    /** Inside a variation whose first move has not been read yet. */
    let awaitingVariationMove = false;
    function addComment(text: string) {
        if (!text.trim()) return;
        // A note before a variation's first move has nowhere to live (the cursor still points
        // at the branch point's move), so refuse it rather than misattach it.
        if (awaitingVariationMove) fail({ code: 'pgnVariationNote' });
        // No `]` means no commands: refuse an overlong note before decoding.
        if (text.length > MAX_MOVE_COMMENT_LENGTH && !text.includes(']')
            && (cursor.node || nodes === 0)
            && exceedsPlainCommentLimit(cursor.node ? cursor.node.comment : rootComment, text)) {
            fail({ code: cursor.node ? 'pgnMoveNoteTooLong' : 'pgnStartNoteTooLong', max: MAX_MOVE_COMMENT_LENGTH });
        }
        const recordedResult = readRecordedResultPgn(text);
        const withoutResult = stripDelimited(text, '[%xqresult ', ']', '');
        if (!cursor.node) {
            // Defensive; the variation-preface check above should catch this.
            if (nodes > 0) fail({ code: 'pgnVariationNote' });
            if (recordedResult) rootResult = recordedResult;
            const { prose } = extractPgnEvalCommands(stripDelimited(withoutResult, '[%xqanalysis ', ']', ''));
            const joined = [rootComment, prose].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
            if (joined.length > MAX_MOVE_COMMENT_LENGTH) fail({ code: 'pgnStartNoteTooLong', max: MAX_MOVE_COMMENT_LENGTH });
            rootComment = normalizeMoveComment(joined);
            return;
        }
        if (recordedResult) cursor.node.recordedResult = recordedResult;
        const analysis = readStudyAnalysisPgn(text);
        if (analysis && analysis.move === cursor.node.uci) cursor.node.analysis = analysis;
        const { evaluation, prose } = extractPgnEvalCommands(stripDelimited(withoutResult, '[%xqanalysis ', ']', ''));
        if (evaluation) {
            cursor.node.evalScore = evaluation.evalScore;
            cursor.node.evalDepth = evaluation.evalDepth;
            cursor.node.evalScoreKind = evaluation.evalScoreKind;
        }
        const joined = [cursor.node.comment, prose].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
        if (joined.length > MAX_MOVE_COMMENT_LENGTH) fail({ code: 'pgnMoveNoteTooLong', max: MAX_MOVE_COMMENT_LENGTH });
        cursor.node.comment = normalizeMoveComment(joined);
    }
    for (const token of input) {
        if (token.kind === 'tag') continue;
        if (token.kind === 'comment') { addComment(token.value); continue; }
        const value = token.value;
        if (/^\d+\.+$/.test(value)) continue;
        if (/^(\$\d+|[!?]+)$/.test(value)) {
            const hasGlyph = cursor.node ? appendPgnGlyph(cursor.node, value) : false;
            const quality = parsePgnMoveQuality(value);
            if (quality && cursor.node) cursor.node.quality = quality;
            else if (!hasGlyph) addComment(value);
            continue;
        }
        if (value === '(') {
            if (!cursor.parent) fail({ code: 'pgnVariationNoMove' });
            stack.push(cursor); cursor = cursor.parent; awaitingVariationMove = true; continue;
        }
        if (value === ')') {
            const previous = stack.pop();
            if (!previous || cursor === previous.parent) fail({ code: 'pgnEmptyVariation' });
            cursor = previous; awaitingVariationMove = false; continue;
        }
        if (Object.hasOwn(RESULTS, value)) {
            if (stack.length) fail({ code: 'pgnResultInVariation' });
            result = value; continue;
        }
        if (result) fail({ code: 'pgnMovesAfterResult' });
        if (!/^[a-i][0-9][a-i][0-9]$/i.test(value)) fail({ code: 'pgnUnsupportedMove', move: value });
        if (++nodes > MAX_STUDY_TREE_NODES) fail({ code: 'pgnNodes', max: MAX_STUDY_TREE_NODES });
        if (cursor.ply >= MAX_STUDY_LINE_MOVES) fail({ code: 'pgnLine', max: MAX_STUDY_LINE_MOVES });
        const uci = value.toLowerCase();
        const checked = validateMoveStr(uci, cursor.board, cursor.side);
        if (!checked.ok || !checked.mv) fail({ code: 'pgnIllegalMove', move: uci, ...(checked.reason ? { reason: checked.reason } : {}) });
        const board = cursor.board.map(row => [...row]);
        const mv = checked.mv;
        board[mv.toRank][mv.toFile] = board[mv.fromRank][mv.fromFile];
        board[mv.fromRank][mv.fromFile] = '';
        const node: SavedMoveTreeNode = { uci, children: [] };
        cursor.children.push(node);
        cursor = { board, side: cursor.side === 'w' ? 'b' : 'w', node, parent: cursor, children: node.children!, ply: cursor.ply + 1 };
        awaitingVariationMove = false;
    }
    if (stack.length) fail({ code: 'pgnUnclosedVariation' });
    const metadata = extractPgnMetadata(headers);
    if (!nodes && !rootComment && !tags.fen && !rootResult && !parseResultTag(result ?? tags.result) && !metadata) fail({ code: 'pgnNoMoves' });
    if (result && tags.result && result !== tags.result) fail({ code: 'pgnResultDisagrees' });
    const moves: string[] = [];
    let finalNode = root[0];
    for (let node = root[0]; node; node = node.children?.[0] as SavedMoveTreeNode) { moves.push(node.uci); finalNode = node; }
    const declared = parseResultTag(result ?? tags.result);
    if (declared) { if (finalNode) finalNode.recordedResult = declared; else rootResult = declared; }
    return { gameMode: 'PvP', moves, moveTree: root, startFen: tags.fen, rootComment, ...(rootResult ? { rootResult } : {}),
        ...(nodes && tags.xiangqimainline === '1' ? { mainLinePinned: true as const } : {}),
        metadata, opening: tags.opening,
        ...(finalNode?.evalScore === undefined ? {} : { finalEval: finalNode.evalScore, finalEvalKind: finalNode.evalScoreKind }),
        result: RESULTS[result || tags.result || '*'] };
}

/** Token-aware game boundaries, including multiple games on one physical line. */
export function parsePgnCollection(text: string): CollectionGame[] {
    if (text.length > MAX_COLLECTION_TEXT_LENGTH) fail(COLLECTION_TOO_LARGE);
    const games: CollectionGame[] = [];
    let current: Token[] = [];
    let depth = 0;
    let hasMoves = false;
    let ended = false;
    const finish = () => {
        if (!current.length) return;
        if (games.length >= MAX_SAVED_GAMES) fail({ code: 'collectionTooManyGames', max: MAX_SAVED_GAMES });
        try { games.push(parseGame(current)); }
        catch (error) {
            const problem = fileProblemOf(error);
            if (!problem) throw error;
            fail({ code: 'game', number: games.length + 1, problem });
        }
        current = []; depth = 0; hasMoves = false; ended = false;
    };
    for (const token of tokens(text)) {
        if ((ended && token.kind !== 'comment') || (token.kind === 'tag' && hasMoves && depth === 0)) finish();
        current.push(token);
        if (token.kind !== 'symbol') continue;
        if (token.value === '(') depth++;
        else if (token.value === ')') depth--;
        else if (Object.hasOwn(RESULTS, token.value) && depth === 0) ended = true;
        else if (!/^\d+\.+$/.test(token.value)) hasMoves = true;
    }
    finish();
    if (!games.length) fail({ code: 'pgnNoGames' });
    return games;
}
