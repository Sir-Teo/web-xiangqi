/**
 * The opening repertoire (`utils/repertoire`), kept in localStorage and in step with other tabs
 * and with a restored backup. Shared by the Train tab and the board's runner, both lazy.
 */
import { useSyncExternalStore } from 'react';
import { parseRepertoire, REPERTOIRE_STORAGE_KEY, type RepertoireCard, type RepertoireExercise } from '../../utils/repertoire';
import { START_POSITION_FEN } from '../../utils/xiangqi';
import { readStorage, writeStorage } from '../../utils/storage';

/** A line as started on the board. */
export type OpeningStart = RepertoireExercise & {
    kind: 'opening'; id: string; fen: string;
    /** Goes on with today's practice (`utils/today`), in place of the next line due. */
    onContinue?: () => void;
};

export function openingStart(exercise: RepertoireExercise): OpeningStart {
    return { ...exercise, kind: 'opening', fen: START_POSITION_FEN, id: `${exercise.side}:${exercise.moves.join('')}:${Date.now()}` };
}

interface State { cards: RepertoireCard[]; saveFailed: boolean }
const EMPTY: State = { cards: [], saveFailed: false };
type Listener = () => void;
const listeners = new Set<Listener>();
let state: State | null = null;
let storedText: string | null | undefined;

function read(): State {
    const text = readStorage(REPERTOIRE_STORAGE_KEY);
    if (state === null || text !== storedText) {
        storedText = text;
        state = { cards: parseRepertoire(text), saveFailed: false };
    }
    return state;
}

function onStorage(event: StorageEvent) {
    if (event.key !== REPERTOIRE_STORAGE_KEY && event.key !== null) return;
    read();
    for (const listener of listeners) listener();
}

function subscribe(listener: Listener) {
    if (listeners.size === 0 && typeof window !== 'undefined') window.addEventListener('storage', onStorage);
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
    };
}

// While nothing listens a change could go unseen, so look again.
const snapshot = () => (listeners.size > 0 && state !== null ? state : read());

export const getRepertoire = (): RepertoireCard[] => snapshot().cards;

/** A change storage refuses is dropped and reported, so the cards shown are the saved ones. */
export function updateRepertoire(next: (cards: RepertoireCard[]) => RepertoireCard[]): boolean {
    const current = read();
    const cards = next(current.cards);
    const text = JSON.stringify(cards);
    const saved = writeStorage(REPERTOIRE_STORAGE_KEY, text);
    if (saved) storedText = text;
    state = saved ? { cards, saveFailed: false } : { ...current, saveFailed: true };
    for (const listener of listeners) listener();
    return saved;
}

export function useRepertoire(): State {
    return useSyncExternalStore(subscribe, snapshot, () => EMPTY);
}
