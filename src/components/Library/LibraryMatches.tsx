import { useState } from 'react';
import { useI18n } from '../../i18n/react';
import type { LibraryPositionHit } from '../../utils/positionExplorer';
import './LibraryMatches.css';
import '../../i18n/messages/en/libraryStartup';

export function LibraryMatches({ hits, total, onOpen, onOpenLibrary }: {
  hits: LibraryPositionHit[];
  total: number;
  onOpen: (hit: LibraryPositionHit) => boolean;
  onOpenLibrary: () => void;
}) {
  const { t } = useI18n();
  const [failedHits, setFailedHits] = useState<LibraryPositionHit[] | null>(null);
  return (
    <details className="library-matches" data-testid="library-matches">
      <summary>{t('library.matchesSummary', { total })}</summary>
      <p>{t('library.matchesIntro')}</p>
      <div className="library-matches-list">
        {hits.map(hit => (
          <button type="button" key={hit.gameId} onClick={() => setFailedHits(onOpen(hit) ? null : hits)} data-testid={`library-match-${hit.gameId}`}>
            <strong>{hit.label || hit.opening || t('library.untitledGame')}</strong>
            <span>{hit.ply === 0 ? t('library.startPosition') : t(hit.ply === 1 ? 'library.matchAfterOne' : 'library.matchAfterMany', { count: hit.ply })}{' · '}{
              hit.result === 'red-wins' ? t('library.matchRedWon') : hit.result === 'black-wins' ? t('library.matchBlackWon') : hit.result === 'draw' ? t('library.resultDraw') : t('library.resultNone')
            }</span>
          </button>
        ))}
      </div>
      {total > hits.length && <p>{t('library.matchesShowing', { count: hits.length })}</p>}
      {failedHits === hits && <p role="alert">{t('library.matchOpenFailed')}</p>}
      <button type="button" className="chip-btn" onClick={onOpenLibrary}>{t('library.openLibrary')}</button>
    </details>
  );
}
