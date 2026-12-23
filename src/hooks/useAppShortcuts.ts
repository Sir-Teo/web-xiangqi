import { useEffect, useLayoutEffect, useRef } from 'react';
import type React from 'react';
import { isComposingKey } from '../utils/keyboard';
import type { SavedGame } from '../utils/savedGameFormat';
import { peekLiveAnalysis, type LiveAnalysisSource } from './useLiveAnalysis';
import type { BoardOrientation } from '../components/Board/Board';

export interface AppShortcutsDeps {
  setOrientation: React.Dispatch<React.SetStateAction<BoardOrientation>>;
  startEngineAnalysis: () => void;
  analysisTab: "engine" | "tree" | "review";
  showMobileBoardActionMenu: boolean;
  openAnalysisPanel: (tab: "tree" | "review" | "engine") => void;
  loadedSavedStudy: SavedGame | null;
  deepDiveActive: boolean;
  threatActive: boolean;
  isReady: boolean;
  readySessionId: number;
  liveAnalysisRef: React.MutableRefObject<LiveAnalysisSource>;
  canPlayEngineMove: boolean;
  canSaveCurrentPosition: boolean;
  stopThreat: () => void;
  canShowThreat: boolean;
  runThreatSearch: () => void;
  canDeepDive: boolean;
  stopDeepDive: () => void;
  runDeepDive: () => void;
  canHint: boolean;
  runHint: () => void;
  handlePlayPvLine: (moves: string[], count: number) => void;
  handleSaveGame: () => Promise<void>;
  handleUpdateSavedStudy: () => Promise<void>;
  aDialogIsOpen: boolean;
  setShowCommandPalette: (open: 'shortcuts') => void;
}

/**
 * The game's keyboard shortcuts: Ctrl/Cmd+S saves, and single keys (lichess-style) flip the board,
 * run the engine tools, play the engine's move and switch panels. All hold off while a dialog is open.
 */
export function useAppShortcuts(deps: AppShortcutsDeps) {
  const { setOrientation, startEngineAnalysis, analysisTab, showMobileBoardActionMenu, openAnalysisPanel,
    loadedSavedStudy, deepDiveActive, threatActive, isReady, readySessionId, liveAnalysisRef, canPlayEngineMove,
    canSaveCurrentPosition, stopThreat, canShowThreat, runThreatSearch, canDeepDive, stopDeepDive, runDeepDive,
    canHint, runHint, handlePlayPvLine, handleSaveGame, handleUpdateSavedStudy, aDialogIsOpen, setShowCommandPalette } = deps;
  useEffect(() => {
    const onSaveShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isComposingKey(event) || aDialogIsOpen
        || event.key.toLowerCase() !== 's' || (!event.metaKey && !event.ctrlKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      if (event.repeat || !canSaveCurrentPosition) return;
      void (loadedSavedStudy ? handleUpdateSavedStudy() : handleSaveGame());
    };
    window.addEventListener('keydown', onSaveShortcut);
    return () => window.removeEventListener('keydown', onSaveShortcut);
  }, [aDialogIsOpen, canSaveCurrentPosition, handleSaveGame, handleUpdateSavedStudy, loadedSavedStudy]);

  /**
   * Single-key shortcuts (lichess-style), ignored in text fields, dialogs and with
   * modifiers. X and D open the Engine panel first, which changes the request key, so the
   * request waits in a ref until the panel is up.
   */
  const pendingShortcutRef = useRef<'threat' | 'deep' | null>(null);
  // Layout effect so the shortcut always reads the engine line currently shown.
  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isComposingKey(event)) return;
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || (event.shiftKey && event.key !== '?')) return;
      if (aDialogIsOpen || showMobileBoardActionMenu) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target?.isContentEditable || target?.closest('[role="dialog"]')) {
        return;
      }
      // Space on a focused button already activates it.
      if (event.key === ' ' && (tag === 'BUTTON' || tag === 'A' || target?.closest('[role="button"]'))) {
        return;
      }
      if (event.repeat && ['f', 'd', 'x', 'h', ' ', 'e', 't', 'r'].includes(event.key.toLowerCase())) {
        event.preventDefault();
        return;
      }
      const openEnginePanel = () => {
        openAnalysisPanel('engine');
      };
      switch (event.key.toLowerCase()) {
        case 'f':
          setOrientation((side) => (side === 'red' ? 'black' : 'red'));
          break;
        case 'x':
          if (threatActive) {
            stopThreat();
          } else if (!canShowThreat) {
            return;
          } else if (analysisTab === 'engine') {
            runThreatSearch();
          } else {
            pendingShortcutRef.current = 'threat';
            openEnginePanel();
          }
          break;
        case 'd':
          if (deepDiveActive) {
            stopDeepDive();
          } else if (!canDeepDive) {
            return;
          } else if (analysisTab === 'engine') {
            runDeepDive();
          } else {
            pendingShortcutRef.current = 'deep';
            openEnginePanel();
          }
          break;
        case 'h':
          if (!canHint) return;
          runHint();
          break;
        case ' ': {
          // Play the engine's first choice; the panel stays so the next press walks the line.
          const top = peekLiveAnalysis(liveAnalysisRef.current).top;
          if (!canPlayEngineMove || !top?.moves[0]) return;
          handlePlayPvLine(top.moves, 1);
          break;
        }
        case '?':
          setShowCommandPalette('shortcuts');
          break;
        case 'e':
          startEngineAnalysis();
          openEnginePanel();
          break;
        case 't':
          openAnalysisPanel('tree');
          break;
        case 'r':
          openAnalysisPanel('review');
          break;
        default:
          return;
      }
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    startEngineAnalysis, openAnalysisPanel, aDialogIsOpen, showMobileBoardActionMenu, analysisTab, canDeepDive, canHint, canPlayEngineMove, canShowThreat, deepDiveActive,
    handlePlayPvLine, runDeepDive, runHint, runThreatSearch, stopDeepDive,
    stopThreat, threatActive, setOrientation, setShowCommandPalette, liveAnalysisRef,
  ]);

  useEffect(() => {
    const pending = pendingShortcutRef.current;
    if (!pending || analysisTab !== 'engine') return;
    if (pending === 'threat' && canShowThreat) {
      pendingShortcutRef.current = null;
      runThreatSearch();
    } else if (pending === 'deep' && canDeepDive) {
      pendingShortcutRef.current = null;
      runDeepDive();
    } else if (!isReady) {
      return;
    } else {
      pendingShortcutRef.current = null;
    }
  }, [analysisTab, canDeepDive, canShowThreat, isReady, readySessionId, runDeepDive, runThreatSearch]);
}
