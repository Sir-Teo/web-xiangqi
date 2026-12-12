import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MoveListTree } from './MoveListTree';
import { START_FEN, parseFenBoard, type BoardState } from '../../utils/xiangqi';

/**
 * The hint shows only for a criticised move whose engine choice differs from the move played;
 * the note only for a critical grade.
 */
const ROOT = 'root';
const board: BoardState = parseFenBoard(START_FEN);

type Overrides = Record<string, unknown>;

function render(overrides: Overrides) {
    const tree: Record<string, unknown> = {
        [ROOT]: { id: ROOT, parentId: null, childrenIds: ['n1'], record: undefined },
        n1: {
            id: 'n1',
            parentId: ROOT,
            childrenIds: [],
            record: {
                uci: 'h2e2', piece: 'C', captured: '', board,
                sideToMove: 'b', inCheck: false, ply: 1, ...overrides,
            },
        },
    };
    return renderToStaticMarkup(
        <MoveListTree
            treeNodes={tree as never}
            moveStructure={tree as never}
            rootNodeId={ROOT}
            rootFen={START_FEN}
            currentNodeId="n1"
            activeLineNodeIds={['n1']}
            onNavigateNode={() => {}}
        />
    );
}

describe('the coach hint beside a criticised move', () => {
    it('names the engine move when it differs from the one played', () => {
        const html = render({ quality: 'blunder', bestMove: 'b2e2' });
        expect(html).toContain('mtree-coach-hint');
        expect(html).toContain('Engine suggested');
    });

    it('says nothing when the engine agrees with the move played', () => {
        // `bestMove === uci` means the engine confirmed the move.
        expect(render({ quality: 'blunder', bestMove: 'h2e2' })).not.toContain('mtree-coach-hint');
    });

    it('says nothing on a move the review did not criticise', () => {
        expect(render({ quality: 'good', bestMove: 'b2e2' })).not.toContain('mtree-coach-hint');
        expect(render({ quality: 'best', bestMove: 'b2e2' })).not.toContain('mtree-coach-hint');
    });
});

describe('the review note under a move', () => {
    it('shows it for a critical grade', () => {
        const html = render({ quality: 'mistake', bestMove: 'b2e2', reviewNote: 'Loses a chariot.' });
        expect(html).toContain('mtree-review-note');
        expect(html).toContain('Loses a chariot.');
    });

    it('withholds it from a move the review approved of', () => {
        const html = render({ quality: 'good', bestMove: 'b2e2', reviewNote: 'Loses a chariot.' });
        expect(html).not.toContain('mtree-review-note');
    });

    it('has nothing to show when the review wrote no note', () => {
        expect(render({ quality: 'blunder', bestMove: 'b2e2' })).not.toContain('mtree-review-note');
    });
});

describe('the review label under a move', () => {
    it('names an only move, which the review approved of', () => {
        const html = render({ quality: 'best', bestMove: 'h2e2', reviewLabel: 'only-move' });
        expect(html).toContain('data-testid="move-review-label"');
        expect(html).toContain('>Only move<');
    });

    it('names a missed win beside the note', () => {
        const html = render({ quality: 'blunder', bestMove: 'b2e2', reviewNote: 'Big miss.', reviewLabel: 'missed-win' });
        expect(html).toContain('>Missed win<');
        expect(html).toContain('Big miss.');
    });

    it('shows nothing for an unlabelled move', () => {
        expect(render({ quality: 'best', bestMove: 'h2e2' })).not.toContain('move-review-label');
    });
});
