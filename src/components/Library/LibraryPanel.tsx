import { isComposingKey } from '../../utils/keyboard';
import { LibraryPgnImport } from './LibraryPgnImport';
import { LibraryGameMetadata } from './LibraryGameMetadata';
import { SearchText } from '../SearchText';
import { LibraryStudyMatches } from './LibraryStudyMatches';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { rovingIndexForKey, rovingTabStopIndex } from '../../utils/rovingFocus';
import { LibraryTransfer } from './LibraryTransfer';
import { createSavedGameId, type LibraryState, type SavedGame } from '../../utils/gameLibrary';
import type { HistoricalGame } from '../../utils/historicalGames';
import { formatAverageCentipawnLoss, type ReviewSummary } from '../../utils/review';
import { HISTORICAL_GAMES } from '../../utils/historicalGames';
import { formatEvaluationText } from '../../utils/engineEvalReading';
import { matchesSearchTerms, toSearchText, toSearchTerms } from '../../utils/searchTerms';
import { copyToClipboard, downloadTextFile } from '../../utils/gameExport';
import { buildSavedGamePgn } from '../../utils/savedGamePgn';
import { LibraryPgnExport } from './LibraryPgnExport';
import { LibraryGameBoard } from './LibraryGameBoard';
import { savedComputerGame, savedGameMatchup } from './savedGameMatchup';
import { gameModeShortLabel } from '../../utils/gameModes';
import { pgnDownloadFilename } from '../../utils/pgnFilename';
import { savedGameLine } from '../../utils/savedGameLine';
import { IconCheck, IconCopy, IconDownload, IconMore, IconRefresh, IconX } from '../icons';
import './LibraryPanel.css';
import { MAX_SEARCH_QUERY_LENGTH } from '../../utils/searchTerms';
import { evaluationSearchText, savedTreeSearchText } from '../../utils/savedStudySearch';
import { useI18n } from '../../i18n/react';
import type { MessageKey, Translate } from '../../i18n/core';
import { countText, dateLocaleFor, englishTranslate, resultText, reviewCountText, reviewEngineDetail, reviewEngineText } from './libraryText';
import '../../i18n/messages/en/library';

const SAVED_PAGE_SIZE = 100;
type LibraryPrimaryLine = ReturnType<typeof savedGameLine> & { savedPath: 'complete' | 'prefix' | 'variation' };
type SavedSort = 'recent' | 'oldest' | 'accuracy-high' | 'accuracy-low' | 'average-loss-low' | 'red-accuracy-high' | 'black-accuracy-high';

export interface LibraryViewState {
  search: string;
  review: 'all' | 'reviewed' | 'unreviewed';
  result: 'all' | 'red' | 'black' | 'draw' | 'ongoing';
  sort: SavedSort;
  visibleLimit: number;
}

export interface LibrarySearchFocusRequest { source: HTMLElement | null }

const SAVED_SORT_LABELS: Record<SavedSort, MessageKey> = {
  recent: 'library.sortRecent',
  oldest: 'library.sortOldest',
  'accuracy-high': 'library.sortAccuracyHigh',
  'accuracy-low': 'library.sortAccuracyLow',
  'average-loss-low': 'library.sortAverageLossLow',
  'red-accuracy-high': 'library.sortRedAccuracy',
  'black-accuracy-high': 'library.sortBlackAccuracy',
};

interface LibraryPanelProps {
  initialViewState?: LibraryViewState;
  onViewStateChange?: (filters: LibraryViewState) => void;
  searchFocusRequest?: LibrarySearchFocusRequest;
  onSearchFocusHandled?: (request: LibrarySearchFocusRequest) => void;
  savedGames: SavedGame[];
  libraryState: LibraryState;
  onLibraryChange: () => void;
  onLoadSavedGame: (game: SavedGame, moves?: string[], path?: number[]) => boolean;
  onDeleteSavedGame: (id: string) => boolean | Promise<boolean>;
  onRenameSavedGame: (id: string, label: string) => boolean | Promise<boolean>;
  onPracticeSavedGame: (game: SavedGame) => void;
  loadedStudy?: { id: string; canUpdate: boolean; updated: boolean; dropsReview: boolean; update: () => void };
  onLoadHistorical: (game: HistoricalGame) => void;
}

let batchDateFormatter: { locale: string | undefined; formatter: Intl.DateTimeFormat } | undefined;
function getDateFormatter(locale?: string): Intl.DateTimeFormat {
  if (!batchDateFormatter || batchDateFormatter.locale !== locale) {
    batchDateFormatter = {
      locale,
      formatter: new Intl.DateTimeFormat(locale, {
        year: 'numeric', month: 'short', day: 'numeric',
      }),
    };
    // Shared for this synchronous batch only, so later renders pick up locale changes.
    queueMicrotask(() => { batchDateFormatter = undefined; });
  }
  return batchDateFormatter.formatter;
}

function formatDate(ts: number, locale?: string): string {
  return getDateFormatter(locale).format(ts);
}


function makeSavedGamePgnFilename(game: SavedGame) {
  return pgnDownloadFilename(game.label || game.opening, new Date(game.savedAt), 'saved-game');
}

function countStudyLines(nodes: SavedGame['moveTree']): number {
  if (!nodes?.length) return 0;
  return nodes.reduce((sum, node) => {
    const childLines = countStudyLines(node.children);
    return sum + Math.max(1, childLines);
  }, 0);
}

function formatSavedGameMoveCount(game: SavedGame, line: LibraryPrimaryLine, t: Translate = englishTranslate) {
  if (line.savedPath !== 'complete') {
    const params = { count: line.moves.length, ply: game.moves.length };
    if (line.savedPath === 'variation') {
      return t(line.moves.length === 1 ? 'library.moveCountVariationOne' : 'library.moveCountVariationMany', params);
    }
    return t(line.moves.length === 1 ? 'library.moveCountPrefixOne' : 'library.moveCountPrefixMany', params);
  }
  if (game.moves.length > 0) {
    return countText(t, game.moves.length, 'library.movesOne', 'library.movesMany');
  }
  return game.moveTree?.length ? t('library.startPosition') : t('library.movesMany', { count: 0 });
}

function savedReviewScope(game: SavedGame, line: LibraryPrimaryLine, t: Translate = englishTranslate): string | undefined {
  if (!game.review || line.savedPath === 'complete') return undefined;
  if (line.savedPath === 'variation') return t('library.reviewScopeVariation');
  if (!game.moves.length) return t('library.reviewScopeStart');
  return game.moves.length === 1 ? t('library.reviewScopeFirstMove') : t('library.reviewScopeFirstMoves', { count: game.moves.length });
}

function formatSavedStudyLines(game: SavedGame, t: Translate = englishTranslate) {
  const lineCount = countStudyLines(game.moveTree);
  if (lineCount === 0) return null;
  return countText(t, lineCount, 'library.studyLinesOne', 'library.studyLinesMany');
}

function formatLibraryReviewSummary(summary: ReviewSummary, dateLocale?: string, t: Translate = englishTranslate) {
  return [
    t('library.accuracy', { accuracy: summary.accuracy }),
    typeof summary.averageCentipawnLoss === 'number' ? t('library.avgLoss', { loss: formatAverageCentipawnLoss(summary.averageCentipawnLoss) }) : '',
    typeof summary.redAccuracy === 'number' ? t('library.redPercent', { value: summary.redAccuracy }) : '',
    typeof summary.blackAccuracy === 'number' ? t('library.blackPercent', { value: summary.blackAccuracy }) : '',
    reviewCountText(summary.blunderCount, 'library.blundersOne', 'library.blundersMany', t),
    reviewCountText(summary.mistakeCount, 'library.mistakesOne', 'library.mistakesMany', t),
    reviewCountText(summary.inaccuracyCount, 'library.inaccuraciesOne', 'library.inaccuraciesMany', t),
    t('library.engineSummary', { engine: reviewEngineDetail(summary.engine, t) }),
    t('library.reviewedOn', { date: formatDate(summary.reviewedAt, dateLocale) }),
  ].filter(Boolean).join(t('library.listJoin'));
}

function getSavedGameSearchText(game: SavedGame, line: LibraryPrimaryLine, studyLineLabel: string | null, dateLocale?: string, t: Translate = englishTranslate) {
  const summary = game.review?.summary;
  const annotations = game.review?.annotations ?? [];

  const parts = [
    game.label,
    game.rootComment,
    ...Object.values(game.metadata ?? {}),
    game.opening,
    game.gameMode,
    gameModeShortLabel(game.gameMode, t),
    savedGameMatchup(game, t),
    resultText(line.result ?? 'ongoing', t),
    formatDate(game.savedAt, dateLocale),
    game.modifiedAt ? formatDate(game.modifiedAt, dateLocale) : undefined,
    formatSavedGameMoveCount(game, line, t),
    studyLineLabel,
    savedReviewScope(game, line, t),
    game.startFen,
    game.moves.join(' '),
    savedTreeSearchText(game.moveTree),
    typeof game.finalEval === 'number'
      ? `${evaluationSearchText(game.finalEval, game.finalEvalKind)} final saved position`
      : '',
    summary ? formatLibraryReviewSummary(summary, dateLocale, t) : '',
    summary?.lineSignature,
    summary ? reviewEngineText(summary.engine, t) : '',
    ...(summary?.keyMoments ?? []).flatMap((moment) => [
      moment.side,
      moment.quality,
      moment.playedMove,
      moment.bestMove,
      moment.note,
      `${moment.swing}cp swing`,
    ]),
    ...annotations.flatMap((annotation) => [
      annotation.bestMove,
      annotation.quality,
      annotation.reviewNote,
      evaluationSearchText(annotation.evalScore, annotation.evalScoreKind),
      typeof annotation.swing === 'number' ? `${annotation.swing}cp swing` : '',
    ]),
  ];

  return parts
    .filter((part): part is string => typeof part === 'string' && part.length > 0)
    .join(' ')
    .toLowerCase();
}

function compareDefinedNumbers(
  left: number | undefined,
  right: number | undefined,
  direction: 'asc' | 'desc'
) {
  const leftMissing = typeof left !== 'number';
  const rightMissing = typeof right !== 'number';
  if (leftMissing && rightMissing) return 0;
  if (leftMissing) return 1;
  if (rightMissing) return -1;
  return direction === 'asc' ? left - right : right - left;
}

function compareSavedGames(left: SavedGame, right: SavedGame, sort: SavedSort) {
  const recentTieBreak = (right.modifiedAt ?? right.savedAt) - (left.modifiedAt ?? left.savedAt);
  switch (sort) {
    case 'oldest':
      return left.savedAt - right.savedAt;
    case 'accuracy-high':
      return compareDefinedNumbers(left.review?.summary.accuracy, right.review?.summary.accuracy, 'desc') || recentTieBreak;
    case 'accuracy-low':
      return compareDefinedNumbers(left.review?.summary.accuracy, right.review?.summary.accuracy, 'asc') || recentTieBreak;
    case 'average-loss-low':
      return compareDefinedNumbers(left.review?.summary.averageCentipawnLoss, right.review?.summary.averageCentipawnLoss, 'asc') || recentTieBreak;
    case 'red-accuracy-high':
      return compareDefinedNumbers(left.review?.summary.redAccuracy, right.review?.summary.redAccuracy, 'desc') || recentTieBreak;
    case 'black-accuracy-high':
      return compareDefinedNumbers(left.review?.summary.blackAccuracy, right.review?.summary.blackAccuracy, 'desc') || recentTieBreak;
    case 'recent':
    default:
      return recentTieBreak;
  }
}

export function LibraryPanel({
  initialViewState,
  onViewStateChange,
  searchFocusRequest,
  onSearchFocusHandled,
  savedGames,
  libraryState,
  onLibraryChange,
  onLoadSavedGame,
  onDeleteSavedGame,
  onRenameSavedGame,
  onPracticeSavedGame,
  loadedStudy,
  onLoadHistorical,
}: LibraryPanelProps) {
  const { t, locale } = useI18n();
  const dateLocale = dateLocaleFor(locale);
  const [search, setSearch] = useState(initialViewState?.search ?? '');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadedId, setDownloadedId] = useState<string | null>(null);
  const [failedActionId, setFailedActionId] = useState<string | null>(null);
  const [actionError, setActionErrorState] = useState<string | null>(null);
  const actionFeedbackVersion = useRef(0);
  const setActionError = useCallback((message: string | null) => {
    // A prior clipboard reply must not erase feedback from a later action.
    actionFeedbackVersion.current++;
    setActionErrorState(message);
  }, []);
  const [savedVisibleLimit, setSavedVisibleLimit] = useState(initialViewState?.visibleLimit ?? SAVED_PAGE_SIZE);
  /**
   * Roving tab stop over the saved-game list: one card holds the stop; Up/Down move to the
   * same button on the neighbouring card, Home/End to the ends.
   */
  const [rovingSavedIndex, setRovingSavedIndex] = useState<number | null>(null);
  const savedListRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const toolsRef = useRef<HTMLDetailsElement>(null);
  // Opened, never closed: a finished repair leaves its message and focus in view.
  useLayoutEffect(() => {
    if (libraryState.mutationBlocked && toolsRef.current) toolsRef.current.open = true;
  }, [libraryState.mutationBlocked]);
  useEffect(() => {
    if (!searchFocusRequest) return;
    const timer = window.setTimeout(() => {
      const active = document.activeElement;
      const input = searchRef.current;
      if (!document.querySelector('[role="dialog"][aria-modal="true"]')
          && (active === document.body || active === searchFocusRequest.source || active === input)) {
        input?.focus(); input?.select();
      }
      onSearchFocusHandled?.(searchFocusRequest);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [searchFocusRequest, onSearchFocusHandled]);
  const pendingFocusRef = useRef<{ id: string; index: number; selector: string } | null>(null);
  const copiedToastTimerRef = useRef<number | null>(null);
  const downloadedToastTimerRef = useRef<number | null>(null);
  const navigationFrameRef = useRef<number | null>(null);
  const [reviewFilter, setReviewFilter] = useState<LibraryViewState['review']>(initialViewState?.review ?? 'all');
  const [resultFilter, setResultFilter] = useState<LibraryViewState['result']>(initialViewState?.result ?? 'all');
  const [savedSort, setSavedSort] = useState<SavedSort>(initialViewState?.sort ?? 'recent');

  useEffect(() => {
    onViewStateChange?.({ search, review: reviewFilter, result: resultFilter, sort: savedSort, visibleLimit: savedVisibleLimit });
  }, [search, reviewFilter, resultFilter, savedSort, savedVisibleLimit, onViewStateChange]);

  useEffect(() => {
    const feedback = actionFeedbackVersion;
    return () => {
      feedback.current++;
      if (copiedToastTimerRef.current !== null) {
        window.clearTimeout(copiedToastTimerRef.current);
      }
      if (downloadedToastTimerRef.current !== null) {
        window.clearTimeout(downloadedToastTimerRef.current);
      }
      if (navigationFrameRef.current !== null) cancelAnimationFrame(navigationFrameRef.current);
    };
  }, []);

  const searchTerms = useMemo(() => toSearchTerms(search), [search]);
  const q = searchTerms.join(' ');
  const pageFilterKey = JSON.stringify([q, reviewFilter, resultFilter, savedSort]);
  const previousPageFilter = useRef(pageFilterKey);

  useEffect(() => {
    // Keep revealed pages across remounts; a new query, filter or sort starts at page one.
    if (previousPageFilter.current === pageFilterKey) return;
    previousPageFilter.current = pageFilterKey;
    setSavedVisibleLimit(SAVED_PAGE_SIZE);
  }, [pageFilterKey]);

  const filteredHistorical = useMemo(() => HISTORICAL_GAMES.filter((g) => {
    if (reviewFilter === 'reviewed') return false;
    if (resultFilter !== 'all' && g.result !== resultFilter) return false;
    return matchesSearchTerms(
      toSearchText([g.redPlayer, g.blackPlayer, g.event, g.date, g.opening]),
      searchTerms,
    );
  }), [searchTerms, resultFilter, reviewFilter]);

  // Search follows the displayed date format (the host default in English) and language.
  const dateFormatKey = JSON.stringify(getDateFormatter(dateLocale).resolvedOptions());
  const savedSearchText = useMemo(() => {
    // Keyed by format and language so a locale, calendar or time-zone change invalidates search text.
    return { dateFormatKey, t, entries: new WeakMap<SavedGame, string>() };
  }, [dateFormatKey, t]);
  // Shared by cards and search; record replacement or a new language invalidates it.
  const savedStudyLineLabels = useMemo(() => ({ t, labels: new WeakMap<SavedGame, string | null>() }), [t]);
  const getSavedStudyLineLabel = useCallback((game: SavedGame) => {
    let label = savedStudyLineLabels.labels.get(game);
    if (label === undefined) {
      label = formatSavedStudyLines(game, savedStudyLineLabels.t);
      savedStudyLineLabels.labels.set(game, label);
    }
    return label;
  }, [savedStudyLineLabels]);
  // Resolve primary lines once per immutable record, not per keystroke.
  const savedPrimaryLines = useMemo(() => new WeakMap<SavedGame, LibraryPrimaryLine>(), []);
  const getSavedPrimaryLine = useCallback((game: SavedGame) => {
    let line = savedPrimaryLines.get(game);
    if (!line) {
      const primary = savedGameLine(game);
      const prefixMatches = game.moves.every((move, i) => move === primary.moves[i])
        && (!game.mainLinePinned || !game.moveTreePath?.some(index => index !== 0));
      const savedPath = !prefixMatches ? 'variation' : game.moves.length === primary.moves.length ? 'complete' : 'prefix';
      line = { ...primary, savedPath };
      savedPrimaryLines.set(game, line);
    }
    return line;
  }, [savedPrimaryLines]);
  const [preparedSearch, setPreparedSearch] = useState<{ entries: WeakMap<SavedGame, string> } | null>(null);
  useEffect(() => {
    const pending = savedGames.filter(game => !savedSearchText.entries.has(game));
    if (!pending.length) return;
    let cursor = 0;
    let timer: ReturnType<typeof setTimeout>;
    const prepare = () => {
      const started = performance.now();
      do {
        const game = pending[cursor++];
        savedSearchText.entries.set(game, getSavedGameSearchText(game, getSavedPrimaryLine(game), getSavedStudyLineLabel(game), dateLocale, savedSearchText.t));
      } while (cursor < pending.length && performance.now() - started < 4);
      if (cursor < pending.length) timer = setTimeout(prepare, 0);
      else setPreparedSearch({ entries: savedSearchText.entries });
    };
    timer = setTimeout(prepare, 0);
    return () => clearTimeout(timer);
  }, [savedGames, savedSearchText, getSavedPrimaryLine, getSavedStudyLineLabel, dateLocale]);
  const preparingSearch = searchTerms.length > 0 && savedGames.some(game => !savedSearchText.entries.has(game));
  const filteredSaved = useMemo(() => savedGames
    .filter((g) => {
      const isReviewed = Boolean(g.review);
      if (reviewFilter === 'reviewed' && !isReviewed) return false;
      if (reviewFilter === 'unreviewed' && isReviewed) return false;
      if (resultFilter !== 'all' && (getSavedPrimaryLine(g).result ?? 'ongoing') !== resultFilter) return false;
      if (searchTerms.length === 0) return true;
      const text = preparedSearch?.entries === savedSearchText.entries ? preparedSearch.entries.get(g) : undefined;
      return text !== undefined && matchesSearchTerms(text, searchTerms);
    })
    .sort((left, right) => compareSavedGames(left, right, savedSort)), [searchTerms, resultFilter, reviewFilter, savedGames, savedSort, savedSearchText, getSavedPrimaryLine, preparedSearch]);
  const reviewInsight = useMemo(() => {
    const reviewed = filteredSaved
      .map((game) => game.review?.summary)
      .filter((summary): summary is ReviewSummary => Boolean(summary));
    if (reviewed.length === 0) return null;

    const accuracy = Math.round(
      reviewed.reduce((sum, summary) => sum + summary.accuracy, 0) / reviewed.length
    );
    const lossSummaries = reviewed.filter((summary) => typeof summary.averageCentipawnLoss === 'number');
    const averageCentipawnLoss = lossSummaries.length > 0
      ? Math.round(
        lossSummaries.reduce((sum, summary) => sum + (summary.averageCentipawnLoss ?? 0), 0) / lossSummaries.length
      )
      : undefined;

    return {
      reviewedCount: reviewed.length,
      accuracy,
      averageCentipawnLoss,
    };
  }, [filteredSaved]);
  const visibleSaved = filteredSaved.slice(0, savedVisibleLimit);
  // Restore focus after explicit edits (same game, its neighbour, then search); storage
  // events never move focus.
  useLayoutEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    pendingFocusRef.current = null;
    const cards = Array.from(savedListRef.current?.querySelectorAll<HTMLElement>('.lib-card[data-game-id]') ?? []);
    const sameCard = cards.find(card => card.dataset.gameId === pending.id);
    const neighbor = cards[Math.max(0, Math.min(pending.index, cards.length - 1))];
    const target = sameCard?.querySelector<HTMLElement>(pending.selector)
      ?? neighbor?.querySelector<HTMLElement>('[data-testid^="load-saved-"]')
      ?? searchRef.current;
    target?.focus();
  });
  const restoreActionFocus = (id: string, selector: string) => {
    pendingFocusRef.current = { id, index: visibleSaved.findIndex(game => game.id === id), selector };
  };
  const savedStopIndex = rovingTabStopIndex(visibleSaved.length, rovingSavedIndex, 0);
  const handleSavedListKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isComposingKey(event.nativeEvent)) return;
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    const target = event.target;
    if (!(target instanceof HTMLElement) || target instanceof HTMLInputElement) return;
    const card = target.closest<HTMLElement>('.lib-card[data-card-index]');
    if (!card) return;
    const from = Number(card.dataset.cardIndex);
    const key = event.key === 'ArrowUp' ? 'ArrowLeft' : event.key === 'ArrowDown' ? 'ArrowRight' : event.key;
    const next = rovingIndexForKey(key, visibleSaved.length, from);
    if (next === null || next === from) { event.preventDefault(); return; }
    event.preventDefault();
    const cards = savedListRef.current?.querySelectorAll<HTMLElement>('.lib-card[data-card-index]');
    const nextCard = cards?.[next];
    if (!nextCard) return;
    // Button positions vary per card; match the action, else fall back to Load.
    const action = target.closest<HTMLButtonElement>('button')?.dataset.libraryAction;
    const buttons = [...nextCard.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const matching = action ? buttons.find(button => button.dataset.libraryAction === action) : undefined;
    const load = buttons.find(button => button.dataset.libraryAction === 'load');
    const destination = matching ?? load ?? buttons[0];
    destination?.focus({ preventScroll: true });
    if (navigationFrameRef.current !== null) cancelAnimationFrame(navigationFrameRef.current);
    navigationFrameRef.current = requestAnimationFrame(() => {
      navigationFrameRef.current = null;
      if (destination === document.activeElement) destination?.scrollIntoView({ block: 'center' });
    });
    setRovingSavedIndex(next);
  }, [visibleSaved.length]);
  const savedGameSummaryLabel = countText(t, filteredSaved.length, 'library.savedGamesOne', 'library.savedGamesMany');
  const classicGameSummaryLabel = countText(t, filteredHistorical.length, 'library.classicOpeningsOne', 'library.classicOpeningsMany');
  // The bundled set may be empty (see historicalGames.ts); then the section is not drawn.
  const hasBundledClassics = HISTORICAL_GAMES.length > 0;
  const reviewedGameSummaryLabel = reviewInsight
    ? countText(t, reviewInsight.reviewedCount, 'library.reviewedGamesOne', 'library.reviewedGamesMany') : '';
  const savedSortLabel = t(SAVED_SORT_LABELS[savedSort]);
  const sentence = (text: string) => t('library.sentence', { text });
  const reviewInsightLabel = reviewInsight
    ? [
      reviewedGameSummaryLabel,
      t('library.averageAccuracy', { accuracy: reviewInsight.accuracy }),
      typeof reviewInsight.averageCentipawnLoss === 'number'
        ? t('library.averageLoss', { loss: formatAverageCentipawnLoss(reviewInsight.averageCentipawnLoss) })
        : '',
    ].filter(Boolean).join(t('library.listJoin'))
    : '';

  const startEdit = (game: SavedGame) => {
    setPendingDeleteId(null);
    setActionError(null);
    setFailedActionId(null);
    setOpenMenuId(null);
    setEditingId(game.id);
    setEditLabel(game.label ?? '');
  };

  const mutationPendingRef = useRef(false);
  const commitEdit = async (id: string) => {
    if (mutationPendingRef.current) return;
    mutationPendingRef.current = true;
    const ok = await onRenameSavedGame(id, editLabel.trim());
    mutationPendingRef.current = false;
    if (!ok) {
      setActionError(t('library.renameFailed'));
      return;
    }
    setActionError(null);
    setFailedActionId(null);
    restoreActionFocus(id, '[data-library-action="load"]');
    setEditingId(null);
  };

  const cancelEdit = (id: string) => {
    setActionError(null);
    setFailedActionId(null);
    restoreActionFocus(id, '[data-library-action="load"]');
    setEditingId(null);
  };

  const confirmDelete = async (id: string) => {
    if (mutationPendingRef.current) return;
    mutationPendingRef.current = true;
    const ok = await onDeleteSavedGame(id);
    mutationPendingRef.current = false;
    if (!ok) {
      setActionError(t('library.deleteFailed'));
      return;
    }
    setActionError(null);
    setFailedActionId(null);
    restoreActionFocus(id, '[data-testid^="load-saved-"]');
    setPendingDeleteId(null);
  };

  const copySavedGamePgn = async (game: SavedGame) => {
    const request = ++actionFeedbackVersion.current;
    setCopiedId(current => current === game.id ? null : current);
    const pgn = buildSavedGamePgn(game);
    if (pgn === null) {
      setFailedActionId(`copy-${game.id}`);
      setActionError(t('library.pgnPathError'));
      return;
    }
    const ok = await copyToClipboard(pgn);
    if (request !== actionFeedbackVersion.current) return;
    if (!ok) {
      setFailedActionId(`copy-${game.id}`);
      setActionError(t('library.copyFailed'));
      return;
    }

    setActionError(null);
    setFailedActionId(null);
    if (copiedToastTimerRef.current !== null) {
      window.clearTimeout(copiedToastTimerRef.current);
    }
    setCopiedId(game.id);
    copiedToastTimerRef.current = window.setTimeout(() => {
      copiedToastTimerRef.current = null;
      setCopiedId(null);
    }, 1800);
  };

  const downloadSavedGamePgn = (game: SavedGame) => {
    actionFeedbackVersion.current++;
    setDownloadedId(current => current === game.id ? null : current);
    const pgn = buildSavedGamePgn(game);
    if (pgn === null) {
      setFailedActionId(`download-${game.id}`);
      setActionError(t('library.pgnPathError'));
      return;
    }
    const ok = downloadTextFile(
      makeSavedGamePgnFilename(game),
      pgn,
      'application/x-chess-pgn;charset=utf-8'
    );
    if (!ok) {
      setFailedActionId(`download-${game.id}`);
      setActionError(t('library.downloadPgnFailed'));
      return;
    }

    setActionError(null);
    setFailedActionId(null);
    if (downloadedToastTimerRef.current !== null) {
      window.clearTimeout(downloadedToastTimerRef.current);
    }
    setDownloadedId(game.id);
    downloadedToastTimerRef.current = window.setTimeout(() => {
      downloadedToastTimerRef.current = null;
      setDownloadedId(null);
    }, 1800);
  };

  const loadSavedGame = (game: SavedGame, moves?: string[], path?: number[]) => {
    const ok = onLoadSavedGame(game, moves, path);
    if (!ok) {
      setFailedActionId(`load-${game.id}`);
      setActionError(t('library.loadFailed'));
      return;
    }

    setActionError(null);
    setFailedActionId(null);
  };

  return (
    <div className="lib-panel">
      <div className="lib-search-wrap">
        <input
          className="lib-search"
          ref={searchRef}
          type="search"
          placeholder={t('library.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={event => {
            if (event.key !== 'Escape' || !search || isComposingKey(event.nativeEvent)) return;
            event.preventDefault(); event.stopPropagation(); setSearch('');
          }}
          aria-label={t('library.searchLabel')}
          aria-keyshortcuts="Escape"
          title={t('library.escClearsSearch')}
          // Matching truncates past this anyway; stopping it at the input
          // keeps a pasted record out of React state as well.
          maxLength={MAX_SEARCH_QUERY_LENGTH}
        />
        {search && <button type="button" className="chip-btn lib-search-clear"
          aria-label={t('library.clearSearchLabel')} title={t('library.clearSearch')}
          onClick={() => { setSearch(''); searchRef.current?.focus(); }}>
          <IconX width="1rem" height="1rem" />
        </button>}
      </div>
      <div className="lib-filter-row">
        <select
          className="lib-filter-select app-select"
          value={reviewFilter}
          onChange={(e) => setReviewFilter(e.target.value as typeof reviewFilter)}
          aria-label={t('library.filterReview')}
        >
          <option value="all">{t('library.allReviews')}</option>
          <option value="reviewed">{t('library.reviewed')}</option>
          <option value="unreviewed">{t('library.unreviewed')}</option>
        </select>
        <select
          className="lib-filter-select app-select"
          value={resultFilter}
          onChange={(e) => setResultFilter(e.target.value as typeof resultFilter)}
          aria-label={t('library.filterResult')}
        >
          <option value="all">{t('library.allResults')}</option>
          <option value="red">{t('library.resultRed')}</option>
          <option value="black">{t('library.resultBlack')}</option>
          <option value="draw">{t('library.resultDraw')}</option>
          <option value="ongoing">{t('library.resultOngoing')}</option>
        </select>
        <select
          className="lib-filter-select app-select"
          value={savedSort}
          onChange={(e) => setSavedSort(e.target.value as SavedSort)}
          aria-label={t('library.sortLabel')}
        >
          <option value="recent">{t(SAVED_SORT_LABELS.recent)}</option>
          <option value="oldest">{t(SAVED_SORT_LABELS.oldest)}</option>
          <option value="accuracy-high">{t(SAVED_SORT_LABELS['accuracy-high'])}</option>
          <option value="accuracy-low">{t(SAVED_SORT_LABELS['accuracy-low'])}</option>
          <option value="average-loss-low">{t(SAVED_SORT_LABELS['average-loss-low'])}</option>
          <option value="red-accuracy-high">{t(SAVED_SORT_LABELS['red-accuracy-high'])}</option>
          <option value="black-accuracy-high">{t(SAVED_SORT_LABELS['black-accuracy-high'])}</option>
        </select>
      </div>
      <div
        className="lib-summary-row"
        aria-label={[
          sentence(savedGameSummaryLabel),
          hasBundledClassics ? sentence(classicGameSummaryLabel) : '',
          reviewInsightLabel ? sentence(reviewInsightLabel) : '',
          t('library.sortedBy', { sort: savedSortLabel }),
        ].filter(Boolean).join(' ')}
      >
        <span className="lib-summary-pill">
          <strong>{filteredSaved.length}</strong> {t('library.pillSaved')}
        </span>
        {hasBundledClassics ? (
          <span className="lib-summary-pill" data-testid="library-classics-count">
            <strong>{filteredHistorical.length}</strong> {t('library.pillClassics')}
          </span>
        ) : null}
        {reviewInsight ? (
          <>
            <span
              className="lib-summary-pill"
              aria-label={reviewedGameSummaryLabel}
            >
              <strong>{reviewInsight.reviewedCount}</strong> {t('library.pillReviewed')}
            </span>
            <span
              className="lib-summary-pill"
              aria-label={t('library.averageAccuracyLabel', { accuracy: reviewInsight.accuracy })}
            >
              <strong>{reviewInsight.accuracy}%</strong> {t('library.pillAverage')}
            </span>
            {typeof reviewInsight.averageCentipawnLoss === 'number' ? (
              <span
                className="lib-summary-pill"
                aria-label={t('library.averageLossLabel', { loss: formatAverageCentipawnLoss(reviewInsight.averageCentipawnLoss) })}
              >
                <strong>{formatAverageCentipawnLoss(reviewInsight.averageCentipawnLoss)}</strong> {t('library.pillLoss')}
              </span>
            ) : null}
          </>
        ) : null}
        {(q || reviewFilter !== 'all' || resultFilter !== 'all' || savedSort !== 'recent') ? (
          <button
            type="button"
            className="lib-clear-filters"
            /* No aria-label, so the accessible name keeps the visible text (WCAG 2.5.3). */
            title={t('library.resetTitle')}
            onClick={() => {
              setSearch('');
              setReviewFilter('all');
              setResultFilter('all');
              setSavedSort('recent');
              searchRef.current?.focus();
            }}
          >
            {t('library.reset')}
          </button>
        ) : null}
      </div>
      <p className="sr-only" role="status" aria-atomic="true" data-testid="library-search-status">
        {preparingSearch ? t('library.preparingSearch') : [
          sentence(savedGameSummaryLabel),
          filteredSaved.length > visibleSaved.length ? t('library.showingFirst', { count: visibleSaved.length }) : '',
          hasBundledClassics ? sentence(classicGameSummaryLabel) : '',
        ].filter(Boolean).join(' ')}
      </p>
      {actionError ? (
        <div className="lib-action-error" role="alert" data-testid="library-action-error">
          {actionError}
        </div>
      ) : null}

      {/* My Games */}
      <div className="lib-games-head">
        <div className="lib-section-header">{t('library.myGames')}</div>
        <details className="lib-tools" data-testid="library-tools" ref={toolsRef}>
          <summary>{t('library.tools')}</summary>
          <LibraryPgnImport state={libraryState} onChange={onLibraryChange}
            onOpenGame={game => onLoadSavedGame({ ...game, id: `pgn-preview-${createSavedGameId()}`, savedAt: Date.now() })} />
          {savedGames.length > 0 && <LibraryPgnExport games={filteredSaved} preparing={preparingSearch} />}
          <LibraryTransfer state={libraryState} onChange={onLibraryChange} />
        </details>
      </div>
      {preparingSearch && <p>{t('library.preparingSearch')}</p>}
      <div className="lib-list" data-testid="saved-game-list" ref={savedListRef} onKeyDown={handleSavedListKeyDown}>
        {filteredSaved.length === 0 && !preparingSearch ? (
          <p className="lib-empty">
            {/* Phones have no Save button, so name where games come from. */}
            {savedGames.length === 0
              ? t('library.emptyLibrary')
              : t('library.noMatches')}
          </p>
        ) : (
          visibleSaved.map((game, cardIndex) => {
            const savedTabIndex = cardIndex === savedStopIndex ? 0 : -1;
            const studyLineLabel = getSavedStudyLineLabel(game);
            const primaryLine = getSavedPrimaryLine(game);
            const primaryResult = primaryLine.result ?? 'ongoing';
            const matchup = savedGameMatchup(game, t);
            const savedGameLabel = game.label || matchup || t('library.untitledSavedGame', { date: formatDate(game.savedAt, dateLocale) });
            const menuOpen = openMenuId === game.id;
            const reviewScope = savedReviewScope(game, primaryLine, t);
            const reviewSummaryLabel = game.review
              ? [reviewScope, formatLibraryReviewSummary(game.review.summary, dateLocale, t)].filter(Boolean).join(t('library.listJoin')) : '';
            const blunderLabel = game.review ? reviewCountText(game.review.summary.blunderCount, 'library.blundersOne', 'library.blundersMany', t) : '';
            const mistakeLabel = game.review ? reviewCountText(game.review.summary.mistakeCount, 'library.mistakesOne', 'library.mistakesMany', t) : '';
            const inaccuracyLabel = game.review ? reviewCountText(game.review.summary.inaccuracyCount, 'library.inaccuraciesOne', 'library.inaccuraciesMany', t) : '';
            const averageLossLabel = typeof game.review?.summary.averageCentipawnLoss === 'number'
              ? t('library.averageLossCard', { loss: formatAverageCentipawnLoss(game.review.summary.averageCentipawnLoss) })
              : '';
            const reviewEngineLabel = game.review ? reviewEngineText(game.review.summary.engine, t) : '';
            const reviewEngineDescription = game.review ? reviewEngineDetail(game.review.summary.engine, t) : '';
            const reviewSideAccuracy = game.review ? [
              { key: 'red', value: game.review.summary.redAccuracy, label: 'library.redReviewAccuracy', short: 'library.redPercent' },
              { key: 'black', value: game.review.summary.blackAccuracy, label: 'library.blackReviewAccuracy', short: 'library.blackPercent' },
            ].filter((item): item is { key: 'red' | 'black'; value: number; label: MessageKey; short: MessageKey } => typeof item.value === 'number') : [];
            return (
              <div
                key={game.id}
                className="lib-card"
                data-card-index={cardIndex}
                data-game-id={game.id}
                onFocusCapture={() => setRovingSavedIndex(cardIndex)}
              >
              <LibraryGameBoard game={game} />
              <div className="lib-card-title">
                {editingId === game.id ? (
                  <form
                    className="lib-rename-form"
                    onSubmit={(e) => { e.preventDefault(); commitEdit(game.id); }}
                    onKeyDown={event => {
                      if (!isComposingKey(event.nativeEvent) && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancelEdit(game.id); }
                    }}
                    data-testid={`rename-form-saved-${game.id}`}
                    aria-label={t('library.rename', { name: savedGameLabel })}
                  >
                    <input
                      autoFocus
                      className="lib-rename-input"
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      placeholder={t('library.renamePlaceholder')}
                      aria-label={t('library.rename', { name: savedGameLabel })}
                    />
                    <button
                      tabIndex={savedTabIndex}
                      type="submit"
                      className="chip-btn"
                      aria-label={t('library.saveRenameLabel', { name: savedGameLabel })}
                      title={t('library.saveRenameLabel', { name: savedGameLabel })}
                      data-testid={`save-rename-saved-${game.id}`}
                      data-library-action="save-rename"
                    >
                      {t('library.save')}
                    </button>
                    <button
                      tabIndex={savedTabIndex}
                      type="button"
                      className="chip-btn"
                      onClick={() => cancelEdit(game.id)}
                      aria-label={t('library.cancelRenameLabel', { name: savedGameLabel })}
                      title={t('library.cancelRenameLabel', { name: savedGameLabel })}
                      data-testid={`cancel-rename-saved-${game.id}`}
                      data-library-action="cancel-rename"
                    >
                      {t('library.cancel')}
                    </button>
                  </form>
                ) : (
                  <button
                    tabIndex={savedTabIndex}
                    type="button"
                    className={`lib-game-name-button ${failedActionId === `load-${game.id}` ? 'lib-game-name-failed' : ''}`}
                    data-library-action="load"
                    data-testid={`load-saved-${game.id}`}
                    onClick={() => loadSavedGame(game)}
                    aria-label={t('library.loadLabel', { name: savedGameLabel })}
                  >
                    <SearchText text={savedGameLabel} terms={searchTerms} maxMatchesPerTerm={8} />
                  </button>
                )}
                <button
                  tabIndex={savedTabIndex}
                  type="button"
                  className="chip-btn lib-card-menu"
                  onClick={() => { setPendingDeleteId(null); setOpenMenuId(menuOpen ? null : game.id); }}
                  aria-expanded={menuOpen}
                  aria-label={t('library.moreLabel', { name: savedGameLabel })}
                  title={t('library.moreLabel', { name: savedGameLabel })}
                  data-testid={`saved-menu-${game.id}`}
                  data-library-action="menu"
                ><IconMore /></button>
                {menuOpen && <div className="lib-card-actions lib-card-actions--inline" role="group"
                  aria-label={t('library.moreLabel', { name: savedGameLabel })}
                  onKeyDown={event => {
                    if (event.key !== 'Escape' || isComposingKey(event.nativeEvent)) return;
                    event.preventDefault(); event.stopPropagation();
                    restoreActionFocus(game.id, '[data-library-action="menu"]');
                    setPendingDeleteId(null); setOpenMenuId(null);
                  }}>
                  <button
                    tabIndex={savedTabIndex}
                    type="button"
                    className={`chip-btn ${copiedId === game.id ? 'chip-btn-primary' : ''} ${failedActionId === `copy-${game.id}` ? 'chip-btn-warning' : ''}`}
                    onClick={() => copySavedGamePgn(game)}
                    title={t('library.copyPgnLabel', { name: savedGameLabel })}
                    aria-label={t(copiedId === game.id ? 'library.copiedPgnLabel' : 'library.copyPgnLabel', { name: savedGameLabel })}
                    data-testid={`copy-pgn-saved-${game.id}`}
                    data-library-action="copy-pgn"
                  >
                    {copiedId === game.id ? <><IconCheck /> {t('library.copied')}</> : <><IconCopy /> {t('library.copyPgn')}</>}
                  </button>
                  <button
                    tabIndex={savedTabIndex}
                    type="button"
                    className={`chip-btn ${downloadedId === game.id ? 'chip-btn-primary' : ''} ${failedActionId === `download-${game.id}` ? 'chip-btn-warning' : ''}`}
                    onClick={() => downloadSavedGamePgn(game)}
                    title={t('library.downloadPgnTitle', { name: savedGameLabel })}
                    aria-label={t(downloadedId === game.id ? 'library.savedPgnLabel' : 'library.downloadPgnLabel', { name: savedGameLabel })}
                    data-testid={`download-pgn-saved-${game.id}`}
                    data-library-action="download-pgn"
                  >
                    {downloadedId === game.id ? <><IconCheck /> {t('library.savedFile')}</> : <><IconDownload /> {t('library.downloadPgn')}</>}
                  </button>
                  {(game.moves.length > 0 || Boolean(game.moveTree?.length)) && <button
                    tabIndex={savedTabIndex}
                    type="button"
                    className="chip-btn"
                    onClick={() => onPracticeSavedGame(game)}
                    aria-label={t('library.practiceLabel', { name: savedGameLabel })}
                    data-testid={`practice-saved-${game.id}`}
                    data-library-action="practice"
                  >{t('library.practice')}</button>}
                  <button
                    tabIndex={savedTabIndex}
                    type="button"
                    className="chip-btn"
                    onClick={() => startEdit(game)}
                    aria-label={t('library.rename', { name: savedGameLabel })}
                    data-testid={`rename-saved-${game.id}`}
                    data-library-action="rename"
                  >{t('library.renameAction')}</button>
                  {pendingDeleteId === game.id ? (
                    <>
                      <button
                        tabIndex={savedTabIndex}
                        type="button"
                        className="chip-btn chip-btn-danger chip-btn-danger-armed"
                        onClick={() => confirmDelete(game.id)}
                        data-testid={`confirm-delete-saved-${game.id}`}
                        data-library-action="confirm-delete"
                        aria-label={t('library.confirmDeleteLabel', { name: savedGameLabel })}
                        title={t('library.confirmDeleteLabel', { name: savedGameLabel })}
                      >
                        {t('library.delete')}
                      </button>
                      <button
                        tabIndex={savedTabIndex}
                        type="button"
                        className="chip-btn"
                        onClick={() => {
                          setActionError(null); setFailedActionId(null);
                          restoreActionFocus(game.id, '[data-testid^="delete-saved-"]');
                          setPendingDeleteId(null);
                        }}
                        aria-label={t('library.cancelDeleteLabel', { name: savedGameLabel })}
                        title={t('library.cancelDeleteLabel', { name: savedGameLabel })}
                        data-testid={`cancel-delete-saved-${game.id}`}
                        data-library-action="cancel-delete"
                      >
                        {t('library.cancel')}
                      </button>
                    </>
                  ) : (
                    <button
                      tabIndex={savedTabIndex}
                      type="button"
                      className="chip-btn chip-btn-danger"
                      onClick={() => {
                        setEditingId(null);
                        setActionError(null);
                        setFailedActionId(null);
                        restoreActionFocus(game.id, '[data-testid^="confirm-delete-saved-"]');
                        setPendingDeleteId(game.id);
                      }}
                      title={t('library.deleteLabel', { name: savedGameLabel })}
                      aria-label={t('library.deleteLabel', { name: savedGameLabel })}
                      data-testid={`delete-saved-${game.id}`}
                      data-library-action="delete"
                    >
                      <IconX /> {t('library.delete')}
                    </button>
                  )}
                </div>}
              </div>
              {loadedStudy?.id === game.id && <div className="lib-open-study">
                <span>{t('library.openStudy')}</span>
                {loadedStudy.dropsReview && <span>{t('library.reviewDropped')}</span>}
                <button type="button" className="chip-btn" tabIndex={savedTabIndex}
                  disabled={!loadedStudy.canUpdate || libraryState.mutationBlocked}
                  onClick={loadedStudy.update} data-testid={`update-saved-${game.id}`}
                  data-library-action="update"
                  aria-label={t('library.updateLabel', { name: savedGameLabel })}
                  title={t('library.updateTitle')}>
                  {loadedStudy.updated ? t('library.updated') : t('library.updateFromBoard')}
                </button>
              </div>}
              {game.metadata && <LibraryGameMetadata metadata={game.metadata} gameId={game.id}
                label={savedGameLabel} tabIndex={savedTabIndex} terms={searchTerms} />}
              <div className="lib-card-meta">
                {(game.label || !matchup) && <span>{savedComputerGame(game, t) ?? gameModeShortLabel(game.gameMode, t)}</span>}
                <span className={`lib-result lib-result--${primaryResult}`} title={t('library.primaryResult')}>
                  {resultText(primaryResult, t)}
                </span>
                <span>{formatSavedGameMoveCount(game, primaryLine, t)}</span>
                {studyLineLabel ? (
                  <>
                    <span>{studyLineLabel}</span>
                  </>
                ) : null}
                {game.opening && (
                  <>
                    <span className="lib-opening">{game.opening}</span>
                  </>
                )}
                {typeof game.finalEval === 'number' && (
                  <>
                    <span className={`lib-eval ${game.finalEval > 0 ? 'lib-eval--pos' : 'lib-eval--neg'}`}>
                      {primaryLine.savedPath !== 'complete'
                        ? t('library.savedPositionEval', { eval: formatEvaluationText(game.finalEval, 2, game.finalEvalKind) ?? t('library.notAvailable') })
                        : formatEvaluationText(game.finalEval, 2, game.finalEvalKind) ?? t('library.notAvailable')}
                    </span>
                  </>
                )}
                {/* Untitled games are titled by date; renamed ones still need it. */}
                {game.modifiedAt ? <span className="lib-date" title={t('library.created', { date: formatDate(game.savedAt, dateLocale) })}>{t('library.updatedOn', { date: formatDate(game.modifiedAt, dateLocale) })}</span>
                  : game.label || matchup ? <span className="lib-date">{formatDate(game.savedAt, dateLocale)}</span> : null}
              </div>
              {searchTerms.length > 0 && Boolean(game.moveTree?.length || game.rootComment) && <LibraryStudyMatches
                game={game} terms={searchTerms} formatKey={dateFormatKey} tabIndex={savedTabIndex}
                onOpen={(moves, path) => loadSavedGame(game, moves, path)} />}
              {game.review ? (
                <div
                  className="lib-review-meta"
                  aria-label={t('library.reviewSummaryLabel', { name: savedGameLabel, summary: reviewSummaryLabel })}
                  title={reviewSummaryLabel}
                  data-testid={`review-meta-saved-${game.id}`}
                >
                  {reviewScope && <span className="lib-review-scope" data-testid={`review-scope-saved-${game.id}`}>{reviewScope}</span>}
                  <span className="lib-review-pill" aria-label={t('library.reviewAccuracyLabel', { accuracy: game.review.summary.accuracy })}>
                    {t('library.accuracy', { accuracy: game.review.summary.accuracy })}
                  </span>
                  {typeof game.review.summary.averageCentipawnLoss === 'number' ? (
                    <span
                      className="lib-review-pill lib-review-pill-average-loss"
                      aria-label={averageLossLabel}
                      title={averageLossLabel}
                      data-testid={`review-average-loss-saved-${game.id}`}
                    >
                      {t('library.avgLoss', { loss: formatAverageCentipawnLoss(game.review.summary.averageCentipawnLoss) })}
                    </span>
                  ) : null}
                  {reviewSideAccuracy.map((item) => (
                    <span
                      key={item.key}
                      className={`lib-review-pill lib-review-pill-${item.key}-accuracy`}
                      aria-label={t(item.label, { value: item.value })}
                      title={t(item.label, { value: item.value })}
                      data-testid={`review-${item.key}-accuracy-saved-${game.id}`}
                    >
                      {t(item.short, { value: item.value })}
                    </span>
                  ))}
                  <span
                    className="lib-review-pill lib-review-pill-blunder"
                    aria-label={blunderLabel}
                    title={blunderLabel}
                    data-testid={`review-blunders-saved-${game.id}`}
                  >
                    {blunderLabel}
                  </span>
                  <span
                    className="lib-review-pill lib-review-pill-mistake"
                    aria-label={mistakeLabel}
                    title={mistakeLabel}
                    data-testid={`review-mistakes-saved-${game.id}`}
                  >
                    {mistakeLabel}
                  </span>
                  <span
                    className="lib-review-pill lib-review-pill-inaccuracy"
                    aria-label={inaccuracyLabel}
                    title={inaccuracyLabel}
                    data-testid={`review-inaccuracies-saved-${game.id}`}
                  >
                    {inaccuracyLabel}
                  </span>
                  <span
                    className="lib-review-pill lib-review-pill-engine"
                    aria-label={t('library.reviewEngineLabel', { engine: reviewEngineDescription })}
                    title={t('library.reviewEngineLabel', { engine: reviewEngineDescription })}
                    data-testid={`review-engine-saved-${game.id}`}
                  >
                    {t('library.enginePill', { engine: reviewEngineLabel })}
                  </span>
                  <span className="lib-review-date">
                    {t('library.reviewedDate', { date: formatDate(game.review.summary.reviewedAt, dateLocale) })}
                  </span>
                </div>
              ) : null}
              </div>
            );
          })
        )}
      </div>
      {filteredSaved.length > visibleSaved.length ? (
        <button
          type="button"
          className="lib-load-more"
          onClick={() => {
            const index = visibleSaved.length;
            const next = filteredSaved[index];
            if (next) pendingFocusRef.current = { id: next.id, index, selector: '[data-library-action="load"]' };
            setSavedVisibleLimit((limit) => limit + SAVED_PAGE_SIZE);
          }}
          data-testid="library-show-more-saved"
        >
          {t('library.showMoreSaved', { count: Math.min(SAVED_PAGE_SIZE, filteredSaved.length - visibleSaved.length) })}
        </button>
      ) : null}

      {hasBundledClassics ? (
        <>
          {/* Classic Openings: excerpts, not whole games, so results describe the full game. */}
          <div className="lib-section-header">{t('library.classicOpenings')}</div>
          <p className="lib-section-note">
            {t('library.classicNote')}
          </p>
          <div className="lib-list" data-testid="historical-game-list">
            {filteredHistorical.length === 0 ? (
              // Only a search can empty it.
              <p className="lib-empty">{t('library.noMatches')}</p>
            ) : (
              filteredHistorical.map((game) => (
                <div key={game.id} className="lib-card lib-card-aside-action">
                  <div className="lib-card-title">
                    <span className="lib-matchup">
                      {game.redPlayer} <span className="lib-vs">{t('library.vs')}</span> {game.blackPlayer}
                    </span>
                    <span
                      className={`lib-result lib-result--${game.result}`}
                      title={t('library.classicResultTitle', { result: resultText(game.result, t) })}
                    >
                      {resultText(game.result, t)}
                    </span>
                  </div>
                  <div className="lib-card-meta">
                    <span>{game.event}</span>
                    <span>{game.date}</span>
                    <span>{t('library.openingPlies', { count: game.moves.length })}</span>
                    {game.opening && (
                      <>
                        <span className="lib-opening">{game.opening}</span>
                      </>
                    )}
                  </div>
                  <div className="lib-card-actions">
                    <button
                      type="button"
                      className="chip-btn chip-btn-primary"
                      onClick={() => onLoadHistorical(game)}
                      data-testid={`load-historical-${game.id}`}
                      aria-label={t('library.loadOpeningLabel', { red: game.redPlayer, black: game.blackPlayer, count: game.moves.length })}
                    >
                      <IconRefresh /> {t('library.load')}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
