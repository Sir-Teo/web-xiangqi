import { registerEnglish } from '../../englishRegistry';

/** App text only lazy action code shows: import, share-link and review-stop messages. */
export const appDeferred = {
    'app.review.stoppedBound': 'Review stopped: the engine returned only a score bound. Existing scores were kept. Try reviewing again.',
    'app.review.stoppedNoEval': 'Review stopped: the engine returned no evaluation. Existing scores were kept. Try reviewing again.',
    'app.line.kept': 'Engine line kept in the move tree.',
    'app.line.studyFull': 'Study limit reached ({count} moves). Remove a variation before keeping another line.',
    'app.line.lineFull': 'Line limit reached (1,024 moves). Step back before keeping another engine line.',
    'app.line.illegal': 'The complete engine line is not legal here. Nothing was added.',
    'app.drill.answerUnavailable': 'Answer unavailable',
    'app.drill.answerUnavailableDetail': 'The saved answer could not be played here. Try another move or skip this question.',
    'app.share.notCopied': 'Link not copied',
    'app.share.tooLarge': 'This study is too large for a share link. Export PGN to keep all of it.',
    'app.share.variationsOmitted': 'Variations omitted',
    'app.share.variationsOmittedDetail': 'The link was copied. This study is larger than a link can hold, so only the line on screen went with it -- its variations, move notes, and saved analysis stayed behind.',
    'app.import.xqfIncomplete': 'Incomplete XQF main line',
    'app.import.xqfIncompleteDetail': 'The original main line could not be recovered completely. Available legal moves were imported without the file\'s game result.',
    'app.import.skippedOne': 'Skipped {count} move',
    'app.import.skippedMany': 'Skipped {count} moves',
    'app.import.skippedDetailOne': 'The file holds {count} move the rules refuse; each branch stops at the first one.',
    'app.import.skippedDetailMany': 'The file holds {count} moves the rules refuse; each branch stops at the first one.',
    'app.import.xqfEmpty': 'This XQF file holds no moves and no position.',
    'app.import.fileEmpty': 'The file is empty. Choose a game record with moves or a position.',
    'app.import.fileTooLarge': 'File is too large for direct import. For an annotated PGN, use Library → Import PGN collection, then Open on board.',
    'app.import.couldNotReadFile': 'Could not read file',
    'app.import.couldNotReadGame': 'Could not read this game.',
    'app.import.stoppedAt': 'Stopped at {token}',
    'app.import.stoppedAtDetailOne': 'Imported {count} move. The record then reads {token}, which names no legal move in the position it had reached, so the rest was not imported.',
    'app.import.stoppedAtDetailMany': 'Imported {count} moves. The record then reads {token}, which names no legal move in the position it had reached, so the rest was not imported.',
    'app.import.firstGame': 'Imported first game',
    'app.import.firstGameDetail': 'Imported the first game only. To save several games, open Library → Import PGN collection.',
    'app.budget.untilStopped': 'Until stopped',
} as const;

registerEnglish(appDeferred);
