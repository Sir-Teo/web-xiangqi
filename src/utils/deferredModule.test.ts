import { describe, expect, it, vi } from 'vitest';
import { deferredModule } from './deferredModule';

describe('deferredModule', () => {
    it('loads once and then answers synchronously', async () => {
        const loader = vi.fn(async () => ({ answer: 42 }));
        const module = deferredModule(loader);
        expect(module.get()).toBeNull();
        const [a, b] = await Promise.all([module.load(), module.load()]);
        expect(a).toBe(b);
        expect(module.get()).toEqual({ answer: 42 });
        await module.load();
        expect(loader).toHaveBeenCalledTimes(1);
    });

    it('tries again after a failed load', async () => {
        const loader = vi.fn()
            .mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce({ ok: true });
        const module = deferredModule(loader);
        await expect(module.load()).rejects.toThrow('offline');
        expect(module.get()).toBeNull();
        await expect(module.load()).resolves.toEqual({ ok: true });
        expect(loader).toHaveBeenCalledTimes(2);
    });
});
