import { withLibraryMutation, LIBRARY_LOCK_ERROR } from '../../utils/libraryMutation';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { COLLECTION_TOO_LARGE, MAX_COLLECTION_TEXT_LENGTH, type CollectionGame } from '../../utils/pgnCollection';
import { collectionNoticeText, fileProblemOf, fileProblemText, type CollectionNotice, type FileProblem } from '../../utils/fileProblem';
import { isSavedGameMode, previewGameCollection, saveGameCollection, type LibraryState } from '../../utils/gameLibrary';
import { type GameMetadata } from '../../utils/gameMetadata';
import { formatRatedPlayer } from '../../utils/pgnMetadata';
import { matchesSearchTerms, MAX_SEARCH_QUERY_LENGTH, toSearchTerms, toSearchText } from '../../utils/searchTerms';
import { unpackCollectionGames, type PackedGame } from '../../utils/moveTreeTransfer';
import { isComposingKey } from '../../utils/keyboard';
import { SearchText } from '../SearchText';
import { useI18n } from '../../i18n/react';
import { gameCountText, resultText } from './libraryText';
import { onCollectionFile, takeCollectionFile } from '../../utils/pendingCollectionImport';
import '../../i18n/messages/en/library';

const PREVIEW_PAGE_SIZE = 20;
/** 象棋桥 (CCBridge) files are binary; every one of them starts with this. */
const CCBRIDGE_MAGIC = 'CCBridge';

function isNotice(notice: unknown): notice is CollectionNotice {
  const { code } = (notice ?? {}) as { code?: unknown };
  return code === 'listedFirst' || code === 'pages' || (code === 'refused' && Array.isArray((notice as { games?: unknown }).games));
}

async function isCcBridgeFile(file: File): Promise<boolean> {
  if (/\.cb[lr]$/i.test(file.name)) return true;
  const head = new Uint8Array(await file.slice(0, CCBRIDGE_MAGIC.length).arrayBuffer());
  return head.length === CCBRIDGE_MAGIC.length && [...head].every((byte, index) => byte === CCBRIDGE_MAGIC.charCodeAt(index));
}

const CollectionSearchDetails = memo(function CollectionSearchDetails({ metadata, terms }: { metadata?: GameMetadata; terms: string[] }) {
  const { t } = useI18n();
  if (!metadata || !terms.length) return null;
  // Reveal only the hidden fields that explain the current match.
  return <>{([
    ['library.fieldSite', metadata.site], ['library.fieldTimeControl', metadata.timeControl], ['library.fieldAnnotator', metadata.annotator],
  ] as const).map(([label, value]) => value && terms.some(term => matchesSearchTerms(value, [term]))
    ? <span className="lib-pgn-search-detail" key={label}>{t(label)} <SearchText text={value} terms={terms} /></span>
    : null)}</>;
});

export function LibraryPgnImport({ state, onChange, onOpenGame }: {
  state: LibraryState; onChange: () => void; onOpenGame: (game: CollectionGame) => boolean;
}) {
  const { t, locale } = useI18n();
  const [games, setGames] = useState<CollectionGame[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [query, setQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(PREVIEW_PAGE_SIZE);
  const previewList = useRef<HTMLDivElement>(null);
  const nextPageFocus = useRef<number | null>(null);
  const previewPanel = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    nextPageFocus.current = null;
    if (previewList.current) previewList.current.scrollTop = 0;
  }, [query, games]);
  useLayoutEffect(() => {
    const index = nextPageFocus.current;
    if (index === null) return;
    nextPageFocus.current = null;
    const control = previewList.current?.children[index]?.querySelector<HTMLElement>('input:not(:disabled), button:not(:disabled)');
    control?.focus({ preventScroll: true });
    control?.scrollIntoView({ block: 'nearest' });
  }, [visibleLimit]);
  const indexedGames = useMemo(() => games.map((game, index) => ({
    game, index, text: toSearchText([game.label, ...Object.values(game.metadata ?? {})]),
  })), [games]);
  const terms = useMemo(() => toSearchTerms(query), [query]);
  const matchingGames = useMemo(() => indexedGames.filter(entry => matchesSearchTerms(entry.text, terms)), [indexedGames, terms]);
  const hiddenSelected = useMemo(() => selected.size - matchingGames.filter(entry => selected.has(entry.index)).length, [selected, matchingGames]);
  function selectMatches(include: boolean) {
    setSelected(previous => {
      const next = new Set(previous);
      for (const { index } of matchingGames) {
        if (include) next.add(index); else next.delete(index);
      }
      return next;
    });
  }
  const preview = useMemo(() => previewGameCollection(games.filter((_, index) => selected.has(index)), state, includeDuplicates), [games, selected, state, includeDuplicates]);
  const [busy, setBusy] = useState(false);
  const readingCancelFocused = useRef(false);
  useLayoutEffect(() => {
    if (busy) return;
    if (readingCancelFocused.current && document.activeElement === document.body) fileInput.current?.focus();
    readingCancelFocused.current = false;
  }, [busy]);
  const [fileName, setFileName] = useState('');
  // A reader's problem stays data, so it is worded again when the language changes.
  const [error, setError] = useState<string | FileProblem>('');
  const [message, setMessage] = useState('');
  const [notices, setNotices] = useState<CollectionNotice[]>([]);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const initiatingControl = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (saving) return;
    const target = initiatingControl.current;
    initiatingControl.current = null;
    // Chromium blurs a button when it becomes disabled; refocus for keyboard retry.
    if (target?.isConnected && document.activeElement === document.body) target.focus();
  }, [saving]);
  const worker = useRef<Worker | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const generation = useRef(0);
  function stop() { worker.current?.terminate(); worker.current = null; clearTimeout(timeout.current); }
  useEffect(() => () => { generation.current++; stop(); }, []);
  const details = useRef<HTMLDetailsElement>(null);
  const readLatest = useRef(read);
  useEffect(() => { readLatest.current = read; });
  // A library or a several-game PGN opened with the installed app or shared to it.
  useEffect(() => {
    const take = () => {
      const file = takeCollectionFile();
      if (!file) return;
      if (details.current) {
        const tools = details.current.closest<HTMLDetailsElement>('.lib-tools');
        if (tools) tools.open = true;
        details.current.open = true;
        details.current.scrollIntoView({ block: 'nearest' });
      }
      void readLatest.current(file);
    };
    // After mounting settles: a development remount would cancel a read started now.
    const timer = setTimeout(take, 0);
    const stopListening = onCollectionFile(take);
    return () => { clearTimeout(timer); stopListening(); };
  }, []);

  async function read(file: File | undefined) {
    const id = ++generation.current;
    stop(); setGames([]); setSelected(new Set()); setQuery(''); setVisibleLimit(PREVIEW_PAGE_SIZE); setError(''); setMessage(''); setNotices([]); setBusy(false);
    setFileName(file?.name || '');
    if (!file) return;
    if (file.size > MAX_COLLECTION_TEXT_LENGTH * 3) { setError(t('library.fileTooLarge')); return; }
    setBusy(true);
    try {
      const content = await isCcBridgeFile(file) ? await file.arrayBuffer() : await file.text();
      if (generation.current !== id) return;
      if (typeof content === 'string' && content.length > MAX_COLLECTION_TEXT_LENGTH) { setBusy(false); setError(COLLECTION_TOO_LARGE); return; }
      const parser = new Worker(new URL('../../workers/pgnCollection.worker.ts', import.meta.url), { type: 'module' });
      worker.current = parser;
      const fail = (message: string | FileProblem) => {
        if (generation.current !== id || worker.current !== parser) return;
        stop(); setBusy(false); setError(message);
      };
      parser.onerror = event => { event.preventDefault(); fail(t('library.readerStartFailed')); };
      parser.onmessageerror = () => fail(t('library.readerUnreadable'));
      parser.onmessage = (event: MessageEvent<{games?: PackedGame<CollectionGame>[]; notices?: CollectionNotice[]; error?: string; problem?: FileProblem}>) => {
        if (generation.current !== id || worker.current !== parser) return;
        try {
          const data = event.data;
          if (!data || typeof data !== 'object') throw new Error();
          if (typeof data.error === 'string' && data.error) { fail(fileProblemOf(data) ?? data.error); return; }
          if (!Array.isArray(data.games)) throw new Error();
          if (!data.games.length) { fail(t('library.noGamesFound')); return; }
          const parsed = unpackCollectionGames(data.games);
          if (parsed.some(game => !game || !Array.isArray(game.moves) || !isSavedGameMode(game.gameMode))) throw new Error();
          stop(); setBusy(false);
          setGames(parsed); setSelected(new Set(parsed.map((_, index) => index)));
          setNotices(Array.isArray(data.notices) ? data.notices.filter(isNotice) : []);
        } catch { fail(t('library.readerUnreadable')); }
      };
      timeout.current = setTimeout(() => fail(t('library.readerTimeout')), 30_000);
      if (typeof content === 'string') parser.postMessage(content);
      else parser.postMessage(content, [content]);
    } catch (error) {
      if (generation.current !== id) return;
      stop(); setBusy(false); setError(error instanceof Error ? error.message : t('library.fileUnreadable'));
    }
  }
  function clearPreview(restoreLostFocus = false) {
    // The focused button is about to unmount; refocus nearby unless focus moved elsewhere.
    if (previewPanel.current?.contains(document.activeElement) || (restoreLostFocus && document.activeElement === document.body)) fileInput.current?.focus();
    setGames([]); setSelected(new Set()); setQuery(''); setVisibleLimit(PREVIEW_PAGE_SIZE); setNotices([]);
  }
  async function save() {
    if (savingRef.current) return;
    const focused = document.activeElement;
    initiatingControl.current = focused instanceof HTMLElement && previewPanel.current?.contains(focused) ? focused : null;
    const restoreLostFocus = Boolean(initiatingControl.current);
    savingRef.current = true; setSaving(true);
    const request = generation.current;
    // Another tab may hold the lock; cancelling or replacing the file invalidates this action.
    const result = await withLibraryMutation(() => request === generation.current
      ? saveGameCollection(games.filter((_, index) => selected.has(index)), includeDuplicates)
      : { added: 0, duplicates: 0, error: null }, { added: 0, duplicates: 0, error: LIBRARY_LOCK_ERROR });
    savingRef.current = false; setSaving(false);
    onChange();
    if (request !== generation.current) return;
    setError(result.error || '');
    if (!result.error) { setMessage([t('library.importDone', { games: gameCountText(result.added, t) }), result.duplicates ? t('library.importSkipped', { count: result.duplicates }) : ''].filter(Boolean).join(' ')); clearPreview(restoreLostFocus); }
  }

  return <section className="lib-transfer" aria-label={t('library.importLabel')}>
    <details ref={details} data-testid="pgn-collection-import">
      <summary>{t('library.importLabel')}</summary>
      <p>{t('library.importIntro')}</p>
      <label className="lib-backup-file">{t('library.importChoose')}
        <input ref={fileInput} type="file" accept=".pgn,.txt,.cbl,.cbr,text/plain,application/x-chess-pgn"
          onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void read(file); }} />
      </label>
      {busy && <><p role="status">{t('library.importChecking')}</p><button type="button" onFocus={() => { readingCancelFocused.current = true; }} onClick={() => { generation.current++; stop(); fileInput.current?.focus(); setBusy(false); }}>{t('library.importCancelReading')}</button></>}
      {games.length > 0 && <div className="lib-restore-preview" ref={previewPanel}>
        <p><strong className="lib-pgn-filename">{fileName}</strong><br />{t('library.importChecked', { games: gameCountText(games.length, t) })}</p>
        <p>{t('library.importRetained')}</p>
        {notices.map(notice => <p key={notice.code} role="status">{collectionNoticeText(notice, t, locale)}</p>)}
        <label className="lib-pgn-search">{t('library.importFind')}
          <input type="search" value={query} maxLength={MAX_SEARCH_QUERY_LENGTH}
            placeholder={t('library.importFindPlaceholder')}
            aria-keyshortcuts="Escape" title={t('library.escClearsSearch')}
            onKeyDown={event => {
              if (event.key !== 'Escape' || !query || isComposingKey(event.nativeEvent)) return;
              event.preventDefault(); event.stopPropagation(); setQuery(''); setVisibleLimit(PREVIEW_PAGE_SIZE);
            }}
            onChange={event => { setQuery(event.target.value); setVisibleLimit(PREVIEW_PAGE_SIZE); }} />
        </label>
        <p role="status">{[
          matchingGames.length > visibleLimit
            ? t('library.importMatchingShowing', { count: matchingGames.length, total: games.length, visible: visibleLimit })
            : t('library.importMatching', { count: matchingGames.length, total: games.length }),
          t('library.importSelected', { count: selected.size }),
          hiddenSelected > 0 ? t(hiddenSelected === 1 ? 'library.importHiddenOne' : 'library.importHiddenMany', { count: hiddenSelected }) : '',
        ].filter(Boolean).join(' ')}</p>
        <div className="lib-transfer-actions">
          <button type="button" disabled={saving || !matchingGames.length} onClick={() => selectMatches(true)}>{terms.length ? t('library.selectAllMatches') : t('library.selectAll')}</button>
          <button type="button" disabled={saving || !matchingGames.length} onClick={() => selectMatches(false)}>{terms.length ? t('library.deselectMatches') : t('library.selectNone')}</button>
          {terms.length > 0 && hiddenSelected > 0 && matchingGames.length > 0 && <button type="button"
            disabled={saving} onClick={() => setSelected(new Set(matchingGames.map(entry => entry.index)))}>{t('library.selectOnlyMatches')}</button>}
        </div>
        <div className="lib-pgn-games" ref={previewList}>
          {matchingGames.length === 0 && <p>{t('library.importNoMatch')}</p>}
          {matchingGames.slice(0, visibleLimit).map(({ game, index }) => <div key={index} className="lib-pgn-game">
            <label>
            <input type="checkbox" disabled={saving} checked={selected.has(index)} onChange={() => setSelected(previous => {
              const next = new Set(previous); if (next.has(index)) next.delete(index); else next.add(index); return next;
            })} />
            <span><strong>{index + 1}. <SearchText text={`${formatRatedPlayer(game.metadata?.redPlayer, game.metadata?.redRating, t('side.red'))} · ${formatRatedPlayer(game.metadata?.blackPlayer, game.metadata?.blackRating, t('side.black'))}`} terms={terms} /></strong>
              <span><SearchText text={[game.label, game.metadata?.event, game.metadata?.date, game.metadata?.round ? t('library.round', { round: game.metadata.round }) : undefined,
                t(game.moves.length === 1 ? 'library.pliesOne' : 'library.pliesMany', { count: game.moves.length }), resultText(game.result || 'ongoing', t)].filter(Boolean).join(' · ')} terms={terms} /></span>
              <CollectionSearchDetails metadata={game.metadata} terms={terms} /></span>
            </label>
            <button type="button" aria-label={t('library.openGameLabel', { number: index + 1 })}
              onClick={() => { if (!onOpenGame(game)) setError(t('library.importOpenFailed')); }}>
              {t('library.openOnBoard')}
            </button>
          </div>)}
        </div>
        {matchingGames.length > visibleLimit && <button type="button"
          onClick={() => { nextPageFocus.current = visibleLimit; setVisibleLimit(value => value + PREVIEW_PAGE_SIZE); }}>{t('library.showMoreGames', { count: Math.min(PREVIEW_PAGE_SIZE, matchingGames.length - visibleLimit) })}</button>}
        <label><input type="checkbox" disabled={saving} checked={includeDuplicates} onChange={event => setIncludeDuplicates(event.target.checked)} /> {t('library.importDuplicates')}</label>
        <p role="status">{t('library.importPreview', { added: preview.added, duplicates: preview.duplicates })}</p>
        {selected.size > 0 && preview.error && <p role="alert">{preview.error}</p>}
        <div className="lib-transfer-actions">
          <button type="button" disabled={saving || state.mutationBlocked || !selected.size || Boolean(preview.error)} onClick={save}>{t('library.importButton', { games: gameCountText(preview.added, t) })}</button>
          <button type="button" onClick={() => { generation.current++; stop(); clearPreview(); setError(''); }}>{t('library.importCancel')}</button>
        </div>
      </div>}
      {error && <p className="lib-action-error" role="alert">{t('library.nothingSaved', { error: typeof error === 'string' ? error : fileProblemText(error, t, locale) })}</p>}
      {message && <p role="status">{message}</p>}
    </details>
  </section>;
}
