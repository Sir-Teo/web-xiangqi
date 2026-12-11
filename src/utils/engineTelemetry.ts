/**
 * Engine stats as text: the depth badge, its one-line summary, and the long form for the
 * title and accessible name. Every stat is optional, so absences are the cases that matter.
 */
import { createTranslator, type Translate } from '../i18n/core';

const englishTranslate: Translate = createTranslator({});

/** What the engine has told us about the search so far. Every field optional. */
export type EngineTelemetryStats = {
  depth?: number;
  seldepth?: number;
  nodes?: number;
  nps?: number;
  hashfull?: number;
  timeMs?: number;
};

/** k/M with at most three figures before the unit and no trailing `.0`. */
export function formatCompactCount(value: number) {
  const normalized = Math.max(0, Math.trunc(value));
  const write = (scaled: number, decimals: number, unit: string) =>
    `${scaled.toFixed(decimals).replace(/\.0$/, '')}${unit}`;

  if (normalized >= 1_000_000) {
    return write(normalized / 1_000_000, normalized >= 10_000_000 ? 0 : 1, 'M');
  }
  if (normalized >= 1_000) {
    const decimals = normalized >= 100_000 ? 0 : 1;
    // Rounding can carry 999,600 to "1000k"; promote to M instead.
    if (Number((normalized / 1_000).toFixed(decimals)) >= 1_000) {
      return write(normalized / 1_000_000, 1, 'M');
    }
    return write(normalized / 1_000, decimals, 'k');
  }
  return `${normalized}`;
}

/**
 * Without a reported depth the badge describes activity: node counts and a configured
 * target are not depth readings, and seldepth may arrive without depth.
 */
export function formatEngineDepthLabel(
  stats: EngineTelemetryStats | null,
  isSearchQueued: boolean,
  isSearching: boolean,
  isReady: boolean,
  t: Translate = englishTranslate,
) {
  if (typeof stats?.depth !== 'number') {
    if (typeof stats?.seldepth === 'number') return `S${stats.seldepth}`;
    if (isSearchQueued) return t('panels.telemetry.queued');
    if (isSearching) return t('panels.telemetry.pending');
    if (stats) return t('panels.telemetry.noDepth');
    return t(isReady ? 'panels.telemetry.idle' : 'panels.telemetry.booting');
  }

  const depth = stats.depth;
  const seldepth = stats?.seldepth;
  if (seldepth && seldepth > depth) {
    return `D${depth}/S${seldepth}`;
  }
  return `D${depth}`;
}

/** At most two figures, because this line sits under the badge in a narrow card. */
export function formatEngineTelemetry(
  stats: EngineTelemetryStats | null,
  isSearchQueued: boolean,
  isSearching: boolean,
  t: Translate = englishTranslate,
) {
  if (!stats) {
    if (isSearchQueued) return t('panels.telemetry.queuedLower');
    return t(isSearching ? 'panels.telemetry.waitingForData' : 'panels.telemetry.noSearchData');
  }

  const parts: string[] = [];
  if (typeof stats.nps === 'number') {
    // A shorter form where a language's full unit would wrap the narrow card.
    parts.push(t('panels.telemetry.npsShort', { count: formatCompactCount(stats.nps) }));
  } else if (typeof stats.nodes === 'number') {
    parts.push(t('panels.telemetry.nodes', { count: formatCompactCount(stats.nodes) }));
  }
  if (typeof stats.hashfull === 'number') {
    parts.push(t('panels.telemetry.hash', { percent: Math.round(stats.hashfull / 10) }));
  }
  if (parts.length === 0 && typeof stats.timeMs === 'number') {
    parts.push(`${stats.timeMs}ms`);
  }

  return parts.length > 0 ? parts.slice(0, 2).join(' · ') : t('panels.telemetry.noTimingData');
}

/** The long form, for a title and an accessible name: everything the engine said. */
export function formatEngineTelemetryDetail(
  stats: EngineTelemetryStats | null,
  isSearchQueued: boolean,
  isSearching: boolean,
  isReady: boolean,
  t: Translate = englishTranslate,
) {
  if (!stats) {
    return t('panels.telemetry.summaryEmpty', {
      depth: formatEngineDepthLabel(stats, isSearchQueued, isSearching, isReady, t),
      summary: formatEngineTelemetry(stats, isSearchQueued, isSearching, t),
    });
  }

  const parts = [formatEngineDepthLabel(stats, isSearchQueued, isSearching, isReady, t)];
  if (typeof stats.nodes === 'number') {
    parts.push(t('panels.telemetry.nodes', { count: formatCompactCount(stats.nodes) }));
  }
  if (typeof stats.nps === 'number') {
    parts.push(t('panels.telemetry.nps', { count: formatCompactCount(stats.nps) }));
  }
  if (typeof stats.hashfull === 'number') {
    parts.push(t('panels.telemetry.hash', { percent: Math.round(stats.hashfull / 10) }));
  }
  if (typeof stats.timeMs === 'number') {
    parts.push(`${stats.timeMs}ms`);
  }
  return t('panels.telemetry.summary', { parts: parts.join(' · ') });
}
