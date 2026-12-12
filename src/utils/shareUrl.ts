/** Share-link building and reading; parameters the app would assume anyway are omitted. */
import type { SavedMoveTreeNode } from './savedGameFormat';
import { findSavedTreePath } from './savedTreePath';

export const MAX_SHARE_QUERY_LENGTH = 6000;
export const MAX_SHARE_URL_LENGTH = 24000;
export const SHARE_FRAGMENT_PREFIX = '#share=1&';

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

export function moveTreeContainsLine(moveTree: SavedMoveTreeNode[] | undefined, moves: string[]) {
  return findSavedTreePath(moveTree, moves) !== null;
}
