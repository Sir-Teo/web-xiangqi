/**
 * A small network that predicts the move a person would play, from the pieces and the last
 * move. Plain JavaScript, about 35 million multiplications a position, so it runs in
 * workers/humanMoves.worker.ts.
 *
 * Squares are rank * 9 + file from the mover's own side of the board (Black's is turned
 * round). A piece is 1-7 for the mover's R N B A K C P and 8-14 for the other side's.
 */
const SQUARES = 90;
const PLANES = 18;

export interface HumanPosition {
    /** 90 pieces as above, 0 for an empty point. */
    pieces: ArrayLike<number>;
    /** The other side's last move, or null. */
    last: readonly [from: number, to: number] | null;
    /** 0 plays like casual online players, 1 like masters; values between mix them. */
    master: number;
}

interface Layer { weights: Float32Array; bias: Float32Array | null }
interface Norm { scale: Float32Array; shift: Float32Array }
interface Block { norm1: Norm; conv1: Layer; norm2: Norm; conv2: Layer; global: Layer }

export interface HumanNet { channels: number; heads: number; input: Layer; blocks: Block[]; from: Layer; to: Layer; pairs: Float32Array }

export function decodeHumanNet(bytes: Uint8Array): HumanNet {
    if (String.fromCharCode(...bytes.subarray(0, 5)) !== 'XQHM1') throw new Error('Not a human move network');
    const [channels, blockCount, heads] = bytes.subarray(5, 8);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 8;
    const floats = (count: number) => Float32Array.from({ length: count }, () => { at += 4; return view.getFloat32(at - 4, true); });
    const weights = (outputs: number, inputs: number) => {
        const scale = floats(outputs);
        const values = new Float32Array(outputs * inputs);
        for (let index = 0; index < values.length; index++) values[index] = view.getInt8(at++) * scale[Math.floor(index / inputs)];
        return values;
    };
    const layer = (outputs: number, inputs: number, biased = true): Layer => {
        const values = weights(outputs, inputs);
        return { weights: values, bias: biased ? floats(outputs) : null };
    };
    const norm = (): Norm => ({ scale: floats(channels), shift: floats(channels) });
    const net = {
        channels, heads,
        input: layer(channels, PLANES * 9),
        blocks: Array.from({ length: blockCount }, () => ({
            norm1: norm(), conv1: layer(channels, channels * 9, false),
            norm2: norm(), conv2: layer(channels, channels * 9), global: layer(channels, channels),
        })),
        from: layer(heads, channels), to: layer(heads, channels), pairs: weights(SQUARES, SQUARES),
    };
    if (at !== bytes.length) throw new Error('The human move network is damaged');
    return net;
}

/** A 3x3 convolution (weights output, input, row, column) over the 10x9 board, square by square. */
function convolve(source: Float32Array, inputs: number, { weights, bias }: Layer, outputs: number): Float32Array {
    const result = new Float32Array(SQUARES * outputs);
    for (let row = 0; row < 10; row++) for (let column = 0; column < 9; column++) {
        const cell = (row * 9 + column) * outputs;
        for (let output = 0; output < outputs; output++) result[cell + output] = bias ? bias[output] : 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const y = row + dy;
            const x = column + dx;
            if (y < 0 || y > 9 || x < 0 || x > 8) continue;
            const from = (y * 9 + x) * inputs;
            const tap = (dy + 1) * 3 + dx + 1;
            for (let output = 0; output < outputs; output++) {
                let sum = 0;
                for (let input = 0, weight = output * inputs * 9 + tap; input < inputs; input++, weight += 9) sum += source[from + input] * weights[weight];
                result[cell + output] += sum;
            }
        }
    }
    return result;
}

function normalised(source: Float32Array, { scale, shift }: Norm): Float32Array {
    const channels = scale.length;
    return source.map((value, index) => Math.max(0, value * scale[index % channels] + shift[index % channels]));
}

function linear(source: Float32Array, { weights, bias }: Layer, inputs: number): Float32Array {
    const outputs = weights.length / inputs;
    const count = source.length / inputs;
    const result = new Float32Array(count * outputs);
    for (let cell = 0; cell < count; cell++) for (let output = 0; output < outputs; output++) {
        let sum = bias![output];
        for (let input = 0; input < inputs; input++) sum += source[cell * inputs + input] * weights[output * inputs + input];
        result[cell * outputs + output] = sum;
    }
    return result;
}

/** How likely a person is to play each of these moves (`from * 90 + to`); they add up to 1. */
export function humanMoveProbabilities(net: HumanNet, { pieces, last, master }: HumanPosition, moves: readonly number[]): number[] {
    const { channels, heads } = net;
    const planes = new Float32Array(SQUARES * PLANES);
    for (let square = 0; square < SQUARES; square++) {
        planes[square * PLANES] = 1;
        if (pieces[square]) planes[square * PLANES + pieces[square]] = 1;
        planes[square * PLANES + 17] = master;
    }
    last?.forEach((square, index) => { planes[square * PLANES + 15 + index] = 1; });

    let state = convolve(planes, PLANES, net.input, channels);
    for (const block of net.blocks) {
        const inner = convolve(normalised(state, block.norm1), channels, block.conv1, channels);
        const outer = convolve(normalised(inner, block.norm2), channels, block.conv2, channels);
        const mean = new Float32Array(channels);
        state.forEach((value, index) => { mean[index % channels] += value / SQUARES; });
        const global = linear(mean, block.global, channels);
        state = state.map((value, index) => value + outer[index] + global[index % channels]);
    }
    state = state.map((value) => Math.max(0, value));
    const from = linear(state, net.from, channels);
    const to = linear(state, net.to, channels);
    const scores = moves.map((move) => {
        const start = Math.floor(move / SQUARES);
        const end = move % SQUARES;
        let sum = 0;
        for (let head = 0; head < heads; head++) sum += from[start * heads + head] * to[end * heads + head];
        return sum / 8 + net.pairs[move];
    });
    const best = Math.max(...scores);
    const odds = scores.map((score) => Math.exp(score - best));
    const total = odds.reduce((sum, value) => sum + value, 0);
    return odds.map((value) => value / total);
}
