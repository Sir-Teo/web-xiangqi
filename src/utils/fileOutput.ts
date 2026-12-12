/** Download helpers, kept apart from the PGN writers so they load without them; copying is in clipboard.ts. */

/**
 * Downloads plain text through a temporary object URL.
 */
export function downloadTextFile(filename: string, text: string, mimeType = 'text/plain;charset=utf-8'): boolean {
    if (
        typeof document === 'undefined' ||
        !document.body ||
        typeof Blob === 'undefined' ||
        typeof URL === 'undefined' ||
        typeof URL.createObjectURL !== 'function'
    ) {
        return false;
    }

    let url: string | null = null;
    let anchor: HTMLAnchorElement | null = null;

    try {
        const blob = new Blob([String(text)], { type: mimeType });
        url = URL.createObjectURL(blob);
        anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename || 'web-xiangqi-export.txt';
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        return true;
    } catch (_) {
        return false;
    } finally {
        anchor?.remove();
        if (url) {
            const objectUrl = url;
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
        }
    }
}
