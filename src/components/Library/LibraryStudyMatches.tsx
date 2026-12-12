import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n/react';
import type { SavedGame } from '../../utils/savedGameFormat';
import { matchesSearchTerms } from '../../utils/searchTerms';
import { savedStudyMatchMoves, savedStudyMatchPath, savedStudySearchEntries, type SavedStudySearchEntry } from '../../utils/savedStudySearch';
import { studyAnalysisScore } from '../../utils/studyAnalysisText';
import { SearchText } from '../SearchText';
import '../../i18n/messages/en/library';

const PAGE_SIZE = 10;

function MatchPath({ entry, tabIndex }: { entry: SavedStudySearchEntry; tabIndex: number }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary tabIndex={tabIndex}>{t('library.moveSequence')}</summary>
    {open && <code>{savedStudyMatchMoves(entry).join(' ')}</code>}
  </details>;
}

function Matches({ game, terms, tabIndex, onOpen }: {
  game: SavedGame; terms: string[]; tabIndex: number; onOpen: (moves: string[], path?: number[]) => void;
}) {
  const { t } = useI18n();
  // Assign identity before filtering so an expanded sequence follows its move.
  // The starting position has no move, but its note is searchable too.
  const entries = useMemo(() => [
    ...(game.rootComment ? [{ entry: null, ordinal: -1, text: game.rootComment }] : []),
    ...savedStudySearchEntries(game.moveTree).map((entry, ordinal) => ({ entry, ordinal, text: entry.text })),
  ], [game]);
  const matches = useMemo(() => entries.filter(({ text }) => matchesSearchTerms(text, terms)), [entries, terms]);
  const query = terms.join(' ');
  const [page, setPage] = useState({ query, limit: PAGE_SIZE });
  const resultsRef = useRef<HTMLDivElement>(null);
  const nextPageFocusRef = useRef<{ query: string; index: number } | null>(null);
  // Cap the first render of a new query too, before the reset effect commits.
  const limit = page.query === query ? page.limit : PAGE_SIZE;
  useEffect(() => { setPage({ query, limit: PAGE_SIZE }); }, [query]);
  useLayoutEffect(() => {
    const pending = nextPageFocusRef.current;
    nextPageFocusRef.current = null;
    if (!pending || pending.query !== query) return;
    const target = resultsRef.current?.querySelectorAll<HTMLButtonElement>('[data-library-action="open-match"]')[pending.index];
    // Continue reading where the new page begins, even when More disappears.
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [limit, query]);
  return <div ref={resultsRef}>
    <p>{matches.length ? t(matches.length === 1 ? 'library.matchingPositionsOne' : 'library.matchingPositionsMany', { count: matches.length })
      : t('library.noPositionMatch')}</p>
    {matches.slice(0, limit).map(({ entry, ordinal }) => {
      const comment = entry ? entry.node.comment : game.rootComment;
      return <div className="lib-study-match" key={ordinal}>
        <button type="button" className="chip-btn" tabIndex={tabIndex} data-library-action="open-match"
          onClick={() => onOpen(entry ? savedStudyMatchMoves(entry) : [], entry ? savedStudyMatchPath(entry) : [])}>
          {entry ? t('library.openMatch', { move: entry.node.uci, ply: entry.ply }) : t('library.openStart')}
        </button>
        {comment && <p className="lib-study-match-note"><SearchText text={comment} terms={terms} /></p>}
        {entry?.node.analysis && <p>{t(entry.node.analysis.bounded ? 'library.savedAnalysisBound' : 'library.savedAnalysis', {
          score: studyAnalysisScore(entry.node.analysis), depth: entry.node.analysis.depth, engine: entry.node.analysis.engine.name,
          bound: entry.node.analysis.bound === 'lower' ? t('library.boundLower') : entry.node.analysis.bound === 'upper' ? t('library.boundUpper') : '',
        })}</p>}
        {entry && <MatchPath entry={entry} tabIndex={tabIndex} />}
      </div>;
    })}
    {matches.length > limit && <button type="button" className="chip-btn" tabIndex={tabIndex}
      data-library-action="more-matches" onClick={() => {
        nextPageFocusRef.current = { query, index: limit };
        setPage(previous => ({ query, limit: (previous.query === query ? previous.limit : PAGE_SIZE) + PAGE_SIZE }));
      }}>
      {t('library.showMorePositions', { count: Math.min(PAGE_SIZE, matches.length - limit) })}
    </button>}
  </div>;
}

export function LibraryStudyMatches({ game, terms, formatKey, tabIndex, onOpen }: {
  game: SavedGame; terms: string[]; formatKey: string; tabIndex: number; onOpen: (moves: string[], path?: number[]) => void;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  return <div className="lib-study-matches" data-testid={`study-matches-${game.id}`}>
    <button type="button" className="chip-btn lib-details-toggle" tabIndex={tabIndex} data-library-action="find-matches"
      aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(value => !value)}>
      {expanded ? t('library.hidePositions') : t('library.findPositions')}
    </button>
    <div id={id}>{expanded && <Matches key={formatKey} game={game} terms={terms} tabIndex={tabIndex} onOpen={onOpen} />}</div>
  </div>;
}
