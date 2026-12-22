import type React from 'react';
import { decorativeIconProps } from './iconProps';

/** Icons only panels and dialogs loaded after first paint use; one in icons.tsx is in the startup bundle. */
export const IconPieceValues = (props: React.SVGProps<SVGSVGElement>) => (
    <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...decorativeIconProps(props)}>
        <circle cx="12" cy="9" r="7" /><rect x="7" y="13" width="10" height="8" rx="3" fill="currentColor" />
    </svg>
);
export const IconUpload = (props: React.SVGProps<SVGSVGElement>) => (
    <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...decorativeIconProps(props)}>
        <path d="M12 21V9" />
        <path d="m7 14 5-5 5 5" />
        <path d="M5 3h14" />
    </svg>
);
