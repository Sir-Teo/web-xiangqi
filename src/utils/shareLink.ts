import { normalizeRecordedResult, type RecordedResult } from './recordedResult';
import { normalizeMoveComment } from './moveComment';
import { encodeSavedMoveTreeParam } from './shareTree';
import type { SavedMoveTreeNode } from './savedGameFormat';
import { START_POSITION_FEN } from './xiangqi';
import type { GameMode } from './gameModes';
import { normalizeSavedTreePath } from './savedTreePath';
import { MAX_SHARE_QUERY_LENGTH, SHARE_FRAGMENT_PREFIX, MAX_SHARE_URL_LENGTH, type ShareUrlBuildResult } from './shareUrl';

/**
 * Building a share link. Copying one is an export action, so it loads after first paint while
 * shareUrl.ts reads incoming links at startup.
 */

export function buildShareUrl(
  currentHref: string,
  rootFen: string,
  moves: string[],
  mode: GameMode,
  moveTree?: SavedMoveTreeNode[],
  rootComment?: string,
  mainLinePinned = false,
  rootResult?: RecordedResult,
  moveTreePath?: number[],
): ShareUrlBuildResult {
  const url = new URL(currentHref);
  url.search = '';
  url.hash = '';
  const note = normalizeMoveComment(rootComment);
  if (note) url.searchParams.set('note', note);
  if (normalizeRecordedResult(rootResult)) url.searchParams.set('rootResult', rootResult!);
  if (rootFen !== START_POSITION_FEN) {
    url.searchParams.set('fen', rootFen);
  }
  if (moves.length > 0) {
    url.searchParams.set('moves', moves.join(' '));
  }
  let treeIncluded = false;
  if (moveTree?.length) {
    const encodedTree = encodeSavedMoveTreeParam(moveTree);
    if (encodedTree) {
      url.searchParams.set('tree', encodedTree);
      treeIncluded = true;
    }
  }
  if (mainLinePinned && treeIncluded) url.searchParams.set('main', '1');
  const path = treeIncluded ? normalizeSavedTreePath(moveTreePath, moveTree, moves) : undefined;
  if (path) url.searchParams.set('path', path.join('.'));
  if (mode !== 'PvP') {
    url.searchParams.set('mode', mode);
  }
  if (url.toString().length > MAX_SHARE_QUERY_LENGTH) {
    const payload = url.searchParams.toString();
    url.search = '';
    url.hash = SHARE_FRAGMENT_PREFIX + payload;
  }
  if (url.toString().length > MAX_SHARE_URL_LENGTH) {
    throw new RangeError('This study is too large for a share link. Export PGN to keep all of it.');
  }
  return {
    url: url.toString(),
    treeOmitted: Boolean(moveTree?.length) && !treeIncluded,
  };
}
