import { useLayoutEffect, useRef, useState } from 'react';
import { chooseMoveGlyph, describeGlyph, glyphSymbol } from '../utils/moveGlyphs';
import { useI18n } from '../i18n/react';
import './ImportedGlyphs.css';
import '../i18n/messages/en/study';

export function ImportedGlyphs({ nags, onChange, disabled, gameIdentity, nodeId }: {
    nags: number[] | undefined; onChange: (nags: number[] | undefined) => void; disabled: boolean; gameIdentity: unknown; nodeId: string;
}) {
    const { t } = useI18n();
    const [code, setCode] = useState('');
    const [choice, setChoice] = useState('');
    const [error, setError] = useState('');
    const [announcement, setAnnouncement] = useState('');
    const addSelect = useRef<HTMLSelectElement>(null);
    const numericInput = useRef<HTMLInputElement>(null);
    useLayoutEffect(() => { setCode(''); setChoice(''); setError(''); setAnnouncement(''); }, [gameIdentity, nodeId]);
    const apply = (value: number) => {
        onChange(chooseMoveGlyph(nags, value));
        setAnnouncement(t('studyUi.glyphs.applied', { glyph: describeGlyph(value, t) }));
    };
    return <details className="imported-glyphs" data-testid="imported-glyphs">
        <summary>{t('studyUi.glyphs.summary')}{nags?.length ? ` (${nags.length})` : ''}</summary>
        <p>{t('studyUi.glyphs.intro')}</p>
        {disabled && <p>{t('studyUi.glyphs.paused')}</p>}
        <form onSubmit={event => { event.preventDefault(); if (choice) apply(Number(choice)); }}>
        <label>{t('studyUi.glyphs.addLabel')}
            <select className="app-select app-select-roomy" ref={addSelect} aria-label={t('studyUi.glyphs.addAria')} aria-describedby={choice ? 'glyph-choice-description' : undefined} value={choice} disabled={disabled}
                onChange={event => setChoice(event.target.value)}>
                <option value="" disabled>{t('studyUi.glyphs.choose')}</option>
                {([['studyUi.glyphs.groupMove', 1, 9], ['studyUi.glyphs.groupPosition', 10, 19]] as const).map(([label, first, last]) => <optgroup key={label} label={t(label)}>
                    {Array.from({ length: Number(last) - Number(first) + 1 }, (_, index) => Number(first) + index).map(value =>
                        <option key={value} value={value}>{glyphSymbol(value)} — {describeGlyph(value, t)}</option>)}
                </optgroup>)}
            </select>
            {choice && <span id="glyph-choice-description">{describeGlyph(Number(choice), t)}</span>}
        </label>
        <button type="submit" disabled={disabled || !choice}>{t('studyUi.glyphs.apply')}</button>
        </form>
        <ul>{nags?.map(value => <li key={value}>
            <span><strong>{glyphSymbol(value)}</strong> {describeGlyph(value, t)} <small>${value}</small></span>
            <button type="button" disabled={disabled} aria-label={t('studyUi.glyphs.removeLabel', { glyph: describeGlyph(value, t), code: value })}
                onClick={() => { onChange(nags.filter(code => code !== value)); setAnnouncement(t('studyUi.glyphs.removed', { glyph: describeGlyph(value, t) })); addSelect.current?.focus(); }}>{t('studyUi.glyphs.remove')}</button>
        </li>)}</ul>
        <details className="glyph-code-editor">
            <summary>{t('studyUi.glyphs.numeric')}</summary>
            <form onSubmit={event => {
                event.preventDefault();
                const input = numericInput.current;
                input?.focus({ preventScroll: true });
                // Adding a symbol inserts a row above this field. Reveal it
                // after that layout update, if the reader is still here.
                requestAnimationFrame(() => {
                    if (input === document.activeElement) input?.scrollIntoView({ block: 'nearest' });
                });
                if (!/^\d{1,3}$/.test(code) || Number(code) > 255) { setError(t('studyUi.glyphs.codeError')); return; }
                apply(Number(code)); setCode(''); setError('');
            }}>
                <label>{t('studyUi.glyphs.codeLabel')}<input ref={numericInput} aria-label={t('studyUi.glyphs.codeAria')} inputMode="numeric" maxLength={3} value={code}
                    aria-invalid={Boolean(error)} aria-describedby={error ? 'glyph-code-error' : undefined}
                    disabled={disabled} onChange={event => { setCode(event.target.value); setError(''); }} /></label>
                <button type="submit" disabled={disabled || !code}>{t('studyUi.glyphs.addCode')}</button>
                {error && <p id="glyph-code-error" role="alert">{error}</p>}
            </form>
        </details>
        <p className="sr-only" role="status">{announcement}</p>
    </details>;
}
