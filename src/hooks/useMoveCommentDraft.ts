import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import '../i18n/messages/en/appStartup';
import type { WorkspaceMode } from '../utils/appUiTypes';
import { nodeLabel } from '../utils/moveBreadcrumb';
import type { Translate } from '../i18n/core';
import type { XiangqiNotationStyle } from '../utils/xiangqiNotation';
import type { GameResult, MoveTreeNode, RootPosition } from './useXiangqi';

export interface MoveCommentDraftDeps {
  t: Translate;
  notationStyle: XiangqiNotationStyle;
  workspaceMode: WorkspaceMode;
  paused: boolean;
  currentNodeId: string;
  rootNodeId: string;
  gameIdentity: RootPosition;
  treeNodes: Record<string, MoveTreeNode>;
  rootFen: string;
  gameResult: GameResult;
  setNodeComment: (nodeId: string, comment: string) => void;
  isAiTurn: boolean;
  pause: () => void;
}

export function useMoveCommentDraft(deps: MoveCommentDraftDeps) {
  const { t, notationStyle, workspaceMode, paused, currentNodeId, rootNodeId, gameIdentity, treeNodes, rootFen,
    gameResult, setNodeComment, isAiTurn, pause } = deps;
  /**
   * Draft of the current move's note, committed on blur, on navigation and 600ms after
   * typing stops, so keystrokes do not re-render the tree or rewrite storage.
   */
  const [moveCommentDraft, setMoveCommentDraft] = useState('');
  const [moveCommentRestoreVersion, setMoveCommentRestoreVersion] = useState(0);
  const moveCommentEditRef = useRef<{ gameIdentity: object; nodeId: string; draft: string } | null>(null);
  const moveCommentTimerRef = useRef<number | null>(null);
  const treeNodesRef = useRef(treeNodes);
  // Synced in a layout effect declared before its reader, so a new move's tree is
  // visible when the note below loads.
  useLayoutEffect(() => {
    treeNodesRef.current = treeNodes;
  }, [treeNodes]);
  const commitMoveComment = useCallback(() => {
    if (moveCommentTimerRef.current !== null) {
      window.clearTimeout(moveCommentTimerRef.current);
      moveCommentTimerRef.current = null;
    }
    const pending = moveCommentEditRef.current;
    if (pending?.gameIdentity === gameIdentity) setNodeComment(pending.nodeId, pending.draft);
  }, [gameIdentity, setNodeComment]);
  const handleMoveCommentChange = useCallback((value: string) => {
    // Keep an opponent reply from changing the selected note mid-sentence.
    if (isAiTurn && !paused) {
      const editor = document.getElementById('move-comment-input');
      pause();
      // Pausing can resize the bottom bar; re-reveal the field after layout.
      requestAnimationFrame(() => {
        if (editor && editor === document.activeElement) editor.scrollIntoView({ block: 'center', inline: 'nearest' });
      });
    }
    setMoveCommentDraft(value);
    if (moveCommentEditRef.current) moveCommentEditRef.current.draft = value;
    if (moveCommentTimerRef.current !== null) window.clearTimeout(moveCommentTimerRef.current);
    moveCommentTimerRef.current = window.setTimeout(() => {
      moveCommentTimerRef.current = null;
      const pending = moveCommentEditRef.current;
      if (pending?.gameIdentity === gameIdentity) setNodeComment(pending.nodeId, pending.draft);
    }, 600);
  }, [gameIdentity, isAiTurn, pause, paused, setNodeComment]);
  // Flush the edited note before loading the next one. The tree is read via a ref so
  // typing does not re-run this. Layout effect: a passive one could erase a quick paste.
  useLayoutEffect(() => {
    const previous = moveCommentEditRef.current;
    if (moveCommentTimerRef.current !== null) {
      window.clearTimeout(moveCommentTimerRef.current);
      moveCommentTimerRef.current = null;
    }
    // Node IDs restart on load. Never write an old game's draft into a new
    // tree, even if both games happen to select the same node ID.
    if (previous?.gameIdentity === gameIdentity && previous.nodeId !== currentNodeId) {
      setNodeComment(previous.nodeId, previous.draft);
    }
    const editableNodeId = currentNodeId;
    const stored = editableNodeId === rootNodeId ? treeNodesRef.current[rootNodeId]?.comment ?? ''
      : editableNodeId ? treeNodesRef.current[editableNodeId]?.record?.comment ?? '' : '';
    moveCommentEditRef.current = editableNodeId ? { gameIdentity, nodeId: editableNodeId, draft: stored } : null;
    setMoveCommentDraft(stored);
  }, [currentNodeId, gameIdentity, moveCommentRestoreVersion, rootNodeId, setNodeComment]);
  useEffect(() => () => {
    if (moveCommentTimerRef.current !== null) window.clearTimeout(moveCommentTimerRef.current);
  }, []);
  // While a game is being played, notes, game details and the result editor wait until it
  // ends or the reader switches to Analysis; no target means no note can be opened.
  const noteEditorsHidden = workspaceMode === 'play' && !gameResult;
  const moveCommentTarget = noteEditorsHidden ? null : currentNodeId === rootNodeId ? t('app.noteTargetStart')
    : currentNodeId ? nodeLabel(currentNodeId, rootNodeId, treeNodes, notationStyle, rootFen) : null;
  return { moveCommentDraft, setMoveCommentRestoreVersion, moveCommentEditRef, treeNodesRef, commitMoveComment,
    handleMoveCommentChange, noteEditorsHidden, moveCommentTarget };
}
