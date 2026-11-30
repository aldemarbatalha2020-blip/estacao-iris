import { createEncoder } from './voice-codec.mjs';

class IrisMicrophone extends AudioWorkletProcessor {
    encode = createEncoder(sampleRate, block => this.port.postMessage(block, [block.buffer]));

    process(inputs) {
        const channel = inputs[0]?.[0];
        if (channel) this.encode(channel);
        return true;
    }
}

registerProcessor('iris-microphone', IrisMicrophone);
