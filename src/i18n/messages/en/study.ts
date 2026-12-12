import { registerEnglish } from '../../englishRegistry';

/** Move tree, notes, study and practice tools. */
export const study = {







    'studyUi.practice.selectRed': 'Select a red piece first.',
    'studyUi.practice.selectBlack': 'Select a black piece first.',
    'studyUi.practice.lineComplete': 'Line complete.',
    'studyUi.practice.toMove': '{side} to move.',
    'studyUi.practice.playReplyToContinue': 'Play the saved reply to continue.',
    'studyUi.practice.practiceAs': 'Practice as',
    'studyUi.practice.sideNoMoves': '{side} (no saved moves)',
    'studyUi.practice.reset': 'Reset progress for this side',
    'studyUi.practice.resetDone': 'Progress reset for {side}.',
    'studyUi.practice.undoReset': 'Undo reset',
    'studyUi.practice.resetUndone': 'Reset undone.',
    'studyUi.practice.noMovesForSide': 'This study has no moves for {side}. Choose the other side.',
    'studyUi.practice.feedbackLabel': 'Practice feedback',
    'studyUi.practice.positionOne': 'Line {line} of {lines} · {played} of {length} move played',
    'studyUi.practice.positionMany': 'Line {line} of {lines} · {played} of {length} moves played',
    'studyUi.practice.messageAndTurn': '{message} {turn}',
    'studyUi.practice.askHelp': '{turn} Choose a piece, then its destination. You can also use the board’s arrow keys and Enter.',
    'studyUi.practice.oneSavedMove': 'One saved move: {move}',
    'studyUi.practice.hideSavedMove': 'Hide saved move',
    'studyUi.practice.showSavedMove': 'Show a saved move',
    'studyUi.practice.playReply': 'Play saved reply',
    'studyUi.practice.again': 'Practice again',
    'studyUi.practice.nextLine': 'Next line',
    'studyUi.practice.restartLine': 'Restart line',
    'studyUi.practice.linesOne': '{done} of {total} line practiced',
    'studyUi.practice.linesMany': '{done} of {total} lines practiced',
    'studyUi.practice.recallOne': '{recalled} of {answered} move recalled without help',
    'studyUi.practice.recallMany': '{recalled} of {answered} moves recalled without help',
    'studyUi.practice.progressSaved': 'Practice progress saved in this browser.',
    'studyUi.practice.saveStillFailed': 'Practice continues, but browser storage still could not save your progress.',
    'studyUi.practice.saveFailed': 'Practice continues, but browser storage could not save your progress.',
    'studyUi.practice.retrySave': 'Retry saving progress',
    'studyUi.practice.lineNotes': 'Study notes for this line ({count})',
    'studyUi.practice.notePly': 'Ply {ply} · {move}',
    'studyUi.practice.howTitle': 'How practice works',
    'studyUi.practice.howRecall': 'Recall moves from your saved study. Any stored continuation is accepted; other legal moves may also be good.',
    'studyUi.practice.howNotes': 'Complete a line to read any notes saved with it.',
    'studyUi.practice.howChoose': 'Use Choose a line to start any line for this side while keeping your scores and completed lines.',
    'studyUi.practice.howProgress': 'Progress is saved in this browser for your 50 most recent studies, separately for each side. Changing the saved moves, study notes or the starting position starts fresh practice.',
    'studyUi.practice.howUndo': 'Use Undo reset to recover the position and scores from before a progress reset.',
    'studyUi.practice.chooseLine': 'Choose a line',
    'studyUi.practice.lineNumber': 'Line number',
    'studyUi.practice.startLine': 'Start line',
    'studyUi.practice.chooseRange': 'Choose 1 to {total}. Scores and completed lines are kept.',



    'studyUi.glyphs.summary': 'Move annotations',
    'studyUi.glyphs.intro': 'Import or add study symbols here. Engine review keeps them. Without a study move judgement, PGN export can use the review’s grade.',
    'studyUi.glyphs.paused': 'Pause play to edit study annotations.',
    'studyUi.glyphs.addLabel': 'Add or replace a judgement',
    'studyUi.glyphs.addAria': 'Add study annotation',
    'studyUi.glyphs.choose': 'Choose a symbol…',
    'studyUi.glyphs.groupMove': 'Move judgement',
    'studyUi.glyphs.groupPosition': 'Position',
    'studyUi.glyphs.apply': 'Apply symbol',
    'studyUi.glyphs.applied': 'Study annotation applied: {glyph}.',
    'studyUi.glyphs.removed': 'Study annotation removed: {glyph}.',
    'studyUi.glyphs.removeLabel': 'Remove {glyph} (${code})',
    'studyUi.glyphs.remove': 'Remove',
    'studyUi.glyphs.numeric': 'Numeric PGN code',
    'studyUi.glyphs.codeLabel': 'Code (0–255)',
    'studyUi.glyphs.codeAria': 'Numeric PGN annotation',
    'studyUi.glyphs.addCode': 'Add code',
    'studyUi.glyphs.codeError': 'Enter a whole number from 0 to 255.',
} as const;

registerEnglish(study);
