import type React from 'react';
import { IconX } from './icons';
import { IconUpload } from './lazyIcons';
import { GAME_MODES, type GameMode } from '../utils/gameModes';
import { type AiStrength } from '../utils/aiOpponent';
import { describeAiStrength } from '../utils/aiMoveChoice';
import { rovingIndexForKey } from '../utils/rovingFocus';
import { readStorage, writeStorage } from '../utils/storage';
import { LAST_OPPONENT_STORAGE_KEY } from '../utils/storageKeys';
import { isComposingKey } from '../utils/keyboard';
import { isMoveImportTextTooLarge, MAX_MOVE_IMPORT_UCI_MOVES } from '../utils/moveImport';
import { type BoardState, type Side } from '../utils/xiangqi';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { TimeControlPicker } from './TimeControlPicker';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useStoreSelector } from '../hooks/useStoreSelector';
import type { NewGameFormStore } from '../utils/newGameForm';
import { readFenBoard } from '../utils/positionSetup';
import { useI18n } from '../i18n/react';
import '../i18n/messages/en/dialogs';
import '../i18n/messages/en/dialogsStartup';
import '../i18n/messages/en/utilsText';

const TABS = ['play', 'import', 'setup'] as const;
type NewGameTab = typeof TABS[number];

function readLastOpponent(): GameMode | null {
  const saved = readStorage(LAST_OPPONENT_STORAGE_KEY);
  return GAME_MODES.find(({ mode }) => mode === saved)?.mode ?? null;
}

const rememberOpponent = (mode: GameMode) => writeStorage(LAST_OPPONENT_STORAGE_KEY, mode);

export interface NewGameDialogProps {
  closeNewGameMenu: () => void;
  newGameDialogRef: React.MutableRefObject<HTMLDivElement | null>;
  aiStrength: AiStrength;
  setAiStrength: React.Dispatch<React.SetStateAction<AiStrength>>;
  aiPlaysHuman: boolean;
  setAiPlaysHuman: (next: boolean) => void;
  handleLoadFen: (fen: string, nextGameMode?: GameMode, note?: string) => boolean;
  clearFenError: () => void;
  setEditorGameMode: React.Dispatch<React.SetStateAction<GameMode | null>>;
  setEditorSeed: React.Dispatch<React.SetStateAction<{ board: BoardState; sideToMove: Side; } | null>>;
  setShowBoardEditor: React.Dispatch<React.SetStateAction<boolean>>;
  handleUndoMoveLineFile: () => void;
  directImportCancelRef: React.MutableRefObject<HTMLButtonElement | null>;
  directImportFocusRef: React.MutableRefObject<HTMLElement | null>;
  handleImportMoveLine: (text: string, nextGameMode?: GameMode) => Promise<void>;
  handleMoveLineFileDrop: (event: React.DragEvent<HTMLTextAreaElement>) => void;
  cancelDirectImport: () => void;
  viewportSize: { width: number; height: number; };
  handlePickMoveLineFile: () => void;
  moveLineFileInputRef: React.MutableRefObject<HTMLInputElement | null>;
  handleMoveLineFileChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  startNewGameFromMenu: (mode: GameMode) => void;
  form: NewGameFormStore;
  initialFocus: 'default' | 'import';
  /** The clock for a game started here: 'none' or PGN form ("600+5"). */
  timeControlChoice: string;
  setTimeControlChoice: (choice: string) => void;
}

export function NewGameDialog({
  closeNewGameMenu,
  newGameDialogRef,
  aiStrength,
  setAiStrength,
  aiPlaysHuman,
  setAiPlaysHuman,
  handleLoadFen,
  clearFenError,
  setEditorGameMode,
  setEditorSeed,
  setShowBoardEditor,
  handleUndoMoveLineFile,
  directImportCancelRef,
  directImportFocusRef,
  handleImportMoveLine,
  handleMoveLineFileDrop,
  cancelDirectImport,
  viewportSize,
  handlePickMoveLineFile,
  moveLineFileInputRef,
  handleMoveLineFileChange,
  startNewGameFromMenu,
  form,
  initialFocus,
  timeControlChoice,
  setTimeControlChoice
}: NewGameDialogProps) {
  const { pendingGameMode, fenInput, fenError, directImportBusy, moveLineFileDragActive, moveLineInput, moveLineFileName, moveLineFileUndo, moveLineError } = useStoreSelector(form, value => value);
  const { pendingGameMode: setPendingGameMode, fenInput: setFenInput, moveLineFileDragActive: setMoveLineFileDragActive, moveLineInput: setMoveLineInput, moveLineFileName: setMoveLineFileName, moveLineFileUndo: setMoveLineFileUndo, moveLineError: setMoveLineError } = form.setters;
  const { t } = useI18n();
  const [tab, setTab] = useState<NewGameTab>(initialFocus === 'import' ? 'import' : 'play');
  // Play opens on the opponent of the last game started here; a loaded record or position keeps
  // the current kind of game unless the reader picks another.
  const [playMode, setPlayMode] = useState(() => readLastOpponent() ?? pendingGameMode);
  const chooseMode = (mode: GameMode) => { setPlayMode(mode); setPendingGameMode(mode); };
  const pendingModeMeta = GAME_MODES.find(candidate => candidate.mode === playMode) ?? GAME_MODES[0];
  const pendingModeLabel = t(`gameModeLong.${pendingModeMeta.mode}`);
  // Nobody plays like the full-strength engine.
  const playsHuman = aiPlaysHuman && aiStrength !== 6;
  const pendingModeIsAi = playMode !== 'PvP';
  // Watching two engines has no one to time.
  const pendingModeTimed = playMode !== 'AIvAI';
  const [clockValid, setClockValid] = useState(true);
  const refusedPosition = useMemo(() => fenError ? readFenBoard(fenInput) : null, [fenError, fenInput]);
  useDialogFocus(newGameDialogRef);
  useEffect(() => { if (initialFocus === 'import') { const input = document.getElementById('new-game-line-input'); input?.focus(); input?.scrollIntoView({ block: 'nearest' }); } }, [initialFocus]);
  useLayoutEffect(() => { cancelDirectImport(); setMoveLineFileDragActive(false); }, [cancelDirectImport, setMoveLineFileDragActive, pendingGameMode, fenInput]);
  useLayoutEffect(() => { const target = directImportFocusRef.current; if (!directImportBusy && target?.isConnected && document.activeElement === document.body) target.focus(); }, [directImportBusy, directImportFocusRef]);
  const opponentAfterLoading = (
    <label className="new-game-after">
      <span>{t('dlg.newGame.afterLoading')}</span>
      <select className="premium-select app-select" value={pendingGameMode} onChange={event => setPendingGameMode(event.target.value as GameMode)}>
        {GAME_MODES.map(({ mode }) => <option key={mode} value={mode}>{t(`gameModeLong.${mode}`)}</option>)}
      </select>
    </label>
  );
  return (
        <>
          <div
            className="settings-backdrop"
            onClick={closeNewGameMenu}
            aria-hidden="true"
          />
          <div
            className="new-game-menu"
            role="dialog"
            aria-modal="true"
            aria-label={t('dlg.newGame.label')}
            id="new-game-menu-dialog"
            data-testid="new-game-dialog"
            ref={newGameDialogRef}
            tabIndex={-1}
          >
            <div className="new-game-menu-header">
              <div className="new-game-menu-copy">
                <h2>{t('game.newGame')}</h2>
              </div>
              <button
                className="settings-close-btn"
                type="button"
                onClick={closeNewGameMenu}
                aria-label={t('dlg.close')}
              >
                <IconX />
              </button>
            </div>
            <div className="new-game-menu-content" tabIndex={-1} onFocusCapture={event => {
              if (event.target instanceof HTMLElement) event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            }}>
            <div className="analysis-tabs new-game-tabs" role="tablist" aria-label={t('dlg.newGame.tabs')} onKeyDown={event => {
              const next = rovingIndexForKey(event.key, TABS.length, TABS.indexOf(tab));
              if (next === null) return;
              event.preventDefault();
              setTab(TABS[next]);
              event.currentTarget.querySelectorAll('button')[next]?.focus();
            }}>
              {TABS.map(id => (
                <button key={id} type="button" role="tab" id={`new-game-tab-${id}`} data-testid={`new-game-tab-${id}`}
                  className={`analysis-tab-btn${tab === id ? ' analysis-tab-btn-active' : ''}`} aria-selected={tab === id}
                  aria-controls={`new-game-panel-${id}`} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>
                  {t(`dlg.newGame.tab.${id}`)}
                </button>
              ))}
            </div>
            <div role="tabpanel" id="new-game-panel-play" aria-labelledby="new-game-tab-play" hidden={tab !== 'play'}>
            <div className="new-game-menu-modes">
              {GAME_MODES.map(({ mode }) => (
                <button
                  key={mode}
                  type="button"
                  className={`new-game-mode-btn ${playMode === mode ? 'new-game-mode-btn-active' : ''}`}
                  onClick={() => chooseMode(mode)}
                  aria-pressed={playMode === mode}
                >
                  <span>{t(`gameModeLong.${mode}`)}</span>
                  <small>{t(`dlg.gameModeDescription.${mode}`)}</small>
                </button>
              ))}
            </div>
            {pendingModeIsAi && (
              <div className="new-game-strength-section">
                <p className="new-game-strength-label">{t('dlg.newGame.aiDifficulty')}</p>
                <div className="new-game-strength-pills">
                  {([1, 2, 3, 4, 5, 6] as AiStrength[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      className={`new-game-strength-btn ${aiStrength === lvl ? 'new-game-strength-btn-active' : ''}`}
                      onClick={() => setAiStrength(lvl)}
                      title={describeAiStrength(lvl, t)}
                      aria-label={describeAiStrength(lvl, t)}
                      aria-pressed={aiStrength === lvl}
                    >
                      {t(`ai.level.${lvl}`)}
                    </button>
                  ))}
                </div>
                <p className="settings-hint" data-testid="ai-level-suits">{t(`ut.ai.suits.${aiStrength}`)}</p>
                <div className="new-game-style" role="group" aria-label={t('dlg.newGame.styleLabel')}>
                  {[false, true].map((human) => (
                    <button
                      key={String(human)}
                      type="button"
                      className={`new-game-strength-btn ${playsHuman === human ? 'new-game-strength-btn-active' : ''}`}
                      onClick={() => setAiPlaysHuman(human)}
                      aria-pressed={playsHuman === human}
                      disabled={human && aiStrength === 6}
                      data-testid={human ? 'ai-style-human' : 'ai-style-engine'}
                    >
                      {t(human ? 'dlg.newGame.styleHuman' : 'dlg.newGame.styleEngine')}
                    </button>
                  ))}
                </div>
                <p className="settings-hint">{t(playsHuman ? 'dlg.newGame.styleHumanHint' : 'dlg.newGame.styleEngineHint')}</p>
              </div>
            )}
            {pendingModeTimed && (
              <TimeControlPicker choice={timeControlChoice} onChange={setTimeControlChoice} onValidityChange={setClockValid} />
            )}
            </div>
            <div className="new-game-fen-section" role="tabpanel" id="new-game-panel-import" aria-labelledby="new-game-tab-import" hidden={tab !== 'import'}>
              <p className="new-game-strength-label">{t('dlg.newGame.importLine')}</p>
              {opponentAfterLoading}
              {fenInput.trim() ? <p className="settings-hint">{t('dlg.newGame.importFromFen')}</p> : null}
              <form
                className="new-game-line-form"
                onKeyDown={event => {
                  if (!moveLineFileUndo || isComposingKey(event.nativeEvent) || !(event.ctrlKey || event.metaKey)
                    || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'z') return;
                  event.preventDefault(); event.stopPropagation(); handleUndoMoveLineFile();
                }}
                onFocusCapture={event => {
                  if (!(event.target instanceof HTMLElement)) return;
                  if (!event.target.isSameNode(directImportCancelRef.current)) directImportFocusRef.current = event.target;
                  else if (!directImportFocusRef.current?.isConnected) directImportFocusRef.current = document.getElementById('new-game-line-input');
                }}
                onSubmit={(e) => { e.preventDefault(); handleImportMoveLine(moveLineInput, pendingGameMode); }}
              >
                <textarea
                  id="new-game-line-input"
                  className={`new-game-line-input ${moveLineError ? 'new-game-fen-input-error' : ''}`}
                  autoCapitalize="off"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  value={moveLineInput}
                  data-file-drag={moveLineFileDragActive || undefined}
                  onDragLeave={() => setMoveLineFileDragActive(false)}
                  onDragEnd={() => setMoveLineFileDragActive(false)}
                  onDragOver={event => {
                    if (!event.dataTransfer.types.includes('Files')) return;
                    event.preventDefault(); event.dataTransfer.dropEffect = 'copy';
                    setMoveLineFileDragActive(true);
                  }}
                  onDrop={handleMoveLineFileDrop}
                  onChange={(e) => {
                    cancelDirectImport();
                    const nextValue = e.target.value;
                    if (isMoveImportTextTooLarge(nextValue)) {
                      setMoveLineError(t('dlg.newGame.lineTooLarge', { max: MAX_MOVE_IMPORT_UCI_MOVES }));
                      return;
                    }
                    setMoveLineFileName('');
                    setMoveLineFileUndo(null);
                    setMoveLineInput(nextValue);
                    setMoveLineError(null);
                  }}
                  placeholder="1. 炮二平五 马8进7   ·   1. C2=5 H8+7   ·   1. b2e2 h9g7"
                  aria-label={t('dlg.newGame.lineLabel')}
                  aria-invalid={moveLineError ? true : undefined}
                  aria-describedby={moveLineError ? 'new-game-line-error new-game-line-drop-hint' : 'new-game-line-drop-hint'}
                  rows={viewportSize.height <= 500 ? 2 : 3}
                  data-testid="uci-line-input"
                />
                <p id="new-game-line-drop-hint" className="settings-hint">{t('dlg.newGame.dropHint')}</p>
                <div className="new-game-file-row">
                  <button
                    type="button"
                    className="new-game-file-btn"
                    onClick={handlePickMoveLineFile}
                    data-testid="load-uci-file-btn"
                  >
                    <IconUpload /> {t('dlg.newGame.openFile')}
                  </button>
                  <input
                    ref={moveLineFileInputRef}
                    className="new-game-file-input"
                    type="file"
                    accept=".pgn,.txt,.xqf,.cbr,text/plain,application/x-chess-pgn,application/octet-stream"
                    onChange={handleMoveLineFileChange}
                    aria-label={t('dlg.newGame.openFileLabel')}
                    data-testid="uci-line-file-input"
                  />
                  {moveLineFileName ? <span className="new-game-file-name" title={moveLineFileName}>{moveLineFileName}</span> : null}
                  {moveLineFileUndo && <button type="button" className="new-game-file-btn" onClick={handleUndoMoveLineFile}
                    title={t('dlg.newGame.undoFileTitle')} aria-keyshortcuts="Control+Z Meta+Z">{t('dlg.newGame.undoFile')}</button>}
                </div>
                {directImportBusy && <p role="status">{t('dlg.newGame.checking')} <button type="button" ref={directImportCancelRef} onClick={cancelDirectImport}>{t('dlg.newGame.cancelReading')}</button></p>}
                <div className="new-game-line-actions">
                  {moveLineError ? <span id="new-game-line-error" className="new-game-line-error" role="alert">{moveLineError}</span> : <span />}
                  <button
                    type="submit"
                    className="new-game-strength-btn new-game-strength-btn-active"
                    disabled={directImportBusy || !moveLineInput.trim()}
                    data-testid="import-uci-line-btn"
                  >
                    {directImportBusy ? t('dlg.newGame.reading') : t('dlg.newGame.import')}
                  </button>
                </div>
              </form>
            </div>
            <div className="new-game-fen-section" role="tabpanel" id="new-game-panel-setup" aria-labelledby="new-game-tab-setup" hidden={tab !== 'setup'}>
              <p className="new-game-strength-label">{t('dlg.newGame.loadFen')}</p>
              {opponentAfterLoading}
              <form
                className="new-game-fen-form"
                onSubmit={(e) => { e.preventDefault(); handleLoadFen(fenInput, pendingGameMode); }}
              >
                <input
                  className={`new-game-fen-input ${fenError ? 'new-game-fen-input-error' : ''}`}
                  type="text"
                  autoCapitalize="off"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  value={fenInput}
                  onChange={(e) => {
                    setFenInput(e.target.value);
                    if (fenError) clearFenError();
                  }}
                  placeholder="rnbakabnr/9/… w - - 0 1"
                  aria-label={t('dlg.newGame.fenLabel')}
                  aria-invalid={fenError ? true : undefined}
                  aria-describedby={fenError ? 'new-game-fen-error' : undefined}
                />
                <button
                  type="submit"
                  className="new-game-strength-btn new-game-strength-btn-active"
                  disabled={!fenInput.trim()}
                >
                  {fenError ? t('dlg.newGame.invalidFen') : t('dlg.load')}
                </button>
              </form>
              {fenError ? (
                <span id="new-game-fen-error" className="new-game-fen-error" role="alert">
                  {fenError}
                </span>
              ) : null}
              {/* Build a position by hand, or fix the board a pasted FEN drew but the rules refused
                 (only when its layout parsed); the editor keeps Done disabled until it is legal. */}
              <button
                type="button"
                className="new-game-file-btn"
                style={{ marginTop: '0.5rem' }}
                onClick={() => {
                  setEditorGameMode(pendingGameMode);
                  setEditorSeed(refusedPosition);
                  closeNewGameMenu();
                  setShowBoardEditor(true);
                }}
                data-testid="open-board-editor-btn"
              >
                {refusedPosition ? t('dlg.newGame.fixByHand') : t('dlg.newGame.setUpByHand')}
              </button>
            </div>
            </div>
            {tab === 'play' ? <div className="new-game-menu-footer">
              <div className="new-game-selection" aria-label={t('dlg.newGame.selectedLabel', { mode: pendingModeLabel, description: t(`dlg.gameModeDescription.${pendingModeMeta.mode}`) })}>
                <span className="new-game-selection-label">{t('dlg.newGame.selected')}</span>
                <strong>{pendingModeLabel}</strong>
              </div>
              <button
                type="button"
                className="new-game-start-btn"
                onClick={() => { rememberOpponent(playMode); startNewGameFromMenu(playMode); }}
                disabled={pendingModeTimed && !clockValid}
                data-testid="new-game-start-btn"
              >
                {t(`dlg.newGame.start.${playMode}`)}
              </button>
            </div> : null}
          </div>
        </>
  );
}
