/**
 * The endgames every xiangqi player is taught, as positions to play out.
 *
 * Each entry was checked with the shipped Pikafish before it went in: the
 * claimed result is the engine's verdict at depth 20 from the position given
 * (`node scripts/check-classic-endgames.cjs` prints it again), not a book's.
 * Red is always the side to move and the side the reader plays; `goal` says
 * what Red can achieve against best defence. The draws are lessons too: the
 * extra piece that does not win is worth knowing before a game depends on it.
 */
export interface ClassicEndgame {
    id: string;
    chinese: string;
    name: string;
    fen: string;
    goal: 'win' | 'draw';
    /** One line on what the ending teaches. */
    lesson: string;
}

export const CLASSIC_ENDGAMES: readonly ClassicEndgame[] = [
    {
        id: 'pawn-vs-general',
        chinese: '单兵胜单将',
        name: 'Pawn against a lone general',
        fen: '4k4/9/9/9/4P4/9/9/9/9/3K5 w - - 0 1',
        goal: 'win',
        lesson: 'Your general takes the centre file; the pawn does the rest.',
    },
    {
        id: 'bottom-pawn',
        chinese: '底兵和单将',
        name: 'A pawn on the last rank',
        fen: '3P1k3/9/9/9/9/9/9/9/9/4K4 w - - 0 1',
        goal: 'draw',
        lesson: 'A pawn that reaches the bottom rank can only move sideways, and no longer wins.',
    },
    {
        id: 'rook-vs-two-advisors',
        chinese: '单车胜双士',
        name: 'Rook against two advisors',
        fen: '3aka3/9/9/9/9/9/9/9/9/R4K3 w - - 0 1',
        goal: 'win',
        lesson: 'Use the general to hold a file, then the rook breaks the advisors.',
    },
    {
        id: 'rook-vs-horse',
        chinese: '单车胜单马',
        name: 'Rook against a horse',
        fen: '4k4/4n4/9/9/9/9/9/9/9/R2K5 w - - 0 1',
        goal: 'win',
        lesson: 'Pin or separate the horse from its general, and it falls.',
    },
    {
        id: 'rook-vs-full-defence',
        chinese: '单车难胜士象全',
        name: 'Rook against a full defence',
        fen: '2bakab2/9/9/9/9/9/9/9/9/R2K5 w - - 0 1',
        goal: 'draw',
        lesson: 'Two advisors and two elephants hold a lone rook. Try, and see why.',
    },
    {
        id: 'cannon-advisor',
        chinese: '炮仕胜单将',
        name: 'Cannon and advisor against a lone general',
        fen: '4k4/9/9/9/9/9/9/9/4A4/3K1C3 w - - 0 1',
        goal: 'win',
        lesson: 'Your own advisor is the screen the cannon needs; your general takes away the escape.',
    },
    {
        id: 'cannon-alone',
        chinese: '单炮和单将',
        name: 'A cannon on its own',
        fen: '4k4/9/9/9/9/9/9/9/9/3K1C3 w - - 0 1',
        goal: 'draw',
        lesson: 'With nothing to jump over, a cannon cannot give mate.',
    },
    {
        id: 'horse-vs-advisor',
        chinese: '马胜单士',
        name: 'Horse against one advisor',
        fen: '4k4/4a4/9/9/9/9/9/6N2/9/3K5 w - - 0 1',
        goal: 'win',
        lesson: 'Bring the horse close, take the centre file with your general, and win the advisor or mate.',
    },
    {
        id: 'horse-vs-two-advisors',
        chinese: '单马难胜双士',
        name: 'Horse against two advisors',
        fen: '3aka3/9/9/9/9/9/9/6N2/9/3K5 w - - 0 1',
        goal: 'draw',
        lesson: 'Two advisors kept together cover every square a lone horse checks from.',
    },
    {
        id: 'horse-pawn',
        chinese: '马兵胜单将',
        name: 'Horse and pawn against a lone general',
        fen: '4k4/9/9/9/4P4/9/9/9/6N2/3K5 w - - 0 1',
        goal: 'win',
        lesson: 'The pawn takes squares away and the horse checks from the ones left.',
    },
    {
        id: 'two-pawns-vs-advisors',
        chinese: '双兵胜双士',
        name: 'Two pawns against two advisors',
        fen: '3aka3/9/9/9/2P3P2/9/9/9/9/5K3 w - - 0 1',
        goal: 'win',
        lesson: 'Walk both pawns in together; one alone is traded for an advisor.',
    },
];
