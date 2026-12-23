import { useState } from 'react';
import { IconChevronRight } from '../icons';

/** The phone's notice: one line until tapped, then the whole reason. The app's live region reads it out. */
export function MobileRequestNotice({ tone, text, detail }: { tone: string; text: string; detail: string }) {
  const [open, setOpen] = useState(false);
  return (
    <button type="button" className={`mobile-request-notice mobile-request-notice-${tone}`} data-testid="mobile-request-notice"
      title={detail} aria-expanded={open} onClick={() => setOpen(value => !value)}>
      <span className={`status-dot ${tone}`} aria-hidden="true" />
      <span>{open ? detail : text}</span>
      <IconChevronRight aria-hidden="true" />
    </button>
  );
}
