export const VOICE_RATE = 8000;
export const VOICE_SAMPLES = 960;

export function createEncoder(inputRate, emit) {
    let block = new Uint8Array(VOICE_SAMPLES);
    let offset = 0, sum = 0, count = 0, phase = 0;
    return channel => {
        for (const sample of channel) {
            sum += sample;
            count++;
            phase += VOICE_RATE;
            if (phase < inputRate) continue;
            phase -= inputRate;
            const average = Math.max(-1, Math.min(1, sum / count));
            const encoded = Math.sign(average) * Math.log1p(255 * Math.abs(average)) / Math.log(256);
            block[offset++] = Math.round((encoded + 1) * 127.5);
            sum = count = 0;
            if (offset === VOICE_SAMPLES) {
                const ready = block;
                block = new Uint8Array(VOICE_SAMPLES);
                offset = 0;
                emit(ready);
            }
        }
    };
}

export function decodeVoice(bytes, samples) {
    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
        const value = (bytes.charCodeAt(i) - 127.5) / 127.5;
        samples[i] = Math.sign(value) * Math.expm1(Math.abs(value) * Math.log(256)) / 255;
        peak = Math.max(peak, Math.abs(samples[i]));
    }
    return peak;
}
