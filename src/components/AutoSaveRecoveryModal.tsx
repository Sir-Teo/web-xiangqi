import type { RecoveryDraft } from '../utils/autoSaveDrafts';
import { useEffect, useRef } from 'react';
import './AutoSaveRecoveryModal.css';
import { focusDialogStart, keepTabWithin } from '../utils/focusTrap';
import { isComposingKey } from '../utils/keyboard';
import type { Translate } from '../i18n/core';
import { useI18n } from '../i18n/react';
import '../i18n/messages/en/dialogsStartup';

interface AutoSaveRecoveryModalProps {
    drafts?: RecoveryDraft[];
    draftId?: string;
    onSelectDraft?: (id: string) => void;
    error?: string | null;
    onDownload?: () => void;
    savedAt: number;
    moveCount: number;
    /**
     * The game a followed link loaded, if any. Then the link's game is already on the board,
     * so the dismiss button is labelled to keep it rather than "Start fresh".
     */
    incomingLink?: { moveCount: number } | null;
    onRestore: () => void;
    onDismiss: () => void;
    onLater: () => void;
}

function describeWhen(savedAt: number, t: Translate, now = Date.now()): string {
    const elapsedMs = now - savedAt;
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return t('dlg.recovery.recently');
    const minutes = Math.floor(elapsedMs / 60_000);
    if (minutes < 1) return t('dlg.recovery.momentsAgo');
    if (minutes < 60) return t(minutes === 1 ? 'dlg.recovery.minuteAgo' : 'dlg.recovery.minutesAgo', { n: minutes });
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return t(hours === 1 ? 'dlg.recovery.hourAgo' : 'dlg.recovery.hoursAgo', { n: hours });
    const days = Math.floor(hours / 24);
    return t(days === 1 ? 'dlg.recovery.dayAgo' : 'dlg.recovery.daysAgo', { n: days });
}

function draftLabel(draft: RecoveryDraft, t: Translate): string {
    const { game } = draft;
    return game.label || game.metadata?.event
        || [game.metadata?.redPlayer, game.metadata?.blackPlayer].filter(Boolean).join(' · ')
        || game.opening || t('dlg.recovery.unfinishedStudy');
}

export function AutoSaveRecoveryModal({
    drafts = [], draftId, onSelectDraft, error, onDownload,
    savedAt,
    moveCount,
    incomingLink = null,
    onRestore,
    onDismiss,
    onLater,
}: AutoSaveRecoveryModalProps) {
    const { t } = useI18n();
    const modalRef = useRef<HTMLDivElement | null>(null);
    const primaryButtonRef = useRef<HTMLButtonElement | null>(null);
    const titleRef = useRef<HTMLHeadingElement | null>(null);
    const selectedDraft = drafts.find(draft => draft.draftId === draftId) ?? drafts[0];

    useEffect(() => {
        focusDialogStart(modalRef.current, primaryButtonRef.current, titleRef.current);
    }, []);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (isComposingKey(event)) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                onLater();
                return;
            }
            keepTabWithin(modalRef.current, event);
        };

        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [onLater]);

    return (
        <div className="auto-save-backdrop">
            <div
                className="auto-save-modal"
                ref={modalRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="auto-save-title"
                aria-describedby="auto-save-subtitle"
            >
                <h2 className="auto-save-title" id="auto-save-title" ref={titleRef} tabIndex={-1}>{t('dlg.recovery.title')}</h2>
                <p className="auto-save-subtitle" id="auto-save-subtitle">
                    {moveCount > 0
                        ? t(moveCount === 1 ? 'dlg.recovery.oneMoveInProgress' : 'dlg.recovery.movesInProgress', { count: moveCount, when: describeWhen(savedAt, t) })
                        : t('dlg.recovery.positionInProgress', { when: describeWhen(savedAt, t) })}
                    {' '}
                    {incomingLink
                        ? incomingLink.moveCount > 0
                            ? t('dlg.recovery.replacesLinkGame', { count: incomingLink.moveCount })
                            : t('dlg.recovery.replacesLinkPosition')
                        : t('dlg.recovery.pickUp')}
                </p>
                {error && <p role="alert">{error}</p>}
                {error && onDownload && <button className="auto-save-btn auto-save-btn-secondary" type="button" onClick={onDownload}>{t('dlg.recovery.download')}</button>}
                {drafts.length > 1 && <>
                    <label className="auto-save-draft-picker">{t('dlg.recovery.draft')}
                        <select className="app-select app-select-roomy" value={draftId} aria-describedby="auto-save-draft-details" onChange={event => onSelectDraft?.(event.target.value)}>
                            {drafts.map(draft => <option key={draft.draftId} value={draft.draftId}>
                                {draftLabel(draft, t)} · {t(draft.game.moves.length === 1 ? 'dlg.recovery.draftMove' : 'dlg.recovery.draftMoves', { count: draft.game.moves.length })} · {new Date(draft.savedAt).toLocaleString()}
                            </option>)}
                        </select>
                    </label>
                    <p id="auto-save-draft-details" className="auto-save-draft-details">{selectedDraft && draftLabel(selectedDraft, t)}</p>
                </>}
                <div className="auto-save-actions">
                    <button
                        className="auto-save-btn auto-save-btn-primary"
                        type="button"
                        onClick={onRestore}
                        ref={primaryButtonRef}
                    >
                        {t('dlg.recovery.restore')}
                    </button>
                    <button
                        className="auto-save-btn auto-save-btn-secondary"
                        type="button"
                        onClick={onDismiss}
                    >
                        {incomingLink ? t('dlg.recovery.keepLink') : t('dlg.recovery.startFresh')}
                    </button>
                    <button className="auto-save-btn auto-save-btn-secondary" type="button" onClick={onLater}>{t('dlg.recovery.later')}</button>
                </div>
            </div>
        </div>
    );
}
