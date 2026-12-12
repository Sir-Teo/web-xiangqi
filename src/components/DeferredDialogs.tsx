import type { PaletteHostContext } from './paletteCommands';
import type { SettingsDialogProps } from './SettingsDialog';
import type { NewGameDialogProps } from './NewGameDialog';
import { lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode, type ComponentProps } from 'react';
import type { BoardEditorProps } from './Board/BoardEditor';
import { keepTabWithin } from '../utils/focusTrap';
import { isComposingKey } from '../utils/keyboard';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import type { MessageKey } from '../i18n/core';
import { useI18n } from '../i18n/react';
import './DeferredDialogs.css';
import '../i18n/messages/en/dialogsStartup';

const Commands = lazy(() => import('./CommandPaletteHost').then(module => ({ default: module.CommandPaletteHost })));
const Editor = lazy(() => import('./Board/BoardEditor').then(module => ({ default: module.BoardEditor })));
const Lessons = lazy(() => import('./RuleLessons').then(module => ({ default: module.RuleLessons })));
const Settings = lazy(() => import('./SettingsDialog').then(module => ({ default: module.SettingsDialog })));
const NewGame = lazy(() => import('./NewGameDialog').then(module => ({ default: module.NewGameDialog })));

function DialogNotice({ title, onClose, failed = false }: { title: MessageKey; onClose: () => void; failed?: boolean }) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => { dialog.current?.querySelector('button')?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (isComposingKey(event)) return;
      keepTabWithin(dialog.current, event);
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
    };
    window.addEventListener('keydown', keydown, true);
    return () => window.removeEventListener('keydown', keydown, true);
  }, [onClose]);
  return <>
    <div className="dialog-load-backdrop" onClick={onClose} aria-hidden="true" />
    <div className="dialog-load" ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid="dialog-load">
      <header><h2 id={titleId}>{t(title)}</h2><button type="button" onClick={onClose}>{t('dlg.close')}</button></header>
      <p role={failed ? 'alert' : 'status'}>{failed
        ? t('dlg.deferred.failed')
        : t('dlg.deferred.loading')}</p>
    </div>
  </>;
}

function DeferredDialog({ title, onClose, children }: { title: MessageKey; onClose: () => void; children: ReactNode }) {
  const previous = useRef<HTMLElement | null>(null);
  useEffect(() => () => { if (previous.current?.isConnected) previous.current.focus({ preventScroll: true }); }, []);
  return <div style={{ display: 'contents' }} onFocusCapture={event => {
    // Observe the first focus entering this tool, after the command palette
    // has restored its launcher. Keep it through pending/loaded replacements.
    if (!previous.current && event.relatedTarget instanceof HTMLElement && !event.currentTarget.contains(event.relatedTarget)) {
      previous.current = event.relatedTarget;
    }
  }}>
    <LazyPanelBoundary fallback={<DialogNotice title={title} onClose={onClose} failed />}>
      <Suspense fallback={<DialogNotice title={title} onClose={onClose} />}>{children}</Suspense>
    </LazyPanelBoundary>
  </div>;
}

export function DeferredBoardEditor(props: BoardEditorProps) {
  // Preserve the position the user opened, even if an AI reply changes the
  // main board before the editor finishes downloading. Boards are immutable.
  const [position] = useState(() => ({ initialBoard: props.initialBoard, initialSide: props.initialSide }));
  return <DeferredDialog title="dlg.editor.title" onClose={props.onCancel}><Editor {...props} {...position} /></DeferredDialog>;
}

export function DeferredRuleLessons(props: ComponentProps<typeof Lessons>) {
  return <DeferredDialog title="dlg.lessons.title" onClose={props.onClose}><Lessons {...props} /></DeferredDialog>;
}

export function DeferredSettingsDialog(props: SettingsDialogProps) {
  return <DeferredDialog title="settings.title" onClose={props.closeSettings}><Settings {...props} /></DeferredDialog>;
}

export function DeferredNewGameDialog(props: NewGameDialogProps) {
  return <DeferredDialog title="dlg.newGame.label" onClose={props.closeNewGameMenu}><NewGame {...props} /></DeferredDialog>;
}

/** `context` is null while the palette is closed, so App builds it only while open. */
export function DeferredCommandPalette({ context, onClose }: { context: PaletteHostContext | null; onClose: () => void }) {
  if (!context) return null;
  return <DeferredDialog title="top.commands" onClose={onClose}><Commands context={context} onClose={onClose} /></DeferredDialog>;
}
