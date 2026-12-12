/**
 * Copying to the clipboard. Only the export actions copy, and they load after first paint, so
 * this stays out of the download helpers in fileOutput.ts that first paint imports.
 */

/**
 * Copies text to clipboard, returning a promise that resolves to true on success.
 */
let clipboardRequestVersion = 0;

export async function copyToClipboard(text: string): Promise<boolean> {
    const request = ++clipboardRequestVersion;
    const value = String(text);
    const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
    try {
        if (clipboard?.writeText) {
            await clipboard.writeText(value);
            return true;
        }
    } catch (_) {
        // Fall through to the selection-based fallback below.
    }

    // A delayed permission denial must not copy old text over a newer request.
    if (request !== clipboardRequestVersion) return false;
    return copyToClipboardWithSelection(value, request);
}

function copyToClipboardWithSelection(text: string, request: number): boolean {
    if (typeof document === 'undefined' || !document.body) return false;

    const previousActive = typeof HTMLElement !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const selection = document.getSelection?.();
    const ranges: Range[] = [];
    if (selection) {
        for (let i = 0; i < selection.rangeCount; i += 1) {
            ranges.push(selection.getRangeAt(i));
        }
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '0';
    textarea.style.width = '1px';
    textarea.style.height = '1px';
    textarea.style.padding = '0';
    textarea.style.border = '0';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';

    document.body.appendChild(textarea);
    textarea.focus({ preventScroll: true });
    textarea.select();

    try {
        return request === clipboardRequestVersion && Boolean(document.execCommand?.('copy'));
    } catch (_) {
        return false;
    } finally {
        textarea.remove();
        if (selection) {
            selection.removeAllRanges();
            for (const range of ranges) {
                selection.addRange(range);
            }
        }
        previousActive?.focus({ preventScroll: true });
    }
}
