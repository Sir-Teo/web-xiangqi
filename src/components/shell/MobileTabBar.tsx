import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { IconPawn, IconBarChart } from '../icons';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/shell';

export interface MobileTabBarProps {
  isMobile: boolean;
  studySaveControl: ReactNode;
  mobileView: "board" | "analysis";
  showMobileBoard: () => void;
  setMobileView: Dispatch<SetStateAction<"board" | "analysis">>;
}

export function MobileTabBar({
  isMobile,
  studySaveControl,
  mobileView,
  showMobileBoard,
  setMobileView,
}: MobileTabBarProps) {
  const { t } = useI18n();
  return (
    <>
      {/* Mobile bottom tab bar */}
      {isMobile && (
        <nav className="mobile-tab-bar" aria-label={t('shell.mobileView')}>
          {studySaveControl}
          <button
            className={`mobile-tab-bar-btn ${mobileView === 'board' ? 'active' : ''}`}
            onClick={showMobileBoard}
            aria-current={mobileView === 'board' ? 'page' : undefined}
            data-testid="mobile-view-board"
          >
            <IconPawn style={{ fontSize: '1.1rem' }} />
            {t('nav.board')}
          </button>
          <button
            className={`mobile-tab-bar-btn ${mobileView === 'analysis' ? 'active' : ''}`}
            onClick={() => setMobileView('analysis')}
            aria-current={mobileView === 'analysis' ? 'page' : undefined}
            data-testid="mobile-view-analysis"
          >
            <IconBarChart />
            {t('nav.analysis')}
          </button>
        </nav>
      )}
    </>
  );
}
