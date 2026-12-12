import type { MoveLineImportPlan } from './moveLineImportPlan';
import type { XqfRecord } from './xqf';
import type { GameMetadata } from './gameMetadata';
import { inflateMoveTree, type PackedGame } from './moveTreeTransfer';
import { importError, setFileProblemWords, type ImportProblem } from './importProblem';
import { fileProblemText } from './fileProblem';

setFileProblemWords(fileProblemText);

type LinePlan = Extract<MoveLineImportPlan, { kind: 'line' }>;
export type DirectImportRequest = { kind: 'file'; bytes: ArrayBuffer; name: string } | { kind: 'plan'; text: string; fen: string };
export type DirectImportResponse = { kind: 'text'; text: string } | { kind: 'xqf'; record: XqfRecord } | { kind: 'plan'; plan: MoveLineImportPlan; metadata?: GameMetadata };
export type PackedImportResponse = { kind: 'text'; text: string } | { kind: 'xqf'; record: PackedGame<XqfRecord> } | { kind: 'plan'; plan: Exclude<MoveLineImportPlan, LinePlan> | PackedGame<LinePlan>; metadata?: GameMetadata };

export function readDirectImport(request: DirectImportRequest, signal: AbortSignal): Promise<DirectImportResponse> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) { reject(importError({ code: 'cancelled' })); return; }
        const worker = new Worker(new URL('../workers/directImport.worker.ts', import.meta.url), { type: 'module' });
        let finished = false;
        const clean = () => { finished = true; worker.terminate(); clearTimeout(timer); signal.removeEventListener('abort', cancel); };
        const fail = (problem: ImportProblem, message?: string) => {
            if (finished) return;
            clean();
            reject(message ? Object.assign(new Error(message), { problem }) : importError(problem));
        };
        const succeed = (response: DirectImportResponse) => { clean(); resolve(response); };
        const cancel = () => fail({ code: 'cancelled' });
        const timer = setTimeout(() => fail({ code: 'timeout' }), 30_000);
        signal.addEventListener('abort', cancel, { once: true });
        worker.onerror = event => { event.preventDefault(); fail({ code: 'readerFailed' }); };
        worker.onmessageerror = () => fail({ code: 'unreadable' });
        worker.onmessage = (event: MessageEvent<PackedImportResponse | { error: string; problem?: ImportProblem }>) => {
            if (finished) return;
            try {
                const data = event.data;
                if (!data || typeof data !== 'object') throw new Error();
                if ('error' in data) {
                    if (typeof data.error !== 'string' || !data.error) fail({ code: 'unreadable' });
                    else fail(data.problem && typeof data.problem === 'object' ? data.problem : { code: 'other', message: data.error }, data.error);
                    return;
                }
                if ((request.kind === 'plan') !== (data.kind === 'plan')) throw new Error();
                if (data.kind === 'text' && typeof data.text === 'string') {
                    succeed(data);
                } else if (data.kind === 'xqf' && data.record && Array.isArray(data.record.moves) && Array.isArray(data.record.flatMoveTree)) {
                    const { flatMoveTree, ...record } = data.record;
                    succeed({ kind: 'xqf', record: { ...record, moveTree: inflateMoveTree(flatMoveTree) } });
                } else if (data.kind === 'plan' && data.plan && typeof data.plan === 'object') {
                    if (data.plan.kind === 'line' && Array.isArray(data.plan.moves) && Array.isArray(data.plan.flatMoveTree)
                        && Array.isArray(data.plan.notationRejected) && Array.isArray(data.plan.dhtmlComments)) {
                        const { flatMoveTree, ...plan } = data.plan;
                        succeed({ ...data, plan: { ...plan, moveTree: inflateMoveTree(flatMoveTree) } });
                    } else if ((data.plan.kind === 'diagram' && typeof data.plan.startFen === 'string')
                        || (data.plan.kind === 'error' && typeof data.plan.message === 'string')) {
                        succeed({ ...data, plan: data.plan });
                    } else throw new Error();
                } else throw new Error();
            } catch { fail({ code: 'unreadable' }); }
        };
        try { worker.postMessage(request, request.kind === 'file' ? [request.bytes] : []); }
        catch { fail({ code: 'sendFailed' }); }
    });
}
