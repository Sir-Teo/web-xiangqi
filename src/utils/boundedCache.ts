/**
 * A size-capped LRU cache. Reads refresh an entry, so positions a reader returns to (like
 * the opening) are not evicted and re-requested from chessdb.cn.
 */
export class BoundedLruCache<V> {
    private readonly entries = new Map<string, V>();
    private readonly limit: number;

    constructor(limit = 200) {
        this.limit = Math.max(1, Math.floor(limit));
    }

    has(key: string): boolean {
        return this.entries.has(key);
    }

    /** Reading an entry makes it the last one that will be evicted. */
    get(key: string): V | undefined {
        if (!this.entries.has(key)) return undefined;
        const hit = this.entries.get(key) as V;
        this.entries.delete(key);
        this.entries.set(key, hit);
        return hit;
    }

    set(key: string, value: V): void {
        this.entries.delete(key);
        this.entries.set(key, value);
        while (this.entries.size > this.limit) {
            const oldest = this.entries.keys().next().value;
            if (oldest === undefined) break;
            this.entries.delete(oldest);
        }
    }

    get size(): number {
        return this.entries.size;
    }
}
