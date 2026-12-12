import { useLayoutEffect, useRef } from 'react';
import { useI18n } from '../../i18n/react';
import './StudyMainLineControls.css';
import '../../i18n/messages/en/studyStartup';
import '../../i18n/messages/en/study';

type Props = {
    pinned: boolean;
    viewingMainLine: boolean;
    disabled: boolean;
    onPin: () => void;
    onOpen: () => void;
    onUnpin: () => void;
};

export function StudyMainLineControls({ pinned, viewingMainLine, disabled, onPin, onOpen, onUnpin }: Props) {
    const { t } = useI18n();
    const summaryRef = useRef<HTMLElement>(null);
    const pendingActionRef = useRef<HTMLButtonElement | null>(null);
    const activate = (button: HTMLButtonElement, action: () => void) => {
        pendingActionRef.current = document.activeElement === button ? button : null;
        action();
    };
    useLayoutEffect(() => {
        const previous = pendingActionRef.current;
        pendingActionRef.current = null;
        if (!previous || (!previous.disabled && previous.isConnected)) return;
        if (document.activeElement === previous || document.activeElement === document.body) {
            const summary = summaryRef.current;
            summary?.focus({ preventScroll: true });
            const frame = requestAnimationFrame(() => {
                if (summary === document.activeElement) summary?.scrollIntoView({ block: 'nearest' });
            });
            return () => cancelAnimationFrame(frame);
        }
    }, [disabled, pinned, viewingMainLine]);
    return <details className="study-main-line" data-testid="study-main-line">
        <summary ref={summaryRef}>{t(pinned ? 'studyUi.mainLine.pinned' : 'studyUi.mainLine.choose')}</summary>
        <p role="status">{pinned
            ? t(viewingMainLine ? 'studyUi.mainLine.viewing' : 'studyUi.mainLine.exploring')
            : t('studyUi.mainLine.intro')}</p>
        {disabled && <p>{t('studyUi.mainLine.paused')}</p>}
        <div className="study-main-line-actions">
            <button type="button" className="chip-btn" disabled={disabled || viewingMainLine} onClick={event => activate(event.currentTarget, onPin)}
                data-testid="pin-study-main-line">{t('studyUi.mainLine.pin')}</button>
            {pinned && <>
                <button type="button" className="chip-btn" disabled={disabled || viewingMainLine} onClick={event => activate(event.currentTarget, onOpen)}
                    data-testid="open-study-main-line">{t('studyUi.mainLine.open')}</button>
                <button type="button" className="chip-btn" disabled={disabled} onClick={event => activate(event.currentTarget, onUnpin)}
                    data-testid="unpin-study-main-line" title={t('studyUi.mainLine.unpinTitle')}>{t('studyUi.mainLine.unpin')}</button>
            </>}
        </div>
    </details>;
}
