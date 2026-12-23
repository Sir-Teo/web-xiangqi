import { useEffect } from 'react';
import type { PvLine } from '../../hooks/useEngine';
import { useStoreSelector } from '../../hooks/useStoreSelector';
import { useI18n } from '../../i18n/react';
import { ENGINE_STRIP_MAX_LINES, ENGINE_STRIP_MOVES, readEngineStripLines, sameEngineStripLines } from '../../utils/engineLineStrip';
import { parseAnalysisTag } from '../../utils/engineTags';
import { keepLines } from '../../utils/keptLines';
import { describeStandingPlain } from '../../utils/plainEval';
import type { AssistMode } from '../../utils/preferences';
import { localizePvStanding } from '../../utils/pvStanding';
import type { SelectorStore } from '../../utils/selectorStore';
import type { BoardState, Side } from '../../utils/xiangqi';
import { formatLineInStyle, formatLineTokensInStyle, type XiangqiNotationStyle } from '../../utils/xiangqiNotation';
import { MoveLineStrip } from '../Controls/MoveLineStrip';
import '../../i18n/messages/en/panels';

export interface EngineLinesStripProps {
    recommendations: SelectorStore<PvLine[]>;
    /** Only replies to this request are for the board's position. */
    analysisRequestKey: string;
    board: BoardState;
    sideToMove: Side;
    notationStyle: XiangqiNotationStyle;
    assistMode: AssistMode;
    /** A search is queued or running, so an empty strip is waiting rather than idle. */
    searching: boolean;
    /** The lines cannot be played on, e.g. the game is over. */
    disabled: boolean;
    onPlayLine: (moves: string[], count: number) => void;
    /** Highlights a line's arrow on the board while it is pointed at, as the Engine tab does. */
    onSpotlight?: (lineIndex: number | null) => void;
}

/**
 * The top engine lines above the move list, so both are in view at once (the Engine tab keeps
 * the full panel). Each move plays the line up to it.
 */
export function EngineLinesStrip({
    recommendations,
    analysisRequestKey,
    board,
    sideToMove,
    notationStyle,
    assistMode,
    searching,
    disabled,
    onPlayLine,
    onSpotlight,
}: EngineLinesStripProps) {
    const { t } = useI18n();
    const lines = useStoreSelector(
        recommendations,
        (value) => readEngineStripLines(value, analysisRequestKey, sideToMove, ENGINE_STRIP_MAX_LINES),
        sameEngineStripLines,
    );
    useEffect(() => { keepLines(analysisRequestKey, recommendations.getSnapshot().filter((pv) => parseAnalysisTag(pv.searchTag)?.requestKey === analysisRequestKey)); });
    return (
        <section className="engine-lines-strip" aria-label={t('panels.lines.label')} data-testid="engine-lines-strip">
            {lines.length === 0 ? (
                <p className="engine-lines-empty" role="status">{t(searching ? 'strip.thinking' : 'strip.waiting')}</p>
            ) : lines.map((line) => {
                const i = line.rank;
                const standing = assistMode === 'pro' ? localizePvStanding(line.standing, t) : describeStandingPlain(line.standing, t);
                const scoreLabel = t('panels.common.redPovScore', { score: line.scoreText });
                const depthLabel = line.depth ? t('panels.engine.depthLower', { depth: line.depth }) : t('panels.engine.depthPending');
                const { tokens, remaining } = formatLineTokensInStyle(board, line.moves, notationStyle, ENGINE_STRIP_MOVES);
                const movesText = line.moves.length ? formatLineInStyle(board, line.moves, notationStyle, ENGINE_STRIP_MOVES) : '';
                return (
                    <div
                        key={i}
                        className="engine-strip-line"
                        role="group"
                        aria-label={t('panels.engine.lineGroupLabel', {
                            n: i + 1, standing, score: scoreLabel, depth: depthLabel,
                            moves: movesText ? t('panels.engine.movesLabel', { moves: movesText }) : t('panels.engine.noMovesLabel'),
                        })}
                        onMouseEnter={onSpotlight && (() => onSpotlight(i))}
                        onMouseLeave={onSpotlight && (() => onSpotlight(null))}
                        data-testid={`engine-strip-line-${i}`}
                    >
                        <span className={`engine-strip-score engine-strip-score-${line.tone}`} title={scoreLabel} data-testid={`engine-strip-score-${i}`}>
                            {line.scoreText}
                        </span>
                        <span className={`engine-strip-standing${line.standing === 'Best' ? ' engine-strip-standing-best' : ''}`}>
                            {standing}
                            {assistMode === 'pro' && line.depth ? <span className="engine-strip-depth"> · {line.depth}</span> : null}
                        </span>
                        <span className="engine-strip-moves">
                            <MoveLineStrip
                                tokens={tokens}
                                remaining={remaining}
                                disabled={disabled}
                                onPlay={(count) => onPlayLine(line.moves, count)}
                                title={(_, token) => t('panels.engine.playUpToTitle', { move: token })}
                                ariaLabel={(moveIndex, token) => t('panels.engine.playUpToLabel', { n: i + 1, index: moveIndex + 1, move: token })}
                                testId={(moveIndex) => `engine-strip-${i}-move-${moveIndex}`}
                                emptyText={t('panels.engine.noMovesYet')}
                            />
                        </span>
                    </div>
                );
            })}
        </section>
    );
}
