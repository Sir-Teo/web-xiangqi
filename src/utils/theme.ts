import type { ThemeChoice } from './preferences';

/** Sets `data-theme` and the color meta tags; "system" tracks the OS until the returned cleanup runs. */
export function applyTheme(choice: ThemeChoice | undefined): () => void {
    const query = choice === 'system' && typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: light)') : null;
    const paint = () => {
        const light = choice === 'light' || !!query?.matches;
        document.documentElement.dataset.theme = light ? 'light' : 'dark';
        document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', light ? 'light' : 'dark');
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#f4f3ef' : '#050505');
    };
    paint();
    query?.addEventListener('change', paint);
    return () => query?.removeEventListener('change', paint);
}
