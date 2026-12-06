let ctx: AudioContext | null = null;

function createCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
        try {
            ctx = new AudioContext();
        } catch {
            return null;
        }
    }
    return ctx;
}

/**
 * Creates the AudioContext at idle: starting the audio device blocks the main thread, so it must
 * not happen inside the first tap. Returns a cancel function.
 */
export function prepareSoundEffects(): () => void {
    if (typeof window === 'undefined' || ctx) return () => {};
    if (typeof window.requestIdleCallback === 'function') {
        const handle = window.requestIdleCallback(() => { createCtx(); });
        return () => window.cancelIdleCallback?.(handle);
    }
    // Safari before 16.4 has no requestIdleCallback.
    const timer = window.setTimeout(() => { createCtx(); }, 1000);
    return () => window.clearTimeout(timer);
}

export function unlockSoundEffects() {
    // Never create the context on a gesture's critical path; a later gesture can resume it.
    const ac = ctx;
    if (!ac) return;
    if (ac.state === 'suspended') {
        ac.resume().catch(() => {});
    }
}

/**
 * Releases the audio device while sound is off (a running context keeps it awake). Suspend, not
 * close, so turning sound back on is a cheap `resume()`.
 */
export function suspendSoundEffects() {
    if (ctx?.state === 'running') ctx.suspend().catch(() => {});
}

function getUnlockedCtx(): AudioContext | null {
    if (!ctx || ctx.state !== 'running') return null;
    return ctx;
}

function playTone(
    frequency: number,
    duration: number,
    type: OscillatorType,
    gain: number,
    decay?: number
) {
    const ac = getUnlockedCtx();
    if (!ac) return;

    const osc = ac.createOscillator();
    const gainNode = ac.createGain();

    osc.connect(gainNode);
    gainNode.connect(ac.destination);

    osc.type = type;
    osc.frequency.setValueAtTime(frequency, ac.currentTime);

    gainNode.gain.setValueAtTime(gain, ac.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + (decay ?? duration));

    osc.start(ac.currentTime);
    osc.stop(ac.currentTime + duration);
}

function playNoise(duration: number, gainValue: number, filterFreq: number) {
    const ac = getUnlockedCtx();
    if (!ac) return;

    const bufferSize = ac.sampleRate * duration;
    const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
    }

    const source = ac.createBufferSource();
    source.buffer = buffer;

    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;

    const gainNode = ac.createGain();
    gainNode.gain.setValueAtTime(gainValue, ac.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + duration);

    source.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(ac.destination);

    source.start(ac.currentTime);
    source.stop(ac.currentTime + duration);
}

export function playMoveSound() {
    playTone(900, 0.04, 'square', 0.18, 0.04);
    playTone(400, 0.08, 'triangle', 0.12, 0.08);
}

export function playCaptureSound() {
    playNoise(0.12, 0.22, 1800);
    playTone(220, 0.1, 'triangle', 0.15, 0.1);
}

export function playCheckSound() {
    playTone(1200, 0.06, 'sine', 0.2, 0.06);
    playTone(1600, 0.08, 'sine', 0.15, 0.08);
}
