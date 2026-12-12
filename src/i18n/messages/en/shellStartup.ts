import { registerEnglish } from '../../englishRegistry';

/** The shell keys that startup code shows, so `shell.ts` can load with the code that needs it. */
export const shellStartup = {
    // A picture of the position (`utils/boardImageCommand.ts`), from the phone menu and the palette.
    'shell.image.download': 'Download PNG',
    'shell.image.downloadHint': 'A picture of this position',
    'shell.image.copy': 'Copy image',
    'shell.image.copyHint': 'A picture of this position, to paste into a chat or a document',
    'shell.image.copyUnsupported': 'This browser cannot copy pictures; download the PNG instead',
} as const;

registerEnglish(shellStartup);
