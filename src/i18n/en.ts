/**
 * English source strings. Keys are what the code asks for; `{name}` is filled at the call.
 * Other catalogues are typed against this one; `i18n.test.ts` checks the `{names}`.
 * The core messages below always load; each area in `messages/en` loads with the code
 * that imports it (see `englishRegistry.ts`).
 */
import type { library } from './messages/en/library';
import type { panels } from './messages/en/panels';
import type { study } from './messages/en/study';
import type { dialogs } from './messages/en/dialogs';
import type { utilsText } from './messages/en/utilsText';
import type { review } from './messages/en/review';
import type { train } from './messages/en/train';
import type { shell } from './messages/en/shell';
import type { palette } from './messages/en/palette';
import type { controlsStartup } from './messages/en/controlsStartup';
import type { notices } from './messages/en/notices';
import type { book } from './messages/en/book';
import type { appStartup } from './messages/en/appStartup';
import type { reviewStartup } from './messages/en/reviewStartup';
import type { fileProblems } from './messages/en/fileProblems';
import type { ruling } from './messages/en/ruling';
import type { dialogsStartup } from './messages/en/dialogsStartup';
import type { libraryStartup } from './messages/en/libraryStartup';
import type { reviewSummary } from './messages/en/reviewSummary';
import type { panelsStartup } from './messages/en/panelsStartup';
import type { utilsTextStartup } from './messages/en/utilsTextStartup';
import type { studyStartup } from './messages/en/studyStartup';
import type { appDeferred } from './messages/en/appDeferred';
import type { shellDeferred } from './messages/en/shellDeferred';
import { englishMessages, registerEnglish } from './englishRegistry';

const core = {
    'side.red': 'Red',
    'side.black': 'Black',
    'sideShort.red': 'Red',
    'sideShort.black': 'Black',
    'app.skipToBoard': 'Skip to board',
    'play.you': 'You',
    'settings.title': 'Settings',
    'board.square.separator': ', ',
    'board.square.empty': 'empty',
    'board.square.selected': 'selected',
    'board.square.highlighted': 'highlighted',
    'board.square.legalCapture': 'legal capture',
    'board.square.legalMove': 'legal move',

    'mode.label': 'Workspace mode',
    'mode.play': 'Play',
    'mode.analysis': 'Analysis',
    'engine.start': 'Start engine analysis',
    'engine.startTitle': 'Downloads about 51 MB on first use. Board editing and the library work without the engine.',
    'top.flip': 'Flip',
    'top.flipTitle': 'Flip board (F)',
    'top.flipLabel': 'Flip board orientation',
    'top.arrows': 'Arrows',
    'top.arrowsHide': 'Hide arrows and markers',
    'top.arrowsShow': 'Show arrows and markers',
    'top.arrowsLabel': 'Toggle board arrows and markers',
    'top.new': 'New',
    'top.newTitle': 'New game',
    'top.newLabel': 'Start new game',
    'top.library': 'Library',
    'top.libraryTitle': 'Game library',
    'top.libraryLabel': 'Open game library',
    'top.commands': 'Commands',
    'top.commandsTitle': 'Commands ({shortcut})',
    'top.commandsLabel': 'Open commands',
    'top.settings': 'Settings',
    'top.settingsLabel': 'Open settings',
    'study.saving': 'Saving…',
    'study.unsaved': 'Unsaved study',
    'study.modified': 'Modified study',
    'study.saved': 'Saved study',

    'tabs.left': 'Graph and library panels',
    'tabs.mobile': 'Mobile analysis panels',
    'tab.graph': 'Graph',
    'tab.game': 'Game',
    'tab.library': 'Library',
    'tab.train': 'Train',
    'tab.trainDue': ', {count} due',
    'tab.tree': 'Tree',
    'tab.treeTitle': 'Game tree (T)',
    'tab.treeLabel': 'Open game tree',
    'tab.review': 'Review',
    'tab.reviewTitle': 'Game review (R)',
    'tab.reviewLabel': 'Open game review',
    'tab.engine': 'Engine',
    'tab.engineTitle': 'Engine panel (E)',
    'tab.engineLabel': 'Open engine panel',
    'tab.moves': 'Moves',
    'nav.board': 'Board',
    'nav.analysis': 'Analysis',

    'dock.label': 'Position status',
    'dock.turn': 'Turn',
    'dock.selection': 'Selection',
    'dock.noPiece': 'No piece selected',
    'dock.check': 'Check',
    'dock.opening': 'Opening',
    'dock.material': 'Material',
    'dock.materialEven': 'Even',
    'dock.materialAhead': '{side} +{amount}',
    'dock.materialDetail': 'Red {red} · Black {black}',
    'dock.toMove': '{side} to move',

    'gameMode.PvP': 'Local',
    'gameMode.PvAI-Black': 'Red vs AI',
    'gameMode.PvAI-Red': 'Black vs AI',
    'gameMode.AIvAI': 'AI vs AI',
    'gameModeLong.PvP': 'Local board',
    'gameModeLong.PvAI-Black': 'You play Red',
    'gameModeLong.PvAI-Red': 'You play Black',
    'gameModeLong.AIvAI': 'AI exhibition',

    'game.newGame': 'New Game',
    'game.save': 'Save',
    'game.saved': 'Saved',
    'game.saveFailed': 'Save Failed',
    'game.copyPgn': 'Copy PGN',
    'game.copyPgnLabel': 'Copy PGN to clipboard',
    'game.copied': 'Copied',
    'game.copyFailed': 'Copy Failed',
    'game.pgnCopied': 'PGN copied',
    'game.pgnCopyFailed': 'PGN copy failed',
    'game.exportPgn': 'Export PGN',
    'game.exported': 'Exported',
    'game.exportFailed': 'Export Failed',
    'game.pgnExported': 'PGN exported',
    'game.pgnExportFailed': 'PGN export failed',
    'game.copyLink': 'Copy Link',
    'game.copyLinkLabel': 'Copy link to this position',
    'game.linkCopied': 'Share link copied',
    'game.linkCopyFailed': 'Share link copy failed',
    'game.playFromHere': 'Play From Here',
    'game.hint': 'Hint',
    'game.takeBack': 'Take back',
    'game.reviewGame': 'Review Game',

    'ai.level.1': 'Beginner',
    'ai.level.2': 'Easy',
    'ai.level.3': 'Medium',
    'ai.level.4': 'Hard',
    'ai.level.5': 'Master',
    'ai.level.6': 'Full strength',


    'train.source': 'Game reviewed {date}, move {move}',

    'drill.kickerReview': 'Learn from mistakes · {index} / {total}',
    'drill.kickerQueue': 'Your mistakes · {index} / {total}',
    'drill.retryAnalysis': 'Retry analysis',
    'drill.tryAgain': 'Try again',
    'drill.showAnswer': 'Show answer',
    'drill.continue': 'Continue',
    'drill.close': 'Close',
    'drill.skip': 'Skip',
    'drill.finish': 'Finish',
    'drill.next': 'Next',
    'drill.remove': 'Remove',
    'drill.removeTitle': 'Take this card out of your saved mistakes, for example because the move was not yours',
    'drill.stop': 'Stop',
    'drill.stopLabel': 'Stop learning from mistakes',
    'drill.askQueue': '{side} to move. Find a better move than the one you played.',
    'drill.askGame': "{side} to move. Find a better move than the game's.",
    'drill.askQueueDetail': '{source}: you played {move}, {quality}.',
    'drill.askGameDetail': 'Ply {ply}, where the review found {quality}.',
    'drill.checking': 'Checking with the engine…',
    'drill.played': '{side} played {move}.',
    'drill.notGraded': 'This move has not been graded.',
    'drill.notGradedBound': 'The engine returned only a score bound. Retry analysis, try another move, or see the answer.',
    'drill.notGradedMissing': 'The engine returned no evaluation. Retry analysis, try another move, or see the answer.',
    'drill.best': "{move} is the engine's move.",
    'drill.good': '{move} is good enough.',
    'drill.goodDetail': 'Advantage change {loss}; the engine preferred {move}.',
    'drill.wrong': 'Not {move}.',
    'drill.wrongDetail': "{quality} on the review's scale, advantage change {loss}. Try again, or see the answer.",
    'drill.repeatQueue': '{move} is the move you played before.',
    'drill.repeatGame': '{move} is the move from the game.',
    'drill.repeatDetail': 'Look for something better.',
    'drill.shown': "The engine's move was {move}.",
    'drill.done': 'Done: {found} of {total} found.',
    'drill.doneQueue': 'Missed ones come back in ten minutes; found ones wait longer each time.',
    'drill.doneReview': 'Run it again from the review panel whenever you like.',
    'quality.best': 'Best',
    'quality.good': 'Good',
    'quality.inaccuracy': 'Inaccuracy',
    'quality.mistake': 'Mistake',
    'quality.blunder': 'Blunder',
    'qualityArticle.best': 'the best move',
    'qualityArticle.good': 'a good move',
    'qualityArticle.inaccuracy': 'an inaccuracy',
    'qualityArticle.mistake': 'a mistake',
    'qualityArticle.blunder': 'a blunder',

    'strip.best': 'Best',
    'strip.cloud': 'Cloud',


    'watch.speed': 'Speed',
    'watch.slow': 'Slow',
    'watch.normal': 'Normal',
    'watch.fast': 'Fast',
    'watch.step': 'Step',
    'watch.move': 'Move',
    'watch.noMoves': 'No moves',
    'watch.pause': 'Pause',
    'watch.pauseLabel': 'Pause AI game',
    'watch.resume': 'Resume',
    'watch.resumeLabel': 'Resume AI game',
    'watch.stepLabel': 'Advance one AI move',
    'watch.paused': 'Paused',
    'watch.speedLabel': 'Set speed to {speed}',

    'mobile.analyze': 'Analyze',
    'mobile.analyzeLabel': 'Analyze this position',
    'mobile.saveStudy': 'Save study',
    'mobile.saveChanges': 'Save changes',
    'arrows.hint': 'Blue arrow: hint',
    'arrows.focus': 'Blue arrow: focused engine line',
    'arrows.engine': 'Green arrows: engine lines',
    'arrows.book': 'Amber arrows: opening book',
    'arrows.last': 'Arrow: last move',
    'timeline.start': 'Start / {total}',

} as const;

registerEnglish(core);

type English = typeof core & typeof library & typeof panels & typeof study & typeof dialogs
    & typeof utilsText & typeof review & typeof train & typeof shell & typeof palette & typeof controlsStartup
    & typeof dialogsStartup & typeof libraryStartup & typeof panelsStartup & typeof reviewSummary & typeof utilsTextStartup & typeof studyStartup & typeof appDeferred & typeof shellDeferred
    & typeof notices & typeof book & typeof appStartup & typeof reviewStartup & typeof fileProblems & typeof ruling;
export type MessageKey = keyof English;
export type Messages = Record<MessageKey, string>;

/** The core messages, which every page has. */
export const coreMessages: Readonly<Record<string, string>> = core;

/** English for every key whose module has loaded: the core always, each area once imported. */
export const en = englishMessages as Readonly<Partial<Messages>>;
