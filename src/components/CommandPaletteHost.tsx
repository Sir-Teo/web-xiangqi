import { useMemo } from 'react';
import { useI18n } from '../i18n/react';
import { CommandPaletteModal } from './CommandPaletteModal';
import { buildPaletteCommands, type PaletteContext } from './paletteCommands';

/** Builds the commands from App's context in the palette's own chunk. */
export function CommandPaletteHost({ context, onClose }: { context: PaletteContext; onClose: () => void }) {
  const { t } = useI18n();
  const commands = useMemo(() => buildPaletteCommands(context, t), [context, t]);
  return <CommandPaletteModal open commands={commands} onClose={onClose} />;
}
