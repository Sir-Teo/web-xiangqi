/**
 * The items of the phone's board menu ("More board actions"). They load with the menu, not at
 * startup; `BoardStage` fetches this module early on phones.
 */
import type { BoardStageProps } from './BoardStage';
import { BoardImageMenuItems } from './BoardImageMenuItems';
import { LazyPanelBoundary } from '../LazyPanelBoundary';
import { IconPlay, IconNote, IconSkipBack, IconSpark, IconX, IconCheck, IconCopy, IconSave, IconDownload, IconLink, IconArrow, IconFlip, IconSearch, IconSettings } from '../icons';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/dialogs';
import '../../i18n/messages/en/controlsStartup';
import '../../i18n/messages/en/shell';
import '../../i18n/messages/en/shellDeferred';

export type MobileBoardMenuItemsProps = Pick<BoardStageProps,
  | 'openMoveCommentEditor' | 'moveCommentTarget' | 'isAiTurn' | 'paused' | 'engineEnabled' | 'canPlayFromHere'
  | 'setShowMobileBoardActionMenu' | 'playFromHere' | 'sideToMove' | 'aiPlayActive' | 'handleTakeBack' | 'canTakeBack'
  | 'runHint' | 'canHint' | 'share'
  | 'savedToast' | 'saveFailedToast' | 'handleSaveGame' | 'canSaveCurrentPosition'
  | 'savingWouldDropTheReview' | 'recoveryDraftControl'
  | 'showArrows' | 'setShowArrows' | 'setOrientation'
  | 'setShowCommandPalette' | 'mobileMoreActionsButtonRef' | 'toggleSettings' | 'showSettings'>;

export function MobileBoardMenuItems({
  openMoveCommentEditor, moveCommentTarget, isAiTurn, paused, engineEnabled, canPlayFromHere,
  setShowMobileBoardActionMenu, playFromHere, sideToMove, aiPlayActive, handleTakeBack, canTakeBack,
  runHint, canHint, share, savedToast, saveFailedToast, handleSaveGame, canSaveCurrentPosition,
  savingWouldDropTheReview, recoveryDraftControl, showArrows, setShowArrows, setOrientation,
  setShowCommandPalette, mobileMoreActionsButtonRef, toggleSettings, showSettings,
}: MobileBoardMenuItemsProps) {
  const { t } = useI18n();
  const { showMobilePgnAction, copiedToast, exportFailureKey, handleCopyPgn, canExportCurrentLine, downloadedPgnToast,
    handleDownloadPgn, showMobileShareAction, copiedShareToast, handleCopyShareLink, canShareCurrentPosition,
    copiedFenToast, handleCopyFen, boardImage } = share;
  const side = t(sideToMove === 'w' ? 'side.red' : 'side.black');
  return (
    <>
      <div className="mobile-menu-group" role="group" aria-label={t('dlg.mobileMenu.game')}>
        <span className="mobile-menu-heading" aria-hidden="true">{t('dlg.mobileMenu.game')}</span>
        <button className="mobile-action-menu-btn" type="button" role="menuitem" tabIndex={-1}
          onClick={openMoveCommentEditor} disabled={!moveCommentTarget}
          title={!moveCommentTarget ? t('shell.notes.hiddenInPlay') : isAiTurn && !paused ? t('dlg.mobileMenu.pauseAndNote') : t('dlg.mobileMenu.noteOn', { target: moveCommentTarget })}
          data-testid="mobile-write-note-btn">
          <IconNote /><span>{t('dlg.mobileMenu.writeNote')}</span>
        </button>
        {/* The desktop bar this mirrors is hidden here; otherwise only the palette reaches it. */}
        {engineEnabled && canPlayFromHere ? (
          <button
            className="mobile-action-menu-btn"
            type="button"
            onClick={() => { setShowMobileBoardActionMenu(false); playFromHere(); }}
            role="menuitem" tabIndex={-1}
            title={t('dlg.mobileMenu.playFromHereTitle', { side })}
            aria-label={t('bar.playFromHereLabel', { side })}
            data-testid="mobile-play-from-here-btn"
          >
            <IconPlay />
            <span>{t('dlg.mobileMenu.playFromHere')}</span>
          </button>
        ) : null}
        {aiPlayActive ? (
          <button
            className="mobile-action-menu-btn"
            type="button"
            onClick={() => { setShowMobileBoardActionMenu(false); handleTakeBack(); }}
            disabled={!canTakeBack}
            role="menuitem" tabIndex={-1}
            title={canTakeBack ? t('dlg.mobileMenu.takeBackTitle') : t('bar.takeBackNone')}
            data-testid="mobile-take-back-btn"
          >
            <IconSkipBack />
            <span>{t('game.takeBack')}</span>
          </button>
        ) : null}
        {/* The bottom bar's Hint is hidden on phones. */}
        {aiPlayActive ? (
          <button
            className="mobile-action-menu-btn"
            type="button"
            onClick={() => { setShowMobileBoardActionMenu(false); runHint(); }}
            disabled={!canHint}
            role="menuitem" tabIndex={-1}
            title={canHint ? t('dlg.mobileMenu.hintTitle') : isAiTurn ? t('bar.hintWait') : t('bar.hintNone')}
            data-testid="mobile-hint-btn"
          >
            <IconSpark />
            <span>{t('game.hint')}</span>
          </button>
        ) : null}
        <button
          className={`mobile-action-menu-btn ${savedToast ? 'mobile-action-menu-btn-active' : ''} ${saveFailedToast ? 'mobile-action-menu-btn-warn' : ''}`}
          type="button"
          onClick={handleSaveGame}
          disabled={!canSaveCurrentPosition}
          role="menuitem" tabIndex={-1}
          title={saveFailedToast ? t('dlg.mobileMenu.saveFailed') : savedToast ? t('game.saved') : savingWouldDropTheReview ? t('dlg.mobileMenu.saveWithoutReviewTitle') : t('dlg.mobileMenu.saveTitle')}
          aria-label={saveFailedToast ? t('dlg.mobileMenu.saveFailedLabel') : savedToast ? t('dlg.mobileMenu.savedLabel') : t('dlg.mobileMenu.saveLabel')}
          data-testid="mobile-save-game-btn"
        >
          {saveFailedToast ? <IconX /> : savedToast ? <IconCheck /> : <IconSave />}
          <span>{saveFailedToast ? t('dlg.mobileMenu.saveFailed') : savedToast ? t('dlg.mobileMenu.savedGame') : t('dlg.mobileMenu.saveGame')}</span>
        </button>
        {recoveryDraftControl}
      </div>
      <div className="mobile-menu-group" role="group" aria-label={t('share.title')}>
        <span className="mobile-menu-heading" aria-hidden="true">{t('share.title')}</span>
        {showMobileShareAction ? (
          <button
            className={`mobile-action-menu-btn ${copiedShareToast ? 'mobile-action-menu-btn-active' : ''} ${exportFailureKey === 'copy-share' ? 'mobile-action-menu-btn-warn' : ''}`}
            type="button"
            onClick={handleCopyShareLink}
            disabled={!canShareCurrentPosition}
            role="menuitem" tabIndex={-1}
            title={exportFailureKey === 'copy-share' ? t('dlg.mobileMenu.copyLinkFailed') : copiedShareToast ? t('dlg.mobileMenu.linkCopied') : t('dlg.mobileMenu.copyShareLink')}
            aria-label={exportFailureKey === 'copy-share' ? t('game.linkCopyFailed') : copiedShareToast ? t('dlg.mobileMenu.copiedLinkLabel') : t('game.copyLinkLabel')}
            data-testid="mobile-copy-share-link-btn"
          >
            {exportFailureKey === 'copy-share' ? <IconX /> : copiedShareToast ? <IconCheck /> : <IconLink />}
            <span>{exportFailureKey === 'copy-share' ? t('dlg.mobileMenu.copyFailed') : copiedShareToast ? t('dlg.mobileMenu.copiedLink') : t('dlg.mobileMenu.copyLink')}</span>
          </button>
        ) : null}
        {/* Copy matters most on phones, where a downloaded file is hard to reuse. */}
        {showMobilePgnAction ? (
          <button
            className={`mobile-action-menu-btn ${copiedToast ? 'mobile-action-menu-btn-active' : ''} ${exportFailureKey === 'copy-pgn' ? 'mobile-action-menu-btn-warn' : ''}`}
            type="button"
            onClick={handleCopyPgn}
            disabled={!canExportCurrentLine}
            role="menuitem" tabIndex={-1}
            title={exportFailureKey === 'copy-pgn' ? t('bar.copyPgnFailedTitle') : copiedToast ? t('game.pgnCopied') : t('game.copyPgnLabel')}
            aria-label={exportFailureKey === 'copy-pgn' ? t('game.pgnCopyFailed') : copiedToast ? t('game.pgnCopied') : t('game.copyPgnLabel')}
            data-testid="mobile-copy-pgn-btn"
          >
            {exportFailureKey === 'copy-pgn' ? <IconX /> : copiedToast ? <IconCheck /> : <IconCopy />}
            <span>{exportFailureKey === 'copy-pgn' ? t('dlg.mobileMenu.copyFailed') : copiedToast ? t('game.copied') : t('game.copyPgn')}</span>
          </button>
        ) : null}
        {showMobilePgnAction ? (
          <button
            className={`mobile-action-menu-btn ${downloadedPgnToast ? 'mobile-action-menu-btn-active' : ''} ${exportFailureKey === 'download-pgn' ? 'mobile-action-menu-btn-warn' : ''}`}
            type="button"
            onClick={handleDownloadPgn}
            disabled={!canExportCurrentLine}
            role="menuitem" tabIndex={-1}
            title={exportFailureKey === 'download-pgn' ? t('game.pgnExportFailed') : downloadedPgnToast ? t('dlg.mobileMenu.pgnDownloaded') : t('dlg.mobileMenu.downloadPgn')}
            aria-label={exportFailureKey === 'download-pgn' ? t('game.pgnExportFailed') : downloadedPgnToast ? t('game.pgnExported') : t('game.exportPgn')}
            data-testid="mobile-download-pgn-btn"
          >
            {exportFailureKey === 'download-pgn' ? <IconX /> : downloadedPgnToast ? <IconCheck /> : <IconDownload />}
            <span>{exportFailureKey === 'download-pgn' ? t('dlg.mobileMenu.exportFailed') : downloadedPgnToast ? t('game.exported') : t('game.exportPgn')}</span>
          </button>
        ) : null}
        <LazyPanelBoundary><BoardImageMenuItems request={boardImage} /></LazyPanelBoundary>
        <button
          className={`mobile-action-menu-btn ${copiedFenToast ? 'mobile-action-menu-btn-active' : ''} ${exportFailureKey === 'copy-fen' ? 'mobile-action-menu-btn-warn' : ''}`}
          type="button"
          onClick={handleCopyFen}
          role="menuitem" tabIndex={-1}
          title={exportFailureKey === 'copy-fen' ? t('dlg.mobileMenu.copyFenFailed') : copiedFenToast ? t('bar.fenCopied') : t('dlg.mobileMenu.copyFen')}
          aria-label={exportFailureKey === 'copy-fen' ? t('bar.fenCopyFailed') : copiedFenToast ? t('dlg.mobileMenu.copiedFenLabel') : t('dlg.mobileMenu.copyFenLabel')}
          data-testid="mobile-copy-fen-btn"
        >
          {exportFailureKey === 'copy-fen' ? <IconX /> : copiedFenToast ? <IconCheck /> : <IconCopy />}
          <span>{exportFailureKey === 'copy-fen' ? t('dlg.mobileMenu.copyFailed') : copiedFenToast ? t('dlg.mobileMenu.copiedFen') : t('dlg.mobileMenu.copyFen')}</span>
        </button>
      </div>
      <div className="mobile-menu-group" role="group" aria-label={t('dlg.mobileMenu.view')}>
        <span className="mobile-menu-heading" aria-hidden="true">{t('dlg.mobileMenu.view')}</span>
        <button
          className={`mobile-action-menu-btn ${showArrows ? 'mobile-action-menu-btn-active' : ''}`}
          type="button"
          onClick={() => setShowArrows(v => !v)}
          role="menuitem" tabIndex={-1}
          title={t('dlg.mobileMenu.arrowsTitle')}
          // No aria-label: the visible text names the action and its state.
        >
          <IconArrow />
          <span>{showArrows ? t('dlg.mobileMenu.hideArrows') : t('dlg.mobileMenu.showArrows')}</span>
        </button>
        <button
          className="mobile-action-menu-btn"
          type="button"
          onClick={() => setOrientation(o => o === 'red' ? 'black' : 'red')}
          role="menuitem" tabIndex={-1}
          title={t('dlg.mobileMenu.flip')}
          aria-label={t('dlg.mobileMenu.flip')}
        >
          <IconFlip />
          <span>{t('dlg.mobileMenu.flip')}</span>
        </button>
        {/* Keep this compact label short; the palette lists shortcuts. */}
        <button
          className="mobile-action-menu-btn"
          type="button"
          onClick={() => {
            setShowMobileBoardActionMenu(false);
            setShowCommandPalette(true);
          }}
          role="menuitem" tabIndex={-1}
          title={t('top.commands')}
          aria-label={t('top.commandsLabel')}
          data-testid="mobile-command-palette-btn"
        >
          <IconSearch />
          <span>{t('top.commands')}</span>
        </button>
        <button
          className="mobile-action-menu-btn"
          type="button"
          onClick={() => {
            mobileMoreActionsButtonRef.current?.focus({ preventScroll: true });
            toggleSettings();
          }}
          role="menuitem" tabIndex={-1}
          aria-label={t('top.settingsLabel')}
          aria-haspopup="dialog"
          aria-expanded={showSettings}
          aria-controls="settings-dialog"
          data-testid="mobile-open-settings-btn"
        >
          <IconSettings />
          <span>{t('top.settings')}</span>
        </button>
      </div>
    </>
  );
}
