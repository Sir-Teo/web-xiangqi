import { useI18n } from '../../i18n/react';
import { canCopyImages, runBoardImage, type BoardImageRequest } from '../../utils/boardImageCommand';
import { IconCopy, IconDownload } from '../icons';
import '../../i18n/messages/en/shellDeferred';

/**
 * "Download PNG" and "Copy image" in the phone's board menu. They load with the menu
 * (`BoardStage.tsx`), not at startup; Copy is left out where the browser cannot copy pictures.
 */
export function BoardImageMenuItems({ request }: { request: BoardImageRequest }) {
  const { t } = useI18n();
  return (
    <>
      <button
        className="mobile-action-menu-btn"
        type="button"
        onClick={() => runBoardImage('download', request, t)}
        role="menuitem" tabIndex={-1}
        title={t('shell.image.downloadHint')}
        data-testid="mobile-download-image-btn"
      >
        <IconDownload />
        <span>{t('shell.image.download')}</span>
      </button>
      {canCopyImages() ? (
        <button
          className="mobile-action-menu-btn"
          type="button"
          onClick={() => runBoardImage('copy', request, t)}
          role="menuitem" tabIndex={-1}
          title={t('shell.image.copyHint')}
          data-testid="mobile-copy-image-btn"
        >
          <IconCopy />
          <span>{t('shell.image.copy')}</span>
        </button>
      ) : null}
    </>
  );
}
