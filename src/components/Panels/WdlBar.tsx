import type { WdlStats } from '../../hooks/useEngine';
import { useI18n } from '../../i18n/react';
import './WdlBar.css';
import '../../i18n/messages/en/panelsStartup';

interface WdlBarProps {
    wdl: WdlStats | null;
    isSearching?: boolean;
}

function formatPercent(value: number, total: number) {
    return `${((value / total) * 100).toFixed(1)}%`;
}

/**
 * Rejects malformed readings (non-finite, negative, all-zero), which would render as
 * "Red NaN%".
 */
function isUsableWdl(wdl: WdlStats | null): wdl is WdlStats {
    if (!wdl) return false;
    const parts = [wdl.win, wdl.draw, wdl.loss];
    if (parts.some((part) => !Number.isFinite(part) || part < 0)) return false;
    return parts.some((part) => part > 0);
}

export function WdlBar({ wdl, isSearching = false }: WdlBarProps) {
    const { t } = useI18n();
    if (!isUsableWdl(wdl)) {
        return (
            <div className="wdl-bar-wrap">
                <div
                    className="wdl-bar wdl-bar-empty"
                    role="img"
                    aria-label={t('panels.wdl.unavailable')}
                    title={t('panels.wdl.unavailable')}
                />
                <div className="wdl-labels">
                    <span className="wdl-label wdl-win">{t('panels.wdl.red', { percent: '—' })}</span>
                    <span className="wdl-label wdl-draw">{t('panels.wdl.draw', { percent: '—' })}</span>
                    <span className="wdl-label wdl-loss">{t('panels.wdl.black', { percent: '—' })}</span>
                </div>
            </div>
        );
    }

    const total = wdl.win + wdl.draw + wdl.loss || 1;
    const winPct = (wdl.win / total) * 100;
    const drawPct = (wdl.draw / total) * 100;
    const lossPct = (wdl.loss / total) * 100;
    const redPercent = formatPercent(wdl.win, total);
    const drawPercent = formatPercent(wdl.draw, total);
    const blackPercent = formatPercent(wdl.loss, total);
    const summary = t('panels.wdl.summary', { red: redPercent, draw: drawPercent, black: blackPercent });

    return (
        <div className={`wdl-bar-wrap ${isSearching ? 'wdl-bar-live' : ''}`}>
            <div className="wdl-bar" role="img" aria-label={summary} title={summary}>
                <div className="wdl-segment wdl-segment-win" style={{ width: `${winPct}%` }} />
                <div className="wdl-segment wdl-segment-draw" style={{ width: `${drawPct}%` }} />
                <div className="wdl-segment wdl-segment-loss" style={{ width: `${lossPct}%` }} />
            </div>
            <div className="wdl-labels">
                <span className="wdl-label wdl-win">{t('panels.wdl.red', { percent: redPercent })}</span>
                <span className="wdl-label wdl-draw">{t('panels.wdl.draw', { percent: drawPercent })}</span>
                <span className="wdl-label wdl-loss">{t('panels.wdl.black', { percent: blackPercent })}</span>
            </div>
        </div>
    );
}
