import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultMix, normalizeMix } from '../public/soundscape.mjs';
import { createEncoder, decodeVoice, VOICE_SAMPLES } from '../public/voice-codec.mjs';
import { microphoneError, voiceLabels } from '../public/voice.mjs';

test('áudio: volumes inválidos são normalizados sem confundir trilha e voz',()=>{
    assert.deepEqual(normalizeMix({ music:-4,effects:2,voice:NaN }),{music:0,effects:1,voice:defaultMix.voice});
    assert.deepEqual(normalizeMix({effects:0,voice:.2}),{music:defaultMix.music,effects:0,voice:.2});
});
test('áudio: captura móvel de 48 kHz preserva o sinal em pacotes aceitos pelo servidor',()=>{
    let received;
    const encode=createEncoder(48000,block=>{received=block;});
    const sample=Float32Array.from({length:VOICE_SAMPLES*6},(_,i)=>Math.sin(i*.071)*.22);
    for(let i=0;i<sample.length;i+=128)encode(sample.subarray(i,i+128));
    assert.equal(received.length,960);
    assert.equal(Buffer.from(received).toString('base64').length,1280);
    const data=new Float32Array(960);
    assert.ok(decodeVoice(Buffer.from(received).toString('latin1'),data)>.18);
});
test('microfone: erro móvel e estado de confirmação são distintos',()=>{
    assert.match(microphoneError({name:'NotAllowedError'},true),/Android/);
    assert.match(microphoneError({name:'NotFoundError'}),/Nenhum/);
    assert.notEqual(voiceLabels.connecting,voiceLabels.on);
});
