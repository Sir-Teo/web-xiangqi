/**
 * The top bar's Share menu: this game or position as a link, a PGN, a picture or a position
 * code. It loads when it is first opened. `ShareActions` is also what the phone's menu gets.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import type { ExportFailureKey } from '../../utils/appUiTypes';
import { canCopyImages, runBoardImage, type BoardImageRequest } from '../../utils/boardImageCommand';
import { IconCheck, IconCopy, IconDownload, IconLink, IconX } from '../icons';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/controlsStartup';
import '../../i18n/messages/en/shellDeferred';
import './ShareMenu.css';

export interface ShareActions {
  exportFailureKey: ExportFailureKey | null;
  handleCopyPgn: () => Promise<void>;
  copiedToast: boolean;
  handleDownloadPgn: () => void;
  downloadedPgnToast: boolean;
  canExportCurrentLine: boolean;
  handleCopyShareLink: () => Promise<void>;
  copiedShareToast: boolean;
  canShareCurrentPosition: boolean;
  handleCopyFen: () => Promise<void>;
  copiedFenToast: boolean;
  currentFen: string;
  boardImage: BoardImageRequest;
}

export function ShareMenu({ share, onClose }: { share: ShareActions; onClose: () => void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (event: PointerEvent) => {
      // The button beside the menu has its own toggle.
      if (event.target instanceof Node && !ref.current?.parentElement?.contains(event.target)) onClose();
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [onClose]);
  const failed = share.exportFailureKey;
  const row = (key: ExportFailureKey, done: boolean, run: () => unknown, enabled: boolean, icon: ReactNode, testId: string,
    text: { idle: string; done: string; failed: string }, label: { idle: string; done: string; failed: string }, title: { idle: string; failed: string }) => {
    const state = failed === key ? 'failed' : done ? 'done' : 'idle';
    return <button type="button" className={`gc-btn ${state === 'failed' ? 'gc-btn-warning' : ''}`} onClick={() => void run()} disabled={!enabled}
      title={state === 'failed' ? title.failed : title.idle} aria-label={label[state]} data-testid={testId}>
      {state === 'failed' ? <IconX /> : state === 'done' ? <IconCheck /> : icon} {text[state]}
    </button>;
  };
  return (
    <div ref={ref} id="share-menu" className="share-menu" role="group" aria-label={t('share.title')} data-testid="share-menu">
      {row('copy-share', share.copiedShareToast, share.handleCopyShareLink, share.canShareCurrentPosition, <IconLink />, 'copy-share-link-btn',
        { idle: t('game.copyLink'), done: t('game.copied'), failed: t('game.copyFailed') },
        { idle: t('game.copyLinkLabel'), done: t('game.linkCopied'), failed: t('game.linkCopyFailed') },
        { idle: t('bar.copyLinkTitle'), failed: t('bar.copyLinkFailedTitle') })}
      {row('copy-pgn', share.copiedToast, share.handleCopyPgn, share.canExportCurrentLine, <IconCopy />, 'copy-pgn-btn',
        { idle: t('game.copyPgn'), done: t('game.copied'), failed: t('game.copyFailed') },
        { idle: t('game.copyPgnLabel'), done: t('game.pgnCopied'), failed: t('game.pgnCopyFailed') },
        { idle: t('game.copyPgnLabel'), failed: t('bar.copyPgnFailedTitle') })}
      {row('download-pgn', share.downloadedPgnToast, share.handleDownloadPgn, share.canExportCurrentLine, <IconDownload />, 'download-pgn-btn',
        { idle: t('game.exportPgn'), done: t('game.exported'), failed: t('game.exportFailed') },
        { idle: t('game.exportPgn'), done: t('game.pgnExported'), failed: t('game.pgnExportFailed') },
        { idle: t('bar.exportPgnTitle'), failed: t('bar.exportPgnFailedTitle') })}
      <button type="button" className="gc-btn" onClick={() => void runBoardImage('download', share.boardImage, t)}
        title={t('shell.image.downloadHint')} data-testid="download-image-btn"><IconDownload /> {t('shell.image.download')}</button>
      {canCopyImages() ? <button type="button" className="gc-btn" onClick={() => void runBoardImage('copy', share.boardImage, t)}
        title={t('shell.image.copyHint')} data-testid="copy-image-btn"><IconCopy /> {t('shell.image.copy')}</button> : null}
      <div className="share-menu-position">
        <span>{t('share.positionCode')}</span>
        <code title={share.currentFen}>{share.currentFen}</code>
        {row('copy-fen', share.copiedFenToast, share.handleCopyFen, true, <IconCopy />, 'copy-fen-btn',
          { idle: t('bar.copy'), done: t('game.copied'), failed: t('bar.failed') },
          { idle: t('bar.copyFen'), done: t('bar.fenCopied'), failed: t('bar.fenCopyFailed') },
          { idle: t('bar.copyFen'), failed: t('bar.fenCopyFailedTitle') })}
      </div>
    </div>
  );
}
