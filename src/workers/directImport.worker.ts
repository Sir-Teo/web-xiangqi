import type { DirectImportRequest, PackedImportResponse } from '../utils/directImport';
import { planMoveLineImport } from '../utils/moveLineImportPlan';
import { validateMoveSequence, validateMoveTree } from '../utils/moveValidation';
import { isXqfFile, parseXqf } from '../utils/xqf';
import { isCcBridgeFile, readCcBridgeGame } from '../utils/cbr';
import { MAX_MOVE_IMPORT_TREE_NODES, MAX_MOVE_IMPORT_UCI_MOVES } from '../utils/moveImport';
import { extractPgnMetadata } from '../utils/gameMetadata';
import { packCollectionGames } from '../utils/moveTreeTransfer';
import { importError } from '../utils/importProblem';
import { fileProblemOf } from '../utils/fileProblem';

self.onmessage = (event: MessageEvent<DirectImportRequest>) => {
    try {
        const request = event.data;
        let response: PackedImportResponse;
        if (request.kind === 'file') {
            const bytes = new Uint8Array(request.bytes);
            if (isXqfFile(bytes) || /\.xqf$/i.test(request.name)) {
                const record = parseXqf(bytes, MAX_MOVE_IMPORT_TREE_NODES, MAX_MOVE_IMPORT_UCI_MOVES);
                if (!record) throw importError({ code: 'xqfUnreadable' });
                const validation = validateMoveTree(record.moveTree, record.startFen);
                if (!validation.ok) throw importError({ code: 'fileMove', move: String(validation.move), reason: validation.reason });
                response = { kind: 'xqf', record: packCollectionGames([record])[0] };
            } else if (isCcBridgeFile(bytes) || /\.cb[rl]$/i.test(request.name)) {
                // CBR games load like XQF records: the same tree, notes and details.
                const record = readCcBridgeGame(bytes);
                const validation = validateMoveTree(record.moveTree, record.startFen);
                if (!validation.ok) throw importError({ code: 'fileMove', move: String(validation.move), reason: validation.reason });
                response = { kind: 'xqf', record: packCollectionGames([record])[0] };
            } else response = { kind: 'text', text: new TextDecoder().decode(bytes) };
        } else {
            const plan = planMoveLineImport(request.text, request.fen, { validateMoveSequence, validateMoveTree });
            response = { kind: 'plan', plan: plan.kind === 'line' ? packCollectionGames([plan])[0] : plan, metadata: extractPgnMetadata(request.text) };
        }
        self.postMessage(response);
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not read this game.';
        // A CCBridge reader's problem is worded on the page with the file wording.
        const file = fileProblemOf(error);
        const problem = file ? { code: 'file', file, message } : (error as { problem?: unknown } | null)?.problem;
        self.postMessage({ error: message, ...(problem ? { problem } : {}) });
    }
};
