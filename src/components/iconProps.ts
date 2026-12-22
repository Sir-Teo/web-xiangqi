import type React from 'react';

export function decorativeIconProps(props: React.SVGProps<SVGSVGElement>): React.SVGProps<SVGSVGElement> {
    return {
        'aria-hidden': true,
        focusable: 'false',
        ...props,
    };
}
