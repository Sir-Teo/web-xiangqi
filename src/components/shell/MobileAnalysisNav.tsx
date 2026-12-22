import type { WorkspaceMode } from '../../utils/appUiTypes';
import type { Side } from '../../utils/xiangqi';
import type { PieceStyle } from '../../utils/pieceStyle';
import type { BoardOrientation } from '../Board/Board';
import type { BoardState } from '../../utils/xiangqi';
import type { Dispatch, KeyboardEvent, SetStateAction } from 'react';
import { AnalysisBoardContext } from '../AnalysisBoardContext';
import { IconTree, IconBarChart, IconBot, IconLibrary, IconTarget } from '../icons';
import { useI18n } from '../../i18n/react';
import '../../i18n/messages/en/shell';

export interface MobileAnalysisNavProps {
  isMobile: boolean;
  /** Two columns: the same tabs, and Train, head the one side column (see App.css). */
  sideColumn?: boolean;
  mobileView: "board" | "analysis";
  board: BoardState;
  orientation: BoardOrientation;
  pieceStyle: PieceStyle;
  sideToMove: Side;
  timelineCompactText: string;
  focusBoard: () => void;
  handleTablistKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  mobileAnalysisTab: "moves" | "review" | "engine" | "graph" | "library" | "train";
  setAnalysisTab: Dispatch<SetStateAction<"review" | "engine" | "tree">>;
  setMobileAnalysisTab: Dispatch<SetStateAction<"moves" | "review" | "engine" | "graph" | "library" | "train">>;
  workspaceMode: WorkspaceMode;
  startEngineAnalysis: () => void;
  setLeftPanelTab: Dispatch<SetStateAction<"graph" | "library" | "train">>;
  /** Saved mistakes due now; the Train tab counts them, as the left panel's tab does. */
  dueMistakeCount?: number;
}

export function MobileAnalysisNav({
  isMobile,
  sideColumn = false,
  mobileView,
  board,
  orientation,
  pieceStyle,
  sideToMove,
  timelineCompactText,
  focusBoard,
  handleTablistKeyDown,
  mobileAnalysisTab,
  setAnalysisTab,
  setMobileAnalysisTab,
  workspaceMode,
  startEngineAnalysis,
  setLeftPanelTab,
  dueMistakeCount = 0,
}: MobileAnalysisNavProps) {
  const { t } = useI18n();
  return (
    <>
      {isMobile && mobileView === 'analysis' && mobileAnalysisTab !== 'train' && (
        <AnalysisBoardContext board={board} orientation={orientation} pieceStyle={pieceStyle}
          positionLabel={`${t('dock.toMove', { side: t(sideToMove === 'w' ? 'side.red' : 'side.black') })} · ${timelineCompactText}`}
          onReturn={focusBoard} />
      )}

      {/* Mobile analysis sub-tabs (analysis view only), and the side column's tabs with two columns */}
      {((isMobile && mobileAnalysisTab !== 'train') || sideColumn) && (
        <div className="mobile-analysis-tabs" role="tablist" aria-label={sideColumn ? t('shell.sideTabs') : t('tabs.mobile')}
          onKeyDown={handleTablistKeyDown} data-testid={sideColumn ? 'side-column-tabs' : undefined}>
          <button
            type="button"
            role="tab"
            id="mobile-analysis-tab-moves"
            className={`mobile-tab-btn ${mobileAnalysisTab === 'moves' ? 'active' : ''}`}
            onClick={() => {
              setAnalysisTab('tree');
              setMobileAnalysisTab('moves');
            }}
            aria-selected={mobileAnalysisTab === 'moves'}
            aria-controls="right-analysis-content"
            data-testid="mobile-analysis-tab-moves"
          >
            <IconTree /> {t('tab.moves')}
          </button>
          <button
            type="button"
            role="tab"
            id="mobile-analysis-tab-review"
            className={`mobile-tab-btn ${mobileAnalysisTab === 'review' ? 'active' : ''}`}
            onClick={() => {
              setAnalysisTab('review');
              setMobileAnalysisTab('review');
            }}
            aria-selected={mobileAnalysisTab === 'review'}
            aria-controls="right-analysis-content"
            data-testid="mobile-analysis-tab-review"
          >
            <IconBarChart /> {t('tab.review')}
          </button>
          {workspaceMode === 'analysis' ? (
            <button
              type="button"
              role="tab"
              id="mobile-analysis-tab-engine"
              className={`mobile-tab-btn ${mobileAnalysisTab === 'engine' ? 'active' : ''}`}
              onClick={() => {
                startEngineAnalysis();
                setAnalysisTab('engine');
                setMobileAnalysisTab('engine');
              }}
              aria-selected={mobileAnalysisTab === 'engine'}
              aria-controls="right-analysis-content"
              data-testid="mobile-analysis-tab-engine"
            >
              <IconBot /> {t('tab.engine')}
            </button>
          ) : null}
          <button
            type="button"
            role="tab"
            id="mobile-analysis-tab-graph"
            className={`mobile-tab-btn ${mobileAnalysisTab === 'graph' ? 'active' : ''}`}
            onClick={() => {
              setLeftPanelTab('graph');
              setMobileAnalysisTab('graph');
            }}
            aria-selected={mobileAnalysisTab === 'graph'}
            aria-controls="left-panel-content"
            data-testid="mobile-analysis-tab-graph"
          >
            <IconBarChart /> {t('tab.graph')}
          </button>
          <button
            type="button"
            role="tab"
            id="mobile-analysis-tab-library"
            className={`mobile-tab-btn ${mobileAnalysisTab === 'library' ? 'active' : ''}`}
            onClick={() => {
              setLeftPanelTab('library');
              setMobileAnalysisTab('library');
            }}
            aria-selected={mobileAnalysisTab === 'library'}
            aria-controls="left-panel-content"
            data-testid="mobile-analysis-tab-library"
          >
            <IconLibrary /> {t('tab.library')}
          </button>
          {/* On a phone Train is a main tab (MobileTabBar). */}
          {sideColumn ? (
            <button
              type="button"
              role="tab"
              id="mobile-analysis-tab-train"
              className={`mobile-tab-btn ${mobileAnalysisTab === 'train' ? 'active' : ''}`}
              onClick={() => {
                setLeftPanelTab('train');
                setMobileAnalysisTab('train');
              }}
              aria-selected={mobileAnalysisTab === 'train'}
              aria-controls="left-panel-content"
              data-testid="mobile-analysis-tab-train"
              // One name for the tab and its count, so it reads "Train, 3 due".
              aria-label={dueMistakeCount > 0 ? t('tab.train') + t('tab.trainDue', { count: dueMistakeCount }) : undefined}
            >
              <IconTarget /> {t('tab.train')}
              {dueMistakeCount > 0 ? <span className="tab-count" aria-hidden="true">{dueMistakeCount}</span> : null}
            </button>
          ) : null}
        </div>
      )}
    </>
  );
}
