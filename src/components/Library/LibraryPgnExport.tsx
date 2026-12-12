import { useLayoutEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/react';
import type { SavedGame } from '../../utils/savedGameFormat';
import { downloadTextFile } from '../../utils/gameExport';
import { packCollectionGames } from '../../utils/moveTreeTransfer';
import { pgnDownloadFilename } from '../../utils/pgnFilename';
import { savedGamePgnInput } from '../../utils/savedGamePgn';
import { gameCountText } from './libraryText';
import '../../i18n/messages/en/library';

export function LibraryPgnExport({ games, preparing }: { games: SavedGame[]; preparing: boolean }) {
  const { t } = useI18n();
  // The reset below runs for new games only, not when the language changes.
  const latestT = useRef(t);
  useLayoutEffect(() => { latestT.current = t; });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const worker = useRef<Worker | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const generation = useRef(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  function stop() {
    worker.current?.terminate(); worker.current = null;
    clearTimeout(timeout.current);
  }
  useLayoutEffect(() => {
    // Commit a changed result set before a queued old worker reply can download it.
    const canceled = worker.current !== null;
    generation.current++; stop(); setBusy(false); setMessage(canceled ? latestT.current('library.exportCanceledChanged') : ''); setError('');
  }, [games, preparing]);
  useLayoutEffect(() => () => { generation.current++; stop(); }, []);
  useLayoutEffect(() => {
    if (busy) {
      if (restoreFocus.current && (document.activeElement === document.body || document.activeElement === trigger.current)) {
        cancelButton.current?.focus();
      }
      return;
    }
    if (restoreFocus.current && document.activeElement === document.body) trigger.current?.focus();
    restoreFocus.current = false;
  }, [busy]);

  function finish() {
    generation.current++;
    if (document.activeElement === cancelButton.current) restoreFocus.current = true;
    stop(); setBusy(false);
  }
  function start() {
    if (worker.current || preparing || !games.length) return;
    const request = ++generation.current;
    restoreFocus.current = document.activeElement === trigger.current;
    setBusy(true); setMessage(''); setError('');
    const fail = (message: string) => {
      if (request !== generation.current) return;
      finish(); setError(message);
    };
    try {
      const exporter = new Worker(new URL('../../workers/pgnExport.worker.ts', import.meta.url), { type: 'module' });
      worker.current = exporter;
      exporter.onerror = event => {
        event.preventDefault();
        fail(t('library.exportStartFailed'));
      };
      exporter.onmessageerror = () => fail(t('library.exportUnreadable'));
      exporter.onmessage = (event: MessageEvent<{ pgn?: string; count?: number; error?: string }>) => {
        if (request !== generation.current) return;
        const data = event.data;
        if (typeof data?.error === 'string' && data.error) { fail(data.error); return; }
        if (!data || typeof data.pgn !== 'string' || !data.pgn || data.count !== games.length) {
          fail(t('library.exportIncomplete')); return;
        }
        const downloaded = downloadTextFile(pgnDownloadFilename(`${games.length}-games`), data.pgn, 'application/x-chess-pgn;charset=utf-8');
        finish();
        if (downloaded) setMessage(t('library.exportStarted', { games: gameCountText(games.length, t) }));
        else setError(t('library.downloadFailed'));
      };
      timeout.current = setTimeout(() => fail(t('library.exportTimeout')), 30_000);
      // Flat trees cross the worker boundary even for full 1,024-ply studies.
      exporter.postMessage(packCollectionGames(games.map(savedGamePgnInput)));
    } catch {
      fail(t('library.exportStartFailed'));
    }
  }

  return <section className="lib-transfer lib-collection-export" aria-label={t('library.exportLabel')} data-testid="library-pgn-export">
    <details>
      <summary>{t('library.exportSummary')}</summary>
      <p>{t('library.exportIntro')}</p>
      <div className="lib-transfer-actions">
        <button type="button" ref={trigger} disabled={busy || preparing || !games.length} onClick={start}>
          {busy ? t('library.exportPreparingButton') : t('library.exportDownload', { games: gameCountText(games.length, t) })}
        </button>
        {busy && <button type="button" ref={cancelButton} onClick={() => {
          finish(); setMessage(t('library.exportCanceled')); setError('');
        }}>{t('library.exportCancel')}</button>}
      </div>
      {error && <p className="lib-action-error" role="alert">{error}</p>}
      <p className="lib-transfer-status" role="status" aria-atomic="true">{busy
        ? t(games.length === 1 ? 'library.exportPreparingOne' : 'library.exportPreparingMany', { count: games.length })
        : preparing ? t('library.preparingSearch') : !games.length ? t('library.exportNone') : message}</p>
    </details>
  </section>;
}
