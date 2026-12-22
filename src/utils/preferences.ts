/**
 * Stored preferences. A malformed record parses as empty and an unreadable key is dropped, so one
 * bad value never costs the rest.
 */
import type { BoardOrientation } from '../components/Board/Board';
import type { AiSpeed } from '../components/Controls/WatchControls';
import { isAiStrength, type AiStrength } from './aiOpponent';
import { isNotationStyle, type XiangqiNotationStyle } from './xiangqiNotation';
import { isPieceStyle, type PieceStyle } from './pieceStyle';
import { isBoardTheme, isMoveAnimation, isPieceSet, type BoardTheme, type MoveAnimation, type PieceSet } from './boardLook';
import { formatPgnTimeControl, parseTimeControl } from './timeControl';
import { PREFERENCES_STORAGE_KEY, readVersionedStorage } from './storageKeys';
import { isLocale, type Locale } from '../i18n/core';

export type AssistMode = 'coach' | 'pro';
export type AnalysisEngineMode = 'stable' | 'optimized';
export type PvLineCount = 1 | 3 | 5;
/** The tier's bounded budget, or until stopped. */
export type DeepSearchMode = 'bounded' | 'infinite';

export const MAX_PREFERENCES_JSON_LENGTH = 4096;

export type StoredPreferences = {
  uiDensity?: 'comfortable' | 'compact';
  assistMode?: AssistMode;
  orientation?: BoardOrientation;
  showArrows?: boolean;
  soundEnabled?: boolean;
  searchDepth?: number;
  engineHashMB?: number;
  engineThreads?: number;
  analysisEngineMode?: AnalysisEngineMode;
  enginePvLineCount?: PvLineCount;
  aiStrength?: AiStrength;
  aiPlaysHuman?: boolean;
  aiSpeed?: AiSpeed;
  notationStyle?: XiangqiNotationStyle;
  pieceStyle?: PieceStyle;
  deepSearchMode?: DeepSearchMode;
  cloudBookEnabled?: boolean;
  /** Absent means follow the browser. */
  locale?: Locale;
  /** Absent means dark. */
  theme?: ThemeChoice;
  /** Absent means the wood board, the drawn pieces and normal speed. */
  boardTheme?: BoardTheme;
  pieceSet?: PieceSet;
  moveAnimation?: MoveAnimation;
  /** The New Game dialog's last time control, in PGN form ("600+5"), or 'none'. */
  timeControl?: string;
};

export type ThemeChoice = 'dark' | 'light' | 'system';

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === 'dark' || value === 'light' || value === 'system';
}

export function isAssistMode(value: unknown): value is AssistMode {
  return value === 'coach' || value === 'pro';
}

export function isBoardOrientation(value: unknown): value is BoardOrientation {
  return value === 'red' || value === 'black';
}

export function isAnalysisEngineMode(value: unknown): value is AnalysisEngineMode {
  return value === 'stable' || value === 'optimized';
}

export function isAiSpeed(value: unknown): value is AiSpeed {
  return value === 'slow' || value === 'normal' || value === 'fast' || value === 'step';
}

export function isDeepSearchMode(value: unknown): value is DeepSearchMode {
  return value === 'bounded' || value === 'infinite';
}

/** 'none' or a time control the New Game dialog offers, in PGN form. */
export function normalizeTimeControlChoice(value: unknown): string | undefined {
  if (value === 'none') return value;
  const control = parseTimeControl(value);
  return control ? formatPgnTimeControl(control) : undefined;
}

export function isPvLineCount(value: unknown): value is PvLineCount {
  return value === 1 || value === 3 || value === 5;
}

/** Only numbers and numeric strings; `Number(null)` and `Number(true)` are finite too. */
function asFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'string') {
    if (value.trim() === '') return undefined;
  } else if (typeof value !== 'number') {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function normalizeStoredPreferencesValue(raw: string | null): StoredPreferences {
  if (!raw) return {};
  try {
    if (raw.length > MAX_PREFERENCES_JSON_LENGTH) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const record = parsed as Record<string, unknown>;
    const searchDepth = asFiniteNumber(record.searchDepth);
    const engineHashMB = asFiniteNumber(record.engineHashMB);
    const engineThreads = asFiniteNumber(record.engineThreads);
    return {
      uiDensity: record.uiDensity === 'comfortable' || record.uiDensity === 'compact' ? record.uiDensity : undefined,
      assistMode: isAssistMode(record.assistMode) ? record.assistMode : undefined,
      orientation: isBoardOrientation(record.orientation) ? record.orientation : undefined,
      showArrows: typeof record.showArrows === 'boolean' ? record.showArrows : undefined,
      soundEnabled: typeof record.soundEnabled === 'boolean' ? record.soundEnabled : undefined,
      searchDepth: searchDepth === undefined ? undefined : Math.max(1, Math.min(24, Math.trunc(searchDepth))),
      // Not clamped: resolveEngineBootConfig validates against this machine's tier.
      engineHashMB: engineHashMB === undefined ? undefined : Math.trunc(engineHashMB),
      engineThreads: engineThreads === undefined ? undefined : Math.trunc(engineThreads),
      analysisEngineMode: isAnalysisEngineMode(record.analysisEngineMode) ? record.analysisEngineMode : undefined,
      enginePvLineCount: isPvLineCount(record.enginePvLineCount) ? record.enginePvLineCount : undefined,
      aiStrength: isAiStrength(record.aiStrength) ? record.aiStrength : undefined,
      aiPlaysHuman: typeof record.aiPlaysHuman === 'boolean' ? record.aiPlaysHuman : undefined,
      aiSpeed: isAiSpeed(record.aiSpeed) ? record.aiSpeed : undefined,
      notationStyle: isNotationStyle(record.notationStyle) ? record.notationStyle : undefined,
      pieceStyle: isPieceStyle(record.pieceStyle) ? record.pieceStyle : undefined,
      deepSearchMode: isDeepSearchMode(record.deepSearchMode) ? record.deepSearchMode : undefined,
      cloudBookEnabled: typeof record.cloudBookEnabled === 'boolean' ? record.cloudBookEnabled : undefined,
      locale: isLocale(record.locale) ? record.locale : undefined,
      theme: isThemeChoice(record.theme) ? record.theme : undefined,
      boardTheme: isBoardTheme(record.boardTheme) ? record.boardTheme : undefined,
      pieceSet: isPieceSet(record.pieceSet) ? record.pieceSet : undefined,
      moveAnimation: isMoveAnimation(record.moveAnimation) ? record.moveAnimation : undefined,
      timeControl: normalizeTimeControlChoice(record.timeControl),
    };
  } catch {
    return {};
  }
}

export function readStoredPreferences(): StoredPreferences {
  if (typeof window === 'undefined') return {};
  try {
    const raw = readVersionedStorage(PREFERENCES_STORAGE_KEY);
    return normalizeStoredPreferencesValue(raw);
  } catch {
    return {};
  }
}

export function writeStoredPreferences(preferences: StoredPreferences) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // best effort
  }
}

export function clearStoredPreferences() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PREFERENCES_STORAGE_KEY);
  } catch {
    // best effort
  }
}
