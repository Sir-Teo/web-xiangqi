import { useI18n } from '../i18n/react';
import '../i18n/messages/en/train';

/** The way back while an endgame against the engine has the board and the reader's own game waits. */
export function ReturnToGame({ onReturn }: { onReturn: () => void }) {
    const { t } = useI18n();
    return (
        <div className="drill-banner" role="group" aria-label={t('train.waiting')} data-testid="return-to-game">
            <div className="drill-banner-copy"><strong>{t('train.waiting')}</strong></div>
            <div className="drill-banner-actions">
                <button type="button" className="chip-btn" onClick={onReturn} data-testid="return-to-game-btn">{t('train.backToGame')}</button>
            </div>
        </div>
    );
}
