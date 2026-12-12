/**
 * Asking chessdb.cn: the book, its line and its repetition ruling, each fetched, bounded
 * and parsed. Loaded on idle; the hooks wait out a debounce first, so it is ready by then.
 */
import { MAX_CLOUD_RESPONSE_BYTES, readCloudResponse } from './cloudResponse';
import { CLOUD_BOOK_ENDPOINT, type CloudBookMove, type CloudBookReading } from './cloudBook';
import { buildCloudPvUrl, parseCloudPvResponse } from './cloudPv';
import type { CloudRuleMove, CloudRuleReading, CloudRuleVerdict } from './cloudRule';

const UCI_MOVE = /^[a-i][0-9][a-i][0-9]$/;

export function buildCloudBookUrl(fen: string): string {
    const url = new URL(CLOUD_BOOK_ENDPOINT);
    url.searchParams.set('action', 'queryall');
    url.searchParams.set('board', fen.trim());
    return url.toString();
}

/**
 * `move:c3c4,score:1,rank:2,note:! (44-02),winrate:50.08|move:...`
 *
 * Fields split only on commas that start a known key, so free-text notes survive.
 * Non-move-list replies ("unknown", "invalid board", "checkmate", ...) map to a status.
 */
export function parseCloudBookResponse(text: string): CloudBookReading {
    const raw = String(text ?? '');
    // Bound direct parser calls too, before allocating.
    if (raw.length > MAX_CLOUD_RESPONSE_BYTES) return { status: 'unreadable' };
    const body = raw.trim();
    if (!body) return { status: 'unreadable' };
    const lowered = body.toLowerCase();
    if (lowered === 'unknown' || lowered === 'nobestmove') return { status: 'unknown' };
    if (lowered.startsWith('invalid')) return { status: 'invalid' };
    if (lowered === 'checkmate' || lowered === 'stalemate') return { status: 'terminal' };
    if (!lowered.startsWith('move:')) return { status: 'unreadable' };

    const moves: CloudBookMove[] = [];
    for (const entry of body.split('|')) {
        const fields = new Map<string, string>();
        for (const part of entry.split(/,(?=(?:move|score|rank|note|winrate):)/)) {
            const colon = part.indexOf(':');
            if (colon < 0) continue;
            fields.set(part.slice(0, colon).trim(), part.slice(colon + 1).trim());
        }
        const uci = (fields.get('move') ?? '').toLowerCase();
        if (!UCI_MOVE.test(uci)) continue;
        const scoreRaw = fields.get('score') ?? '';
        const rankRaw = fields.get('rank') ?? '';
        const score = Number(scoreRaw);
        const rank = Number(rankRaw);
        if (!/^-?\d+$/.test(scoreRaw) || !Number.isSafeInteger(score)
            || !/^[012]$/.test(rankRaw)) continue;
        const winrateRaw = fields.get('winrate');
        const winrate = winrateRaw === undefined || winrateRaw === '' ? Number.NaN : Number(winrateRaw);
        moves.push({
            uci,
            score,
            rank,
            note: fields.get('note') ?? '',
            winrate: Number.isFinite(winrate) && winrate >= 0 && winrate <= 100 ? winrate : null,
        });
    }
    if (moves.length === 0) return { status: 'unreadable' };
    // The service orders by score already; sort anyway so a worse move is never first.
    moves.sort((a, b) => b.score - a.score);
    return { status: 'ok', moves };
}

export function buildCloudRuleUrl(rootFen: string, moves: string[]): string {
    const url = new URL(CLOUD_BOOK_ENDPOINT);
    url.searchParams.set('action', 'queryrule');
    url.searchParams.set('board', rootFen.trim());
    url.searchParams.set('movelist', moves.join('|'));
    return url.toString();
}

/** `move:f0f1,rule:none|move:e0d0,rule:ban|...` */
export function parseCloudRuleResponse(text: string): CloudRuleReading {
    const raw = String(text ?? '');
    // Bound direct parser calls too, before allocating.
    if (raw.length > MAX_CLOUD_RESPONSE_BYTES) return { status: 'unreadable' };
    const body = raw.trim();
    if (!body) return { status: 'unreadable' };
    const lowered = body.toLowerCase();
    // "unknown" is an answer, not a broken reply that should be retried.
    if (lowered === 'unknown' || lowered === 'nobestmove') return { status: 'unknown' };
    if (lowered.startsWith('invalid')) return { status: 'invalid' };
    if (lowered === 'checkmate' || lowered === 'stalemate') return { status: 'terminal' };
    if (!lowered.startsWith('move:')) return { status: 'unreadable' };

    const moves: CloudRuleMove[] = [];
    for (const entry of body.split('|')) {
        const match = entry.trim().match(/^move:([a-i][0-9][a-i][0-9]),rule:(none|draw|ban)$/i);
        if (!match) continue;
        const uci = match[1].toLowerCase();
        if (!UCI_MOVE.test(uci)) continue;
        moves.push({ uci, rule: match[2].toLowerCase() as CloudRuleVerdict });
    }
    if (moves.length === 0) return { status: 'unreadable' };
    return { status: 'ok', moves };
}

/** The moves the reader needs to know about, in the order the service gave them. */
export function summarizeCloudRule(moves: CloudRuleMove[]): { banned: string[]; drawing: string[] } {
    return {
        banned: moves.filter((move) => move.rule === 'ban').map((move) => move.uci),
        drawing: moves.filter((move) => move.rule === 'draw').map((move) => move.uci),
    };
}

async function readCloud(url: string, signal: AbortSignal): Promise<string> {
    const response = await fetch(url, { signal, cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return readCloudResponse(response);
}

export async function readCloudBook(fen: string, signal: AbortSignal) {
    return parseCloudBookResponse(await readCloud(buildCloudBookUrl(fen), signal));
}

export async function readCloudPv(fen: string, signal: AbortSignal) {
    return parseCloudPvResponse(await readCloud(buildCloudPvUrl(fen), signal));
}

export async function readCloudRule(rootFen: string, moves: string[], signal: AbortSignal) {
    return parseCloudRuleResponse(await readCloud(buildCloudRuleUrl(rootFen, moves), signal));
}
