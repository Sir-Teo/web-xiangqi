import { createContext } from 'react';
import { DEFAULT_BOARD_LOOK, type BoardLook } from '../../utils/boardLook';

/** The chosen board art, piece set and move speed for every board in the app. */
export const BoardLookContext = createContext<BoardLook>(DEFAULT_BOARD_LOOK);
