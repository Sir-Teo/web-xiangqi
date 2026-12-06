/** Shared keyboard focus handling for the app's dialogs. */
import { isComposingKey } from './keyboard';

/** Keep the beginning of a long dialog and its initial focus in view. */
export function focusDialogStart(
    container: HTMLElement | null,
    primaryAction: HTMLElement | null,
    heading: HTMLElement | null,
): void {
    if (!container) return;
    const target = container.scrollHeight > container.clientHeight + 1 ? heading : primaryAction;
    target?.focus({ preventScroll: true });
}

/** Candidate controls; visibility and actual tab stops are checked below. */
export const DIALOG_FOCUSABLE_SELECTOR = [
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    'a[href]',
    'summary',
    '[tabindex]:not([tabindex="-1"])',
].join(',');

/**
 * Focusable elements of `container` in tab order, minus hidden ones that match the
 * selector but cannot take focus (they would be dead stops at either end).
 */
export function getDialogFocusableElements(container: HTMLElement): HTMLElement[] {
    return Array.from(container.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE_SELECTOR))
        .filter((element) => {
            if (element.tabIndex < 0 || element.matches(':disabled') || element.closest('[inert]')) return false;
            // Chromium can give controls in a closed <details> layout boxes; prefer
            // checkVisibility, then fall back to geometry and CSS.
            if (typeof element.checkVisibility === 'function' && !element.checkVisibility()) return false;
            if (!element.getClientRects().length) return false;
            const style = window.getComputedStyle(element);
            return style.visibility !== 'hidden' && style.visibility !== 'collapse';
        });
}

/**
 * Keydown handler that keeps Tab focus inside `container`. Focus outside the dialog
 * (e.g. on `body` after a click on chrome) is pulled back to the end Tab was heading for.
 */
export function keepTabWithin(container: HTMLElement | null, event: KeyboardEvent): void {
    // Option+Tab remains available for macOS full keyboard navigation.
    if (event.key !== 'Tab' || event.defaultPrevented || event.ctrlKey || event.metaKey || isComposingKey(event) || !container) return;
    const focusable = getDialogFocusableElements(container);
    if (focusable.length === 0) {
        event.preventDefault();
        container.focus({ preventScroll: true });
        return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    // A long dialog first focuses its title (tabindex=-1); treat that as outside the cycle too.
    const outsideTabOrder = !focusable.some(element => element === active);
    if (event.shiftKey && (outsideTabOrder || active === first)) {
        event.preventDefault();
        // Focus can leave a control partly clipped in a scrolling dialog.
        last.focus();
        last.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else if (!event.shiftKey && (outsideTabOrder || active === last)) {
        event.preventDefault();
        first.focus();
        first.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
}
