import { useMemo } from 'react';
import { useI18n } from '../i18n/react';
import { useLiveAnalysis } from '../hooks/useLiveAnalysis';
import { CommandPaletteModal } from './CommandPaletteModal';
import { ShortcutSheet } from './ShortcutSheet';
import { buildPaletteCommands, type PaletteContext, type PaletteEngineFields, type PaletteHostContext } from './paletteCommands';

type EngineCommandState = Pick<PaletteContext, PaletteEngineFields>;

function sameEngineCommandState(left: EngineCommandState, right: EngineCommandState) {
  const a = left.topAnalysisMoves;
  const b = right.topAnalysisMoves;
  return left.canKeepBestLine === right.canKeepBestLine && left.canPlayBestMove === right.canPlayBestMove
    && (a === b || (!!a && !!b && a.length === b.length && a.every((move, index) => move === b[index])));
}

/** Builds the commands from App's context in the palette's own chunk. */
export function CommandPaletteHost({ context, onClose }: { context: PaletteHostContext; onClose: () => void }) {
  const { t } = useI18n();
  const engine = useLiveAnalysis(context.liveAnalysis, (reading): EngineCommandState => {
    const topAnalysisMoves = reading.top?.moves ?? null;
    const canPlayBestMove = context.canPlayEngineMove && Boolean(topAnalysisMoves?.[0]);
    return {
      topAnalysisMoves,
      canPlayBestMove,
      canKeepBestLine: context.isReady && canPlayBestMove && context.reviewStatus !== 'running'
        && !context.isAnalysisLineKept(topAnalysisMoves ?? []),
    };
  }, sameEngineCommandState);
  const commands = useMemo(() => buildPaletteCommands({ ...context, ...engine }, t), [context, engine, t]);
  if (context.shortcutsOnly) return <ShortcutSheet commands={commands} onClose={onClose} />;
  return <CommandPaletteModal open commands={commands} onClose={onClose} />;
}
