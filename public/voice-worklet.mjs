const targetRate = 8000;
const blockSize = 960;

class IrisMicrophone extends AudioWorkletProcessor {
    block = new Uint8Array(blockSize);
    offset = 0;
    sum = 0;
    count = 0;
    phase = 0;
    process(inputs) {
        const channel = inputs[0]?.[0];
        if (!channel) return true;
        for (const sample of channel) {
            this.sum += sample;
            this.count++;
            this.phase += targetRate;
            if (this.phase < sampleRate) continue;
            this.phase -= sampleRate;
            const average = Math.max(-1, Math.min(1, this.sum / this.count));
            const encoded = Math.sign(average) * Math.log1p(255 * Math.abs(average)) / Math.log(256);
            this.block[this.offset++] = Math.round((encoded + 1) * 127.5);
            this.sum = this.count = 0;
            if (this.offset === blockSize) {
                this.port.postMessage(this.block, [this.block.buffer]);
                this.block = new Uint8Array(blockSize);
                this.offset = 0;
            }
        }
        return true;
    }
}

registerProcessor('iris-microphone', IrisMicrophone);
