import { useId, useState } from 'react';
import { useI18n } from '../../i18n/react';
import { type GameMetadata } from '../../utils/gameMetadata';
import { formatRatedPlayer } from '../../utils/pgnMetadata';
import { toSearchText } from '../../utils/searchTerms';
import { SearchText } from '../SearchText';
import '../../i18n/messages/en/library';

export function LibraryGameMetadata({ metadata, gameId, label, tabIndex, terms }: {
  metadata: GameMetadata; gameId: string; label: string; tabIndex: number; terms: string[];
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  const unknown = t('library.unknownPlayer');
  const players = t('library.metaPlayers', {
    red: formatRatedPlayer(metadata.redPlayer, metadata.redRating, unknown),
    black: formatRatedPlayer(metadata.blackPlayer, metadata.blackRating, unknown),
  });
  const tournament = [metadata.event, metadata.site, metadata.date,
    metadata.round ? t('library.round', { round: metadata.round }) : undefined].filter(Boolean).join(' · ');
  const credits = [metadata.timeControl ? t('library.metaTimeControl', { value: metadata.timeControl }) : undefined,
    metadata.annotator ? t('library.metaAnnotatedBy', { name: metadata.annotator }) : undefined].filter(Boolean).join(' · ');
  const detail = (text: string) => {
    const searchable = toSearchText([text]);
    return <div className="lib-detail-line" title={text}
      data-search-match={terms.some(term => searchable.includes(term)) || undefined}>
      {/* Limit repeated marks so a page of long cards stays responsive. */}
      <SearchText text={text} terms={terms} maxMatchesPerTerm={8} />
    </div>;
  };
  return <div className="lib-tournament-details" data-testid={`metadata-saved-${gameId}`}>
    <button type="button" className="chip-btn lib-details-toggle" tabIndex={tabIndex}
      data-library-action="details"
      aria-expanded={expanded} aria-controls={contentId} aria-label={t('library.detailsLabel', { name: label })}
      onClick={() => setExpanded(value => !value)}>
      <span aria-hidden="true">{expanded ? '▾' : '▸'}</span> {t('library.details')}
    </button>
    <div id={contentId} className="lib-details-content" data-expanded={expanded}>
      {(metadata.redPlayer || metadata.blackPlayer || metadata.redRating || metadata.blackRating) &&
        detail(players)}
      {tournament && detail(tournament)}
      {credits && detail(credits)}
    </div>
  </div>;
}
