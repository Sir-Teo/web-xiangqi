import { withLibraryMutation, LIBRARY_LOCK_ERROR } from '../../utils/libraryMutation';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  exportLibraryBackup, loadLibraryState, MAX_BACKUP_EXTRAS_LENGTH, MAX_LIBRARY_JSON_LENGTH,
  previewLibrarySalvage, salvageLibrary, latestLibraryRecovery,
  previewLibraryRestore, restoreLibraryBackup,
  type LibraryRestorePreview, type LibraryRestoreChoices, type LibraryState,
} from '../../utils/gameLibrary';
import { downloadTextFile } from '../../utils/gameExport';
import { useI18n } from '../../i18n/react';
import type { MessageKey, Translate } from '../../i18n/core';
import { countText, dateLocaleFor, gameCountText } from './libraryText';
import '../../i18n/messages/en/library';
import { previewTrainingRestore, readTrainingBackup, restoreTrainingBackup, type TrainingRestoreCounts } from '../../utils/trainingBackup';

function parseBackup(text: string): unknown {
  try { return JSON.parse(text); } catch { return null; }
}

/** The Train tab's records a restore adds, in words; empty when there are none. */
function describeTraining(counts: TrainingRestoreCounts | undefined, added: boolean, t: Translate): string {
  if (!counts) return '';
  const parts = [
    counts.mistakes ? countText(t, counts.mistakes, 'library.trainingMistakesOne', 'library.trainingMistakesMany') : '',
    counts.puzzles ? countText(t, counts.puzzles, 'library.trainingPuzzlesOne', 'library.trainingPuzzlesMany') : '',
    counts.openings ? countText(t, counts.openings, 'library.trainingOpeningsOne', 'library.trainingOpeningsMany') : '',
  ].filter(Boolean);
  if (!parts.length) return '';
  const list = parts.reduce((first, second) => t('library.trainingBoth', { first, second }));
  return t(added ? 'library.trainingAdded' : 'library.trainingAlsoAdds', { records: list });
}

const RESOLUTION_DETAILS: Record<'keep' | 'replace' | 'copy', MessageKey> = {
  keep: 'library.resolveKeepDetail',
  replace: 'library.resolveReplaceDetail',
  copy: 'library.resolveCopyDetail',
};

export function LibraryTransfer({ state, onChange }: { state: LibraryState; onChange: () => void }) {
  const { t, locale } = useI18n();
  const dateLocale = dateLocaleFor(locale);
  const salvage = useMemo(() => state.mutationBlocked ? previewLibrarySalvage(state.raw) : null, [state]);
  const originalRecovery = latestLibraryRecovery();
  const [pending, setPending] = useState<{ text: string; preview: LibraryRestorePreview; choices: LibraryRestoreChoices; training: TrainingRestoreCounts } | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const generation = useRef(0);
  const restoreInput = useRef<HTMLInputElement>(null);
  const restorePreview = useRef<HTMLDivElement>(null);
  const backupSummary = useRef<HTMLElement>(null);
  const resolutionId = useId();
  const restoringRef = useRef(false);
  const [restoring, setRestoring] = useState(false);
  const initiatingControl = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (restoring) return;
    const target = initiatingControl.current;
    initiatingControl.current = null;
    // Chromium blurs a focused button as soon as it becomes disabled. Keep it
    // ready for retry, or continue to backups when successful repair removes it.
    if (target && document.activeElement === document.body) {
      (target.isConnected ? target : backupSummary.current)?.focus();
    }
  }, [restoring]);
  useEffect(() => () => { generation.current += 1; }, []);

  function download(kind: 'backup' | 'recovery' | 'archived') {
    setError('');
    setMessage('');
    const text = kind === 'archived' ? latestLibraryRecovery() : kind === 'recovery' ? loadLibraryState().raw : exportLibraryBackup({ ...readTrainingBackup() });
    if (text === null) {
      setError(t('library.readFailed'));
      onChange();
      return;
    }
    const filename = kind === 'archived' ? 'xiangqi-library-original-recovery.json'
      : `xiangqi-library-${kind === 'recovery' ? 'recovery-' : ''}${new Date().toISOString().slice(0, 10)}.json`;
    if (downloadTextFile(filename, text, 'application/json;charset=utf-8')) {
      setMessage(kind === 'archived' ? t('library.archivedStarted')
        : kind === 'recovery' ? t('library.recoveryStarted') : t('library.backupStarted'));
    } else setError(t('library.downloadFailed'));
  }

  async function selectFile(file: File | undefined) {
    const current = ++generation.current;
    setPending(null);
    setMessage('');
    setError('');
    if (!file) return;
    // UTF-8 can use three bytes per UTF-16 code unit. Bound allocation before reading.
    if (file.size > (MAX_LIBRARY_JSON_LENGTH + 1024 + MAX_BACKUP_EXTRAS_LENGTH) * 3) {
      setError(t('library.backupTooLarge'));
      return;
    }
    try {
      const text = await file.text();
      if (current !== generation.current) return;
      const preview = previewLibraryRestore(text);
      if (preview.error) setError(preview.error);
      else setPending({ text, preview, training: previewTrainingRestore(parseBackup(text)), choices: Object.fromEntries((preview.conflicts ?? []).map(conflict => [conflict.id, { choice: 'keep', expected: JSON.stringify(conflict.current) }])) });
    } catch {
      if (current === generation.current) setError(t('library.backupUnreadable'));
    }
  }

  function closePreview(restoreLostFocus = false) {
    if (restorePreview.current?.contains(document.activeElement) || (restoreLostFocus && document.activeElement === document.body)) restoreInput.current?.focus();
    setPending(null);
  }

  async function restore() {
    if (!pending || restoringRef.current) return;
    const focused = document.activeElement;
    initiatingControl.current = focused instanceof HTMLElement && restorePreview.current?.contains(focused) ? focused : null;
    const restoreLostFocus = Boolean(initiatingControl.current);
    restoringRef.current = true; setRestoring(true); setError('');
    const request = generation.current;
    // Another tab may hold the lock. Canceling or replacing this file must
    // invalidate the action before it writes, as well as its eventual UI result.
    let training: (TrainingRestoreCounts & { error: string | null }) | undefined;
    const result: LibraryRestorePreview = await withLibraryMutation(() => {
      if (request !== generation.current) return { added: 0, duplicates: 0, error: null };
      const restored = restoreLibraryBackup(pending.text, pending.choices);
      // The Train tab's records follow the games, and only once they are safe.
      if (!restored.error) training = restoreTrainingBackup(parseBackup(pending.text));
      return restored;
    }, { added: 0, duplicates: 0, error: LIBRARY_LOCK_ERROR });
    restoringRef.current = false; setRestoring(false);
    onChange();
    if (request !== generation.current) return;
    if (result.error) setError(result.error);
    else {
      closePreview(restoreLostFocus);
      setMessage([
        t('library.restoreDone', { games: gameCountText(result.added, t), identical: countText(t, result.duplicates, 'library.identicalGamesOne', 'library.identicalGamesMany') }),
        result.conflicts?.length ? t('library.restoreConflicts', { replaced: result.replaced ?? 0, kept: result.kept ?? 0 }) : '',
        describeTraining(training, true, t),
      ].filter(Boolean).join(' '));
      if (training?.error) setError(training.error);
    }
  }

  async function repair(control: HTMLButtonElement) {
    if (!state.raw || restoringRef.current) return;
    initiatingControl.current = document.activeElement === control ? control : null;
    restoringRef.current = true; setRestoring(true); setError('');
    const result = await withLibraryMutation(() => salvageLibrary(state.raw!), { restored: 0, error: LIBRARY_LOCK_ERROR });
    restoringRef.current = false; setRestoring(false); onChange();
    if (result.error) setError(result.error);
    else setMessage(countText(t, result.restored, 'library.recoveredOne', 'library.recoveredMany'));
  }

  return (
    <section className="lib-transfer" aria-label={t('library.transferLabel')}>
      {state.mutationBlocked && (
        <div className="lib-action-error" role="alert">
          {t('library.blocked')}
          {state.raw !== null && <button type="button" onClick={() => download('recovery')}>{t('library.downloadRecovery')}</button>}
          {salvage && <details>
            <summary>{t('library.reviewSalvage')}</summary>
            {salvage.error ? <p>{salvage.error}</p> : <>
              <p>{[
                t('library.salvagePlan', {
                  keep: countText(t, salvage.games.length, 'library.salvageKeepOne', 'library.salvageKeepMany'),
                  skip: countText(t, salvage.skipped, 'library.salvageSkipOne', 'library.salvageSkipMany'),
                }),
                countText(t, salvage.copies, 'library.salvageCopiesOne', 'library.salvageCopiesMany'),
                t('library.salvageArchive'),
              ].join(' ')}</p>
              <ul>{salvage.games.slice(0, 10).map(game => <li key={game.id}>{game.label || game.opening || countText(t, game.moves.length, 'library.movesOne', 'library.movesMany')}</li>)}</ul>
              {salvage.games.length > 10 && <p>{countText(t, salvage.games.length - 10, 'library.salvageMoreOne', 'library.salvageMoreMany')}</p>}
              <button type="button" disabled={restoring} onClick={event => { void repair(event.currentTarget); }}>{countText(t, salvage.games.length, 'library.salvageKeepOne', 'library.salvageKeepMany')}</button>
            </>}
          </details>}
        </div>
      )}
      <details>
        <summary ref={backupSummary}>{t('library.backupSummary')}</summary>
        {originalRecovery && <button type="button" onClick={() => download('archived')}>{t('library.downloadArchived')}</button>}
        <p>{t('library.backupIntro')}</p>
        <button type="button" disabled={state.mutationBlocked} onClick={() => download('backup')}>{t('library.downloadBackup')}</button>
        <label className="lib-backup-file">
          {t('library.restoreBackup')}
          <input ref={restoreInput} type="file" accept=".json,application/json" disabled={state.mutationBlocked} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            void selectFile(file);
          }} />
        </label>
        {pending && (
          <div className="lib-restore-preview" ref={restorePreview}>
            <p role="status">{t('library.restoreReady', {
              games: gameCountText(pending.preview.added, t),
              identical: countText(t, pending.preview.duplicates, 'library.identicalGamesOne', 'library.identicalGamesMany'),
              replaced: pending.preview.replaced ?? 0, kept: pending.preview.kept ?? 0,
            })}{describeTraining(pending.training, false, t) ? ` ${describeTraining(pending.training, false, t)}` : ''}</p>
            {pending.preview.conflicts?.map((conflict, index) => <fieldset key={conflict.id} className="lib-restore-conflict">
              <legend>{conflict.current.label || conflict.incoming.label || t('library.conflictingStudy')}</legend>
              <p>{t('library.conflictVersions', {
                current: countText(t, conflict.current.moves.length, 'library.pliesOne', 'library.pliesMany'),
                currentDate: new Date(conflict.current.modifiedAt ?? conflict.current.savedAt).toLocaleString(dateLocale),
                backup: countText(t, conflict.incoming.moves.length, 'library.pliesOne', 'library.pliesMany'),
                backupDate: new Date(conflict.incoming.modifiedAt ?? conflict.incoming.savedAt).toLocaleString(dateLocale),
              })}</p>
              <details><summary>{t('library.compareNotes')}</summary>
                <p>{t('library.conflictCurrent', { details: [conflict.current.metadata?.redPlayer, conflict.current.metadata?.blackPlayer, conflict.current.rootComment, conflict.current.moveTree?.[0]?.comment].filter(Boolean).join(" · ") || t('library.noConflictDetails') })}</p>
                <p>{t('library.conflictBackup', { details: [conflict.incoming.metadata?.redPlayer, conflict.incoming.metadata?.blackPlayer, conflict.incoming.rootComment, conflict.incoming.moveTree?.[0]?.comment].filter(Boolean).join(" · ") || t('library.noConflictDetails') })}</p>
              </details>
              <label>{t('library.resolve')}
                <select className="lib-filter-select app-select app-select-roomy" aria-label={t('library.resolveLabel', { name: conflict.current.label || conflict.id })} aria-describedby={`${resolutionId}-${index}`} disabled={restoring} value={pending.choices[conflict.id]?.choice ?? "keep"} onChange={event => {
                  const choices = { ...pending.choices, [conflict.id]: { expected: JSON.stringify(conflict.current), choice: event.target.value as "keep" | "replace" | "copy" } };
                  const preview = previewLibraryRestore(pending.text, choices);
                  setPending({ ...pending, choices, preview: preview.error ? { ...pending.preview, error: preview.error } : preview });
                }}>
                  <option value="keep">{t('library.keepCurrent')}</option><option value="replace">{t('library.replaceWithBackup')}</option><option value="copy">{t('library.importAsCopy')}</option>
                </select>
              </label>
              <p id={`${resolutionId}-${index}`} className="lib-restore-resolution">{t(RESOLUTION_DETAILS[pending.choices[conflict.id]?.choice ?? 'keep'])}</p>
            </fieldset>)}
            {pending.preview.error && <p role="alert">{pending.preview.error}</p>}
            <div className="lib-transfer-actions">
              <button type="button" disabled={restoring || state.mutationBlocked || (pending.preview.added === 0 && !pending.preview.conflicts?.length && !pending.training.mistakes && !pending.training.puzzles && !pending.training.openings) || Boolean(pending.preview.error)} onClick={restore}>
                {pending.preview.added === 0 && !pending.preview.conflicts?.length && (pending.training.mistakes || pending.training.puzzles || pending.training.openings)
                  ? t('library.restoreTraining')
                  : t('library.restoreButton', { games: gameCountText(pending.preview.added, t) })}
              </button>
              <button type="button" onClick={() => { generation.current += 1; closePreview(); setError(''); }}>{t('library.cancel')}</button>
            </div>
          </div>
        )}
      </details>
      {error && <p className="lib-action-error" role="alert">{error}</p>}
      <p className="lib-transfer-status" role="status">{message}</p>
    </section>
  );
}
