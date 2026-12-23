import { useCallback, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { ShareActions } from './ShareMenu';
import { LazyShareMenu } from '../LazyComponents';
import { IconPawn, IconFlip, IconArrow, IconRefresh, IconLibrary, IconSearch, IconSettings, IconLink, IconCheck, IconX } from '../icons';
import { commandPaletteShortcutLabel, COMMAND_PALETTE_ARIA_KEYSHORTCUTS } from '../../utils/commandPalette';
import type { WorkspaceMode } from '../../utils/appUiTypes';
import type { EngineNotice } from '../../utils/appUiTypes';
import type { ShareLinkNotice } from '../../utils/appUiTypes';
import type { BoardOrientation } from '../Board/Board';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/controlsStartup';

export interface TopBarProps {
  topPanelOpen: boolean;
  workspaceMode: WorkspaceMode;
  setWorkspaceMode: Dispatch<SetStateAction<WorkspaceMode>>;
  startEngineAnalysis: () => void;
  isMobile: boolean;
  studySaveControl: ReactNode;
  engineRequired: boolean;
  handleStartBoardAnalysis: () => void;
  engineNotice: EngineNotice;
  topEngineStatusLabel: string;
  isReady: boolean;
  topEngineStatusText: string;
  engineVariant: string;
  shareLinkNotice: ShareLinkNotice;
  importNotice: { text: string; label: string; } | null;
  recoveryDraftControl: ReactNode | null;
  setOrientation: Dispatch<SetStateAction<BoardOrientation>>;
  showArrows: boolean;
  setShowArrows: Dispatch<SetStateAction<boolean>>;
  toggleNewGameMenu: () => void;
  showNewGameMenu: boolean;
  openLibraryPanel: () => void;
  share: ShareActions;
  setShowCommandPalette: (open: boolean) => void;
  toggleSettings: () => void;
  showSettings: boolean;
  setTopPanelOpen: Dispatch<SetStateAction<boolean>>;
}

export function TopBar({
  topPanelOpen,
  workspaceMode,
  setWorkspaceMode,
  startEngineAnalysis,
  isMobile,
  studySaveControl,
  engineRequired,
  handleStartBoardAnalysis,
  engineNotice,
  topEngineStatusLabel,
  isReady,
  topEngineStatusText,
  engineVariant,
  shareLinkNotice,
  importNotice,
  recoveryDraftControl,
  setOrientation,
  showArrows,
  setShowArrows,
  toggleNewGameMenu,
  showNewGameMenu,
  openLibraryPanel,
  share,
  setShowCommandPalette,
  toggleSettings,
  showSettings,
  setTopPanelOpen,
}: TopBarProps) {
  const { t } = useI18n();
  const [shareOpen, setShareOpen] = useState(false);
  const shareButtonRef = useRef<HTMLButtonElement>(null);
  const closeShare = useCallback(() => setShareOpen(false), []);
  // A copy run from the keyboard or the command list is confirmed here, as the menu is closed.
  const shareFailed = share.exportFailureKey !== null && /^(copy-(pgn|share|fen)|download-pgn)$/.test(share.exportFailureKey);
  const shareDone = !shareFailed && (share.copiedToast || share.copiedShareToast || share.copiedFenToast);
  const shareLabel = shareFailed ? t('bar.failed') : shareDone ? t('game.copied') : t('top.share');
  return (
    <>
      {/* Top bar */}
      <section className={`panel top ${topPanelOpen ? '' : 'hidden'}`}>
        <div className="panel-inner">
          <div className="panel-content compact-grid">
            <div className="app-brand">
              <IconPawn className="app-brand-icon" />
              <span className="app-brand-text">Web Xiangqi</span>
              <span className="brand-badge">Pikafish</span>
            </div>

            <span className="toolbar-divider desktop-only" />

            {/* Workspace mode pills */}
            <div className="top-mode-pills" role="group" aria-label={t('mode.label')}>
              <button
                type="button"
                className={`gc-pill ${workspaceMode === 'play' ? 'gc-pill-active' : ''}`}
                onClick={() => setWorkspaceMode('play')}
                aria-pressed={workspaceMode === 'play'}
              >
                {t('mode.play')}
              </button>
              <button
                type="button"
                className={`gc-pill ${workspaceMode === 'analysis' ? 'gc-pill-active' : ''}`}
                onClick={startEngineAnalysis}
                aria-pressed={workspaceMode === 'analysis'}
              >
                {t('mode.analysis')}
              </button>
            </div>

            {!isMobile && studySaveControl}
            {!isMobile && !engineRequired && workspaceMode === 'analysis' && (
              <button type="button" className="gc-pill" data-testid="start-engine-analysis" onClick={handleStartBoardAnalysis}
                title={t('engine.startTitle')}>
                {t('engine.start')}
              </button>
            )}
            {engineRequired ? (
              <div
                className={`top-engine-state ${engineNotice ? `top-engine-state-${engineNotice.tone}` : ''}`}
                role="status"
                aria-label={topEngineStatusLabel}
              >
                <span className={`status-dot ${isReady ? 'healthy' : ''} ${engineNotice ? engineNotice.tone : ''}`} />
                <span>{topEngineStatusText}</span>
                {isReady ? <span className="engine-variant" aria-hidden="true"> · {engineVariant}</span> : null}
              </div>
            ) : null}
            {shareLinkNotice ? (
              <div
                className={`top-engine-state top-engine-state-${shareLinkNotice.tone}`}
                data-testid="share-link-warning"
                /* The 192px slot fits a short label; the sentence is on the tooltip and label. */
                title={`${shareLinkNotice.text}. ${shareLinkNotice.detail}`}
                aria-label={`${shareLinkNotice.text}. ${shareLinkNotice.detail}`}
              >
                <span className={`status-dot ${shareLinkNotice.tone}`} />
                <span>{shareLinkNotice.text}</span>
              </div>
            ) : null}
            {importNotice ? (
              <div
                className="top-engine-state top-engine-state-warning"
                data-testid="import-notice"
                /* The ~25-character slot shows the short form; the full text is on the label and tooltip. */
                title={importNotice.label}
                aria-label={importNotice.label}
              >
                <span className="status-dot warning" />
                <span>{importNotice.text}</span>
              </div>
            ) : null}

            <span className="toolbar-divider desktop-only" />

            {/* Action buttons */}
            <div className="top-action-buttons">
              {!isMobile && recoveryDraftControl}
              <button
                type="button"
                className="top-action-btn"
                onClick={() => setOrientation(o => o === 'red' ? 'black' : 'red')}
                title={t('top.flipTitle')}
                aria-label={t('top.flipLabel')}
                aria-keyshortcuts="F"
              >
                <IconFlip />
                <span className="btn-label-desktop">{t('top.flip')}</span>
              </button>
              <button
                type="button"
                className={`top-action-btn ${showArrows ? 'top-action-btn-active' : ''}`}
                onClick={() => setShowArrows(v => !v)}
                title={showArrows ? t('top.arrowsHide') : t('top.arrowsShow')}
                aria-label={t('top.arrowsLabel')}
                aria-pressed={showArrows}
              >
                <IconArrow />
                <span className="btn-label-desktop">{t('top.arrows')}</span>
              </button>
              <button
                type="button"
                className="top-action-btn"
                onClick={toggleNewGameMenu}
                title={t('top.newTitle')}
                aria-label={t('top.newLabel')}
                aria-haspopup="dialog"
                aria-expanded={showNewGameMenu}
                aria-controls="new-game-menu-dialog"
              >
                <IconRefresh />
                <span className="btn-label-desktop">{t('top.new')}</span>
              </button>
              <button
                type="button"
                className="top-action-btn"
                onClick={() => {
                  openLibraryPanel();
                }}
                title={t('top.libraryTitle')}
                aria-label={t('top.libraryLabel')}
              >
                <IconLibrary />
                <span className="btn-label-desktop">{t('top.library')}</span>
              </button>
              {!isMobile && <div className="share-control" onKeyDown={event => {
                if (event.key !== 'Escape' || !shareOpen) return;
                event.preventDefault(); event.stopPropagation();
                closeShare();
                shareButtonRef.current?.focus();
              }}>
                <button
                  ref={shareButtonRef}
                  type="button"
                  className="top-action-btn"
                  onClick={() => setShareOpen(open => !open)}
                  title={t('top.shareTitle')}
                  aria-label={shareLabel}
                  aria-expanded={shareOpen}
                  aria-controls="share-menu"
                  data-testid="share-btn"
                >
                  {shareFailed ? <IconX /> : shareDone ? <IconCheck /> : <IconLink />}
                  <span className="btn-label-desktop">{shareLabel}</span>
                </button>
                {shareOpen && <LazyShareMenu share={share} onClose={closeShare} />}
              </div>}
              {/* Visible palette entry: touch keyboards have no Cmd+K. */}
              <button
                type="button"
                className="top-action-btn"
                onClick={() => setShowCommandPalette(true)}
                title={t('top.commandsTitle', { shortcut: commandPaletteShortcutLabel() })}
                aria-label={t('top.commandsLabel')}
                aria-keyshortcuts={COMMAND_PALETTE_ARIA_KEYSHORTCUTS}
                aria-haspopup="dialog"
                data-testid="command-palette-btn"
              >
                <IconSearch />
                <span className="btn-label-desktop">{t('top.commands')}</span>
              </button>
              <button
                type="button"
                className="top-action-btn"
                onClick={toggleSettings}
                title={t('top.settings')}
                aria-label={t('top.settingsLabel')}
                aria-haspopup="dialog"
                aria-expanded={showSettings}
                aria-controls="settings-dialog"
              >
                <IconSettings />
                <span className="btn-label-desktop">{t('top.settings')}</span>
              </button>
            </div>

          </div>
        </div>
        <button
          type="button"
          className="resize-handle resize-handle-bottom"
          onClick={() => setTopPanelOpen(o => !o)}
          title={topPanelOpen ? t('bar.collapseTop') : t('bar.expandTop')}
          aria-label={topPanelOpen ? t('bar.collapseTop') : t('bar.expandTop')}
          aria-expanded={topPanelOpen}
          data-testid="top-bar-toggle-handle"
        >
          <span className="resize-pill horizontal" />
        </button>
      </section>
    </>
  );
}
