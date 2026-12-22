import { decodeHumanNet, humanMoveProbabilities, type HumanNet, type HumanPosition } from '../utils/humanNet';

export interface HumanMovesRequest { id: number; position: HumanPosition; moves: number[] }
export type HumanMovesReply = { id: number; probabilities: number[] } | { id: number; error: string };

let loading: Promise<HumanNet> | null = null;

async function load(): Promise<HumanNet> {
    const response = await fetch(new URL('../data/humanNet.bin', import.meta.url));
    if (!response.ok) throw new Error(`Human move network: ${response.status}`);
    return decodeHumanNet(new Uint8Array(await response.arrayBuffer()));
}

self.onmessage = async ({ data }: MessageEvent<HumanMovesRequest>) => {
    try {
        const net = await (loading ??= load());
        self.postMessage({ id: data.id, probabilities: humanMoveProbabilities(net, data.position, data.moves) } satisfies HumanMovesReply);
    } catch (error) {
        loading = null; // The next request may find the network.
        self.postMessage({ id: data.id, error: String(error) } satisfies HumanMovesReply);
    }
};
