import { useRef, type Dispatch, type SetStateAction } from 'react';
import { IconPawn, IconBarChart, IconLibrary, IconTarget } from '../icons';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/shell';

type MobileSideTab = "moves" | "review" | "engine" | "graph" | "library" | "train";

export interface MobileTabBarProps {
  isMobile: boolean;
  mobileView: "board" | "analysis";
  showMobileBoard: () => void;
  setMobileView: Dispatch<SetStateAction<"board" | "analysis">>;
  mobileAnalysisTab: MobileSideTab;
  setMobileAnalysisTab: Dispatch<SetStateAction<MobileSideTab>>;
  setLeftPanelTab: Dispatch<SetStateAction<"graph" | "library" | "train">>;
  /** Saved mistakes due now; Train counts them. */
  dueMistakeCount: number;
}

export function MobileTabBar({
  isMobile,
  mobileView,
  showMobileBoard,
  setMobileView,
  mobileAnalysisTab,
  setMobileAnalysisTab,
  setLeftPanelTab,
  dueMistakeCount,
}: MobileTabBarProps) {
  const { t } = useI18n();
  // Train and Library share the analysis view's panel; Analysis goes back to the tab last read there.
  const lastTabRef = useRef<MobileSideTab>('moves');
  const ownTab = mobileAnalysisTab === 'train' || mobileAnalysisTab === 'library';
  if (!ownTab) lastTabRef.current = mobileAnalysisTab;
  const training = mobileAnalysisTab === 'train';
  const open = (tab: MobileSideTab) => {
    if (tab === 'train' || tab === 'graph' || tab === 'library') setLeftPanelTab(tab);
    setMobileAnalysisTab(tab);
    setMobileView('analysis');
  };
  return (
    <>
      {/* Mobile bottom tab bar */}
      {isMobile && (
        <nav className="mobile-tab-bar" aria-label={t('shell.mobileView')}>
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
            className={`mobile-tab-bar-btn ${mobileView === 'analysis' && !ownTab ? 'active' : ''}`}
            onClick={() => open(lastTabRef.current)}
            aria-current={mobileView === 'analysis' && !ownTab ? 'page' : undefined}
            data-testid="mobile-view-analysis"
          >
            <IconBarChart />
            {t('nav.analysis')}
          </button>
          <button
            className={`mobile-tab-bar-btn ${mobileView === 'analysis' && training ? 'active' : ''}`}
            onClick={() => open('train')}
            aria-current={mobileView === 'analysis' && training ? 'page' : undefined}
            // One name for the tab and its count, so it reads "Train, 3 due".
            aria-label={dueMistakeCount > 0 ? t('tab.train') + t('tab.trainDue', { count: dueMistakeCount }) : undefined}
            data-testid="mobile-view-train"
          >
            <IconTarget />
            <span>{t('tab.train')}{dueMistakeCount > 0 ? <span className="tab-count" aria-hidden="true">{dueMistakeCount}</span> : null}</span>
          </button>
          <button
            className={`mobile-tab-bar-btn ${mobileView === 'analysis' && mobileAnalysisTab === 'library' ? 'active' : ''}`}
            onClick={() => open('library')}
            aria-current={mobileView === 'analysis' && mobileAnalysisTab === 'library' ? 'page' : undefined}
            data-testid="mobile-open-library-btn"
          >
            <IconLibrary />
            {t('tab.library')}
          </button>
        </nav>
      )}
    </>
  );
}
