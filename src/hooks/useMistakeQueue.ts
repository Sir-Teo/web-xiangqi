import { useCallback, useEffect, useState } from 'react';
import { MISTAKE_QUEUE_STORAGE_KEY, parseMistakeQueue, type MistakeCard } from '../utils/mistakeQueue';
import { readStorage, writeStorage } from '../utils/storage';

/**
 * The saved-mistake queue (see utils/mistakeQueue), kept in localStorage and
 * in step with other tabs. `update` takes the next queue from the current one,
 * so two answers in a row never write over each other.
 */
export function useMistakeQueue() {
    const [cards, setCards] = useState<MistakeCard[]>(() => parseMistakeQueue(readStorage(MISTAKE_QUEUE_STORAGE_KEY)));

    const update = useCallback((next: (cards: MistakeCard[]) => MistakeCard[]) => {
        setCards((previous) => {
            const value = next(previous);
            if (value !== previous) writeStorage(MISTAKE_QUEUE_STORAGE_KEY, JSON.stringify(value));
            return value;
        });
    }, []);

    useEffect(() => {
        const onStorage = (event: StorageEvent) => {
            if (event.key === MISTAKE_QUEUE_STORAGE_KEY) setCards(parseMistakeQueue(event.newValue));
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    return { cards, update };
}
