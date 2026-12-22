import { registerEnglish } from '../../englishRegistry';

/**
 * Text built by src/utils (verdicts, hints, notices). Each helper takes an optional
 * `t` and falls back to this English, so callers that pass none read as before.
 */
export const utilsText = {
    // utils/repetition

    // utils/captureFreeRule

    // utils/narrativeTags; {side} is `side.red` or `side.black`

    // utils/material and utils/moveNotation: pieces by FEN letter

    // utils/moveRuleHints

    // utils/shareLinkNotice

    // utils/analysisActivity and utils/engineTelemetry
    'ut.telemetry.pending': 'Pending',
    'ut.telemetry.noDepth': 'No depth',
    'ut.telemetry.booting': 'Booting',
    'ut.telemetry.queued': 'queued',
    'ut.telemetry.waiting': 'waiting for data',
    'ut.telemetry.noData': 'no search data',
    'ut.telemetry.noTiming': 'no timing data',
    'ut.telemetry.nps': '{count} nps',
    'ut.telemetry.npsShort': '{count} nps',
    'ut.telemetry.nodes': '{count} nodes',
    'ut.telemetry.hash': 'hash {percent}%',
    'ut.telemetry.ms': '{ms}ms',
    'ut.telemetry.search': 'Search {detail}',
    'ut.telemetry.searchSummary': 'Search {state}; {summary}',

    // utils/plainEval and utils/pvStanding; {side} is `side.red` or `side.black`
    'ut.advantage.mated': '{side} is mated',
    'ut.advantage.mates': '{side} mates in {moves}',
    'ut.advantage.level': 'Level',
    'ut.advantage.slight': '{side} is slightly better',
    'ut.advantage.better': '{side} is better',
    'ut.advantage.clear': '{side} is clearly better',
    'ut.advantage.winning': '{side} is winning',
    'ut.standing.best': 'Best',
    'ut.standing.notExact': 'Not exact',
    'ut.standing.getsMated': 'Gets mated',
    'ut.standing.equal': 'Equal',
    'ut.standing.mateIn': 'Mate in {moves}',
    'ut.standing.noMate': 'No mate shown',
    'ut.standing.ahead': '{pawns} ahead',
    'ut.standing.behind': '{pawns} behind',
    'ut.standingPlain.approximate': 'Approximate',
    'ut.standingPlain.asGood': 'As good',
    'ut.standingPlain.loses': 'Loses',
    'ut.standingPlain.weaker': 'Weaker',
    'ut.standingPlain.nearlyAsGood': 'Nearly as good',
    'ut.standingPlain.muchWeaker': 'Much weaker',
    'ut.standingPlain.better': 'Better',

    // utils/evalBar (screen-reader text)

    // utils/cloudBook: chessdb's proved results

    // utils/savedGameLabels
    'ut.result.red': 'Red wins',
    'ut.result.black': 'Black wins',
    'ut.result.draw': 'Draw',
    'ut.result.ongoing': 'Ongoing',
    'ut.result.none': 'No result',

    // utils/gameModes (labels are `gameModeLong.*` and `gameMode.*`)
    'ut.gameMode.PvP': 'Two players, one board, no engine moves.',
    'ut.gameMode.PvAI-Black': 'Red moves first while the engine replies as Black.',
    'ut.gameMode.PvAI-Red': 'The engine starts as Red, then you defend as Black.',
    'ut.gameMode.AIvAI': 'Both sides are engine-driven for watching and review.',

    // utils/aiOpponent (levels are `ai.level.*`)

    // utils/pieceStyle

    // utils/moveGlyphs: PGN annotation glyphs by NAG number

    // utils/studyLimits

    // utils/studyPractice
    'ut.practice.badSide': 'The saved starting side is invalid.',
    'ut.practice.lineTooLong': 'This line has too many moves to practice.',
    'ut.practice.noMoves': 'Save a game or variation with moves to practice it.',
    'ut.practice.tooLarge': 'This study has too many moves or a circular variation.',
    'ut.practice.illegalMove': 'Saved move {move} at ply {ply} is illegal. Correct the study before practicing.',
    'ut.practice.unreadable': 'This saved study could not be read. Load and correct it before practicing.',
    'ut.practice.notYourTurn': 'Play the saved reply or start another line.',
    'ut.practice.outside': 'That move is legal, but outside this study. Try a saved continuation or ask for a hint.',
    'ut.practice.matched': 'That move is in your study.',

    // utils/ruleLessons
    'ut.lesson.wrongMove': 'That move is legal. For this exercise: {task}',
    'ut.lesson.chariot.title': 'Chariot: clear lines',
    'ut.lesson.chariot.rule': 'A chariot travels along a rank or file. Pieces block its path.',
    'ut.lesson.chariot.task': 'Capture the black horse on a7 with the chariot on a4.',
    'ut.lesson.chariot.hint': 'The a-file is clear between the chariot and the horse.',
    'ut.lesson.chariot.success': 'The chariot captures by landing on the horse’s point.',
    'ut.lesson.horse.title': 'Horse: a blocked leg',
    'ut.lesson.horse.rule': 'A horse moves in an L shape. A piece beside it can block the first step.',
    'ut.lesson.horse.task': 'Move the horse from e4 to g5, using its clear right-hand path.',
    'ut.lesson.horse.hint': 'The soldier on e5 blocks the upward path to f6. The first step toward g5 is f4.',
    'ut.lesson.horse.success': 'The clear leg on f4 allows this horse move. Horses cannot jump over a blocked leg.',
    'ut.lesson.cannon.title': 'Cannon: one screen',
    'ut.lesson.cannon.rule': 'A cannon captures across exactly one intervening piece, called a screen. Ordinary moves need a clear path.',
    'ut.lesson.cannon.task': 'Capture the black chariot on e8 with the cannon on e4.',
    'ut.lesson.cannon.hint': 'Use the soldier on e6 as the single screen.',
    'ut.lesson.cannon.success': 'One screen makes the capture possible. Its color does not matter.',
    'ut.lesson.elephant.title': 'Elephant: stay home',
    'ut.lesson.elephant.rule': 'An elephant moves two points diagonally, with an empty midpoint. It stays on its own side of the river.',
    'ut.lesson.elephant.task': 'Move the elephant from c4 back to a2.',
    'ut.lesson.elephant.hint': 'b3 is clear. Moving toward e6 would cross the river.',
    'ut.lesson.elephant.success': 'The elephant stays on Red’s side, using the clear midpoint b3.',
    'ut.lesson.advisor.title': 'Advisor: palace diagonals',
    'ut.lesson.advisor.rule': 'An advisor takes one diagonal step and remains inside the palace.',
    'ut.lesson.advisor.task': 'Move the advisor from d0 to the palace center, e1.',
    'ut.lesson.advisor.hint': 'Follow the diagonal line drawn inside the palace.',
    'ut.lesson.advisor.success': 'The advisor reaches e1 with one diagonal step.',
    'ut.lesson.general.title': 'General: one step',
    'ut.lesson.general.rule': 'A general takes one horizontal or vertical step inside its palace.',
    'ut.lesson.general.task': 'Move Red’s general from e0 to f0.',
    'ut.lesson.general.hint': 'Stay on the back rank and move one point right.',
    'ut.lesson.general.success': 'The general stays in the palace. It cannot move diagonally.',
    'ut.lesson.soldier.title': 'Soldier: across the river',
    'ut.lesson.soldier.rule': 'Soldiers advance one point. Across the river they can also step sideways, but never backward.',
    'ut.lesson.soldier.task': 'Move the soldier from e5 sideways to d5.',
    'ut.lesson.soldier.hint': 'This soldier has already crossed the river, so a sideways step is available.',
    'ut.lesson.soldier.success': 'Crossing the river adds sideways movement. Soldiers do not promote at the far edge.',
    'ut.lesson.generals.title': 'Keep the generals apart',
    'ut.lesson.generals.rule': 'The generals cannot face each other along an empty file.',
    'ut.lesson.generals.task': 'Advance the soldier from e5 to e6 while keeping the e-file blocked.',
    'ut.lesson.generals.hint': 'Moving this soldier sideways would expose your general.',
    'ut.lesson.generals.success': 'The soldier still separates the generals. A sideways move here would be illegal.',
    'ut.lesson.check.title': 'Check: three ways out',
    'ut.lesson.check.rule': 'A move that attacks the general is check, and it must be answered at once: capture the attacker, block its line, or move the general to safety.',
    'ut.lesson.check.task': 'The black chariot on e6 checks your general. Get out of check in any way.',
    'ut.lesson.check.hint': 'The chariot on a6 can capture the attacker. The advisor can also block on e1, or the general step to f0.',
    'ut.lesson.check.success': 'Your general is safe. A move that leaves it in check is illegal, even if the piece could otherwise make it.',
    'ut.lesson.stalemate.title': 'Stalemate wins',
    'ut.lesson.stalemate.rule': 'A player with no legal move loses, even when their general is not in check.',
    'ut.lesson.stalemate.task': 'Move the chariot from e7 to e8 to leave Black without a legal move.',
    'ut.lesson.stalemate.hint': 'From e8, the chariot covers both d8 and e9, the black general’s exits.',
    'ut.lesson.stalemate.success': 'Black is not in check, but has no legal move. This is a win for Red in Xiangqi.',
    'ut.lesson.doubleChariots.title': 'Checkmate: two chariots',
    'ut.lesson.doubleChariots.rule': 'Check with no legal answer is checkmate, and wins the game. Two chariots mate alone: one holds the rank next to the general, the other gives check.',
    'ut.lesson.doubleChariots.task': 'Give checkmate. The chariot on a8 already covers the rank below the black general.',
    'ut.lesson.doubleChariots.hint': 'Bring the chariot on b1 up to the back rank, b9.',
    'ut.lesson.doubleChariots.success': 'Checkmate. One chariot attacks the back rank and the other covers rank 8, so the general has nowhere to go.',
    'ut.lesson.horseCannon.title': 'Checkmate: cannon behind horse',
    'ut.lesson.horseCannon.rule': 'A cannon needs a screen to give check, and its own horse can be that screen. From two points in front of the general, the horse also covers the point on each side of it.',
    'ut.lesson.horseCannon.task': 'Give checkmate with the cannon, using the horse on e7 as its screen.',
    'ut.lesson.horseCannon.hint': 'Put the cannon on the e-file, behind the horse.',
    'ut.lesson.horseCannon.success': 'Checkmate. The cannon attacks along the e-file over the horse, and the horse covers d9 and f9.',

    // utils/openings: names by the line's moves
    // A shared link that did not open (`utils/shareLinkNotice.ts`).
    'ut.share.variationsHeadline': 'Shared variations not loaded',
    'ut.share.tooLong': 'The link carries more moves than this app will read. Nothing was loaded.',
    'ut.share.tooManyMoves': 'The link carries more moves than one game can hold. Nothing was loaded.',
    'ut.share.unreadableToken': 'The move list reads "{token}", which is not a move. A link cut short in transit looks like this — ask for it again.',
    'ut.share.unreadable': 'The move list contains something that is not a move. A link cut short in transit looks like this — ask for it again.',
    'ut.share.badStartReason': 'The starting position in the link is not one a game could reach. {reason}',
    'ut.share.badStart': 'The starting position in the link is not one a game could reach.',
    'ut.share.illegalRed': 'The moves stop being playable at move {move} for Red. {hint}',
    'ut.share.illegalBlack': 'The moves stop being playable at move {move} for Black. {hint}',
    'ut.share.variations': 'The main line loaded. The variations in the link did not match it, so they were left out.',
    'ut.share.variationsOnly': 'The link carried variations and no main line, and they could not be read. A link cut short in transit looks like this — ask for it again.',
    'ut.share.studyLocation': 'The selected variation could not be identified. Nothing was loaded. Ask the sender to copy the link again.',
    'ut.narrative.draw': 'Draw',
    'ut.narrative.drawTitle': 'The game was drawn.',
    'ut.narrative.missedWin': 'Missed win',
    'ut.narrative.missedWinDrewTitle': '{side} reached a winning position and drew.',
    'ut.narrative.missedWinLostTitle': '{side} reached a winning position and lost.',
    'ut.narrative.comeback': 'Comeback',
    'ut.narrative.comebackTitle': '{side} recovered from a losing position to win.',
    'ut.narrative.wire': 'Wire-to-wire',
    'ut.narrative.wireTitle': '{side} led from the opening on.',
    'ut.narrative.tight': 'Nail-biter',
    'ut.narrative.tightTitle': 'The game stayed close throughout before {side} won.',
    'ut.cloud.draw': 'draw',
    'ut.cloud.wins': '{side} wins',
    'ut.cloud.matesIn': '{side} mates in {moves}',
    'ut.cloud.tablebase': 'Tablebase: {result}',
    'ut.ai.describe': '{level}: {budget}, {candidates}',
    'ut.ai.budget': 'up to {time} a move, depth {depth} at most',
    'ut.ai.depth': 'depth {depth}',
    'ut.ai.ms': '{ms}ms',
    'ut.ai.seconds': '{seconds}s',
    'ut.ai.bestOnly': 'best move only',
    'ut.ai.candidates': 'up to {count} candidate moves',
    'ut.import.lineTooLarge': 'Move line is too large. Import {max} moves or fewer.',
    'ut.import.resultInvalid': 'Invalid Result header.',
    'ut.import.resultDisagrees': 'The Result header disagrees with the final result marker.',
    'ut.import.fenField': 'The FEN above cannot start a game. {problem}',
    'ut.import.fenRecord': 'This record\'s FEN cannot start a game. {problem}',
    'ut.import.studyTooLarge': 'Study is too large. Import up to {maxLine} moves per line and {maxNodes} across all variations.',
    'ut.import.notationRejected': 'Read {token} as a move, but it names no legal move in the starting position. If this record does not start from the opening, paste its FEN first.',
    'ut.import.noMoves': 'No moves found. Paste coordinates (b2e2 h9g7), WXF (C2=5 H8+7) or Chinese (炮二平五 马8进7).',
    'ut.import.illegalMove': 'Move {number} {move}: {reason}',
    'ut.import.illegalVariation': 'Variation {move}: {reason}',
    'ut.import.fileMove': 'Move {move}: {reason}',
    'ut.import.xqfUnreadable': 'Could not read this XQF file: it is not one, or its position cannot be placed.',
    'ut.import.timeout': 'Reading this game took too long. Try a smaller file or import it through the library.',
    'ut.import.readerFailed': 'The game reader could not start. Please try again.',
    'ut.import.unreadable': 'The game reader returned an unreadable response. Please try again.',
    'ut.import.sendFailed': 'The game could not be sent to the reader. Please try again.',
    'ut.import.cancelled': 'Import cancelled',
} as const;

registerEnglish(utilsText);
