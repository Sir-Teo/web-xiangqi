import { useCallback, useEffect, useState } from 'react';
import { MISTAKE_QUEUE_STORAGE_KEY, parseMistakeQueue, type MistakeCard } from '../utils/mistakeQueue';
import { readStorage, writeStorage } from '../utils/storage';

export const MISTAKE_QUEUE_SAVE_ERROR = 'Could not save your mistake cards: browser storage is full or blocked. Your saved cards were kept.';

interface MistakeQueueState {
    cards: MistakeCard[];
    saveError: string | null;
}

function readQueue(): MistakeQueueState {
    return { cards: parseMistakeQueue(readStorage(MISTAKE_QUEUE_STORAGE_KEY)), saveError: null };
}

/**
 * The saved-mistake queue (see utils/mistakeQueue), kept in localStorage and
 * in step with other tabs. `update` takes the next queue from the current one,
 * so two answers in a row never write over each other. A change storage refuses
 * is dropped and reported in `saveError`, so the cards shown are the saved ones.
 */
export function useMistakeQueue() {
    const [queue, setQueue] = useState(readQueue);

    const update = useCallback((next: (cards: MistakeCard[]) => MistakeCard[]) => {
        setQueue((previous) => {
            const cards = next(previous.cards);
            if (cards === previous.cards) return previous;
            return writeStorage(MISTAKE_QUEUE_STORAGE_KEY, JSON.stringify(cards))
                ? { cards, saveError: null }
                : { cards: previous.cards, saveError: MISTAKE_QUEUE_SAVE_ERROR };
        });
    }, []);

    useEffect(() => {
        const onStorage = (event: StorageEvent) => {
            if (event.storageArea && event.storageArea !== window.localStorage) return;
            // A null key: another tab cleared storage.
            if (event.key !== MISTAKE_QUEUE_STORAGE_KEY && event.key !== null) return;
            setQueue(readQueue());
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    return { cards: queue.cards, saveError: queue.saveError, update };
}
