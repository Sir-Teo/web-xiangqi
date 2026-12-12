import { useState, useEffect, useCallback, useRef } from 'react';
import type React from 'react';
import { isComposingKey } from '../utils/keyboard';
import type { LibrarySearchFocusRequest, LibraryViewState } from '../components/Library/LibraryPanel';
import { DEFAULT_PANEL_WIDTH, PANEL_KEYBOARD_STEP, clampPanelWidth, initialPanelWidth, stepPanelWidth } from '../utils/panelWidth';
import { useLayoutMode } from './useLayoutMode';

export const DEFAULT_LEFT_PANEL_WIDTH = DEFAULT_PANEL_WIDTH;
export const DEFAULT_RIGHT_PANEL_WIDTH = DEFAULT_PANEL_WIDTH;

/**
 * The shell's layout: side-panel widths and tabs, the phone's board/analysis view and
 * tabs, the viewport size and layout mode, and the handlers that open, resize and switch
 * them.
 */
export function usePanelLayout() {
  const [leftWidth, setLeftWidth] = useState(() => initialPanelWidth(DEFAULT_LEFT_PANEL_WIDTH));
  const [rightWidth, setRightWidth] = useState(() => initialPanelWidth(DEFAULT_RIGHT_PANEL_WIDTH));
  const [topPanelOpen, setTopPanelOpen] = useState(true);
  const [bottomPanelOpen, setBottomPanelOpen] = useState(true);
  const [analysisTab, setAnalysisTab] = useState<'tree' | 'review' | 'engine'>('tree');
  const [mobileView, setMobileView] = useState<'board' | 'analysis'>('board');
  const showMobileBoard = useCallback(() => setMobileView('board'), []);
  const [mobileAnalysisTab, setMobileAnalysisTab] = useState<'moves' | 'review' | 'engine' | 'graph' | 'library' | 'train'>('moves');
  const [showMobileBoardActionMenu, setShowMobileBoardActionMenu] = useState(false);
  const [leftPanelTab, setLeftPanelTab] = useState<'graph' | 'library' | 'train'>('graph');
  // Keep search choices and revealed pages while the library unmounts. A ref
  // avoids rerendering the board on each keystroke; a fresh page starts clear.
  const libraryViewState = useRef<LibraryViewState | undefined>(undefined);
  const rememberLibraryViewState = useCallback((filters: LibraryViewState) => { libraryViewState.current = filters; }, []);
  const [librarySearchRequest, setLibrarySearchRequest] = useState<LibrarySearchFocusRequest>();
  const handleLibrarySearchFocused = useCallback((request: LibrarySearchFocusRequest) => {
    setLibrarySearchRequest(current => current === request ? undefined : current);
  }, []);
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window === 'undefined' ? 1280 : window.innerWidth,
    height: typeof window === 'undefined' ? 800 : window.innerHeight,
  }));
  const viewportWidth = viewportSize.width;
  // Phone, two columns (board plus one side column) or three; breakpoints in utils/layoutMode.
  const layoutMode = useLayoutMode();
  const isMobile = layoutMode === 'phone';
  const isTwoColumn = layoutMode === 'two-column';
  // Re-scale panels to the window while they are still at the auto-picked width; leave
  // widths the reader has changed alone.
  const autoLeftWidthRef = useRef(leftWidth);
  const autoRightWidthRef = useRef(rightWidth);
  useEffect(() => {
    const nextLeft = initialPanelWidth(DEFAULT_LEFT_PANEL_WIDTH);
    const nextRight = initialPanelWidth(DEFAULT_RIGHT_PANEL_WIDTH);
    if (leftWidth === autoLeftWidthRef.current && leftWidth !== nextLeft) {
      autoLeftWidthRef.current = nextLeft;
      setLeftWidth(nextLeft);
    }
    if (rightWidth === autoRightWidthRef.current && rightWidth !== nextRight) {
      autoRightWidthRef.current = nextRight;
      setRightWidth(nextRight);
    }
  }, [viewportWidth, leftWidth, rightWidth]);
  const openGraphPanel = useCallback(() => {
    setShowMobileBoardActionMenu(false);
    setLeftWidth((width) => width === 0 ? initialPanelWidth(DEFAULT_LEFT_PANEL_WIDTH) : width);
    setLeftPanelTab('graph');
    setMobileAnalysisTab('graph');
    setMobileView('analysis');
  }, []);
  const openLibraryPanel = useCallback(() => {
    setShowMobileBoardActionMenu(false);
    setLeftWidth((width) => width === 0 ? initialPanelWidth(DEFAULT_LEFT_PANEL_WIDTH) : width);
    setLeftPanelTab('library');
    setMobileAnalysisTab('library');
    setMobileView('analysis');
  }, []);
  useEffect(() => {
    if (leftPanelTab !== 'library' || (isMobile && (mobileView !== 'analysis' || mobileAnalysisTab !== 'library'))) {
      setLibrarySearchRequest(undefined);
    }
  }, [leftPanelTab, isMobile, mobileView, mobileAnalysisTab]);
  const openAnalysisPanel = useCallback((tab: 'tree' | 'review' | 'engine') => {
    setShowMobileBoardActionMenu(false);
    setRightWidth(width => width === 0 ? initialPanelWidth(DEFAULT_RIGHT_PANEL_WIDTH) : width);
    setAnalysisTab(tab);
    setMobileAnalysisTab(tab === 'tree' ? 'moves' : tab);
    setMobileView('analysis');
  }, []);
  const adjustLeftPanelWidth = useCallback((delta: number) => {
    setLeftWidth((width) => stepPanelWidth(width, delta, initialPanelWidth(DEFAULT_LEFT_PANEL_WIDTH)));
  }, []);
  const adjustRightPanelWidth = useCallback((delta: number) => {
    setRightWidth((width) => stepPanelWidth(width, delta, initialPanelWidth(DEFAULT_RIGHT_PANEL_WIDTH)));
  }, []);
  // role="tablist" contract: arrows, Home and End switch tabs (activation on focus is
  // cheap), and the key does not reach the global move shortcuts.
  const handleTablistKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isComposingKey(event.nativeEvent)) return;
    const { key } = event;
    if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') return;
    const tabs = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')
    );
    const from = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (from === -1) return;
    const next = key === 'Home'
      ? 0
      : key === 'End'
        ? tabs.length - 1
        : (from + (key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    event.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  }, []);
  const handleLeftResizeKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isComposingKey(event.nativeEvent)) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      adjustLeftPanelWidth(-PANEL_KEYBOARD_STEP);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      adjustLeftPanelWidth(PANEL_KEYBOARD_STEP);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setLeftWidth(0);
    } else if (event.key === 'End' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setLeftWidth(initialPanelWidth(DEFAULT_LEFT_PANEL_WIDTH));
    }
  }, [adjustLeftPanelWidth]);
  const handleRightResizeKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isComposingKey(event.nativeEvent)) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      adjustRightPanelWidth(PANEL_KEYBOARD_STEP);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      adjustRightPanelWidth(-PANEL_KEYBOARD_STEP);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setRightWidth(0);
    } else if (event.key === 'End' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setRightWidth(initialPanelWidth(DEFAULT_RIGHT_PANEL_WIDTH));
    }
  }, [adjustRightPanelWidth]);
  const startLeftResize = useCallback((event: React.PointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    document.body.classList.add('resizing');
    const startX = event.clientX;
    const startW = leftWidth;
    let last = startW;
    const onMove = (e: PointerEvent) => {
      const next = startW + e.clientX - startX;
      last = clampPanelWidth(next);
      document.documentElement.style.setProperty('--left-panel-w', last + 'px');
    };
    const onUp = () => {
      document.body.classList.remove('resizing');
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      setLeftWidth(last);
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  }, [leftWidth]);
  const startRightResize = useCallback((event: React.PointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    document.body.classList.add('resizing');
    const startX = event.clientX;
    const startW = rightWidth;
    let last = startW;
    const onMove = (e: PointerEvent) => {
      const next = startW - (e.clientX - startX);
      last = clampPanelWidth(next);
      document.documentElement.style.setProperty('--right-panel-w', last + 'px');
    };
    const onUp = () => {
      document.body.classList.remove('resizing');
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      setRightWidth(last);
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  }, [rightWidth]);
  return { leftWidth, setLeftWidth, rightWidth, setRightWidth, topPanelOpen, setTopPanelOpen, bottomPanelOpen,
    setBottomPanelOpen, analysisTab, setAnalysisTab, mobileView, setMobileView, showMobileBoard,
    setMobileAnalysisTab, mobileAnalysisTab, showMobileBoardActionMenu, setShowMobileBoardActionMenu, leftPanelTab,
    setLeftPanelTab, libraryViewState, rememberLibraryViewState, setLibrarySearchRequest, librarySearchRequest,
    handleLibrarySearchFocused, setViewportSize, viewportSize, layoutMode, isMobile, isTwoColumn, openGraphPanel,
    openLibraryPanel, openAnalysisPanel, handleTablistKeyDown, handleLeftResizeKeyDown, handleRightResizeKeyDown,
    startLeftResize, startRightResize };
}
