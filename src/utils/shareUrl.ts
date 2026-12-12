import { normalizeRecordedResult, type RecordedResult } from './recordedResult';
/** Share-link building and reading; parameters the app would assume anyway are omitted. */
import { normalizeMoveComment } from './moveComment';
import { encodeSavedMoveTreeParam } from './shareTree';
import type { SavedMoveTreeNode } from './savedGameFormat';
import { START_POSITION_FEN } from './xiangqi';
import type { GameMode } from './gameModes';
import { findSavedTreePath, normalizeSavedTreePath } from './savedTreePath';

export const MAX_SHARE_QUERY_LENGTH = 6000;
export const MAX_SHARE_URL_LENGTH = 24000;
const SHARE_FRAGMENT_PREFIX = '#share=1&';

/** The parameters a shared game can carry; any one of them is worth reading the link for. */
const SHARED_GAME_PARAMS = ['fen', 'moves', 'tree', 'note', 'rootResult', 'path'];

/** A cheap first look, so the link reader (`sharedLinkPlan.ts`) loads only for a shared game. */
export function mayHoldSharedGame(location: Pick<Location, 'search' | 'hash'>): boolean {
  const params = readShareParams(location);
  return SHARED_GAME_PARAMS.some((name) => params.has(name));
}

/** Long study payloads stay in the fragment, which HTTP requests do not send. */
export function readShareParams(location: Pick<Location, 'search' | 'hash'>): URLSearchParams {
  return new URLSearchParams(location.hash.startsWith(SHARE_FRAGMENT_PREFIX)
    ? location.hash.slice(SHARE_FRAGMENT_PREFIX.length) : location.search);
}

export type ShareUrlBuildResult = {
  url: string;
  /** The tree did not fit; the link is valid without it and callers should say so. */
  treeOmitted: boolean;
};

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

export function moveTreeContainsLine(moveTree: SavedMoveTreeNode[] | undefined, moves: string[]) {
  return findSavedTreePath(moveTree, moves) !== null;
}
