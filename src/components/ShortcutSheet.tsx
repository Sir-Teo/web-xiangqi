import { useEffect, useMemo, useRef } from 'react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useI18n } from '../i18n/react';
import type { Command } from '../utils/commandPalette';
import { isComposingKey } from '../utils/keyboard';
import './CommandPaletteModal.css';
import '../i18n/messages/en/palette';
import '../i18n/messages/en/dialogsStartup';

/** Every key the app answers to, from the same commands the palette runs. Opened with "?". */
export function ShortcutSheet({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDivElement>(null);
  useDialogFocus(dialog);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isComposingKey(event) || (event.key !== 'Escape' && event.key !== '?')) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);
  const mod = /mac|iphone|ipad/i.test(navigator.platform) ? '⌘' : 'Ctrl+';
  const rows = useMemo(() => [
    ['←  →', t('palette.keyStep')],
    ...commands.flatMap(command => (command.shortcut && command.id !== 'shortcuts' ? [[command.shortcut, command.label]] : [])),
    [`${mod}K`, t('top.commands')],
    ['Esc', t('palette.keyClose')],
  ], [commands, mod, t]);
  return (
    <div className="command-palette-backdrop" onClick={onClose}>
      <div className="command-palette-modal shortcut-sheet" ref={dialog} role="dialog" aria-modal="true" aria-label={t('palette.shortcuts')}
        data-testid="shortcut-sheet" tabIndex={-1} onClick={event => event.stopPropagation()}>
        <header>
          <h2>{t('palette.shortcuts')}</h2>
          <button type="button" className="chip-btn" onClick={onClose}>{t('dlg.close')}</button>
        </header>
        <dl className="command-palette-content">
          {rows.map(([keys, label]) => <div key={keys}><dt><kbd className="command-palette-key">{keys}</kbd></dt><dd>{label}</dd></div>)}
        </dl>
      </div>
    </div>
  );
}
