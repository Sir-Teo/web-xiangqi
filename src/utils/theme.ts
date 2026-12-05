import type { ThemeChoice } from './preferences';

/**
 * Puts the chosen theme on the page: `data-theme` on <html>, which
 * theme-light.css keys on, and the two meta tags the browser reads for its own
 * chrome and form controls. "system" follows the OS and keeps following it;
 * the returned function stops listening.
 */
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
