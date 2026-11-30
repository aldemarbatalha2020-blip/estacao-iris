import { createEncoder, decodeVoice, VOICE_RATE, VOICE_SAMPLES } from './voice-codec.mjs';

export function createVoice({ getAudio, send, notify, status }) {
    const schedules = new Map();
    let microphone, source, capture, silent, output, outputContext;
    let phase = 'off', generation = 0, outgoing = 0, firstFrameTimer;
    let hidden = document.hidden;

    function clear() {
        for (const channel of schedules.values()) for (const node of channel.sources) node.stop();
        schedules.clear();
        status('');
    }

    function disconnectCapture() {
        if (capture?.port) {
            capture.port.onmessage = null;
            capture.port.close();
        } else if (capture) capture.onaudioprocess = null;
        source?.disconnect();
        capture?.disconnect();
        capture = undefined;
    }

    function stop() {
        const wasOn = phase !== 'off';
        generation++;
        phase = 'off';
        clearTimeout(firstFrameTimer);
        disconnectCapture();
        for (const track of microphone?.getTracks() ?? []) track.stop();
        silent?.disconnect();
        microphone = source = silent = undefined;
        if (wasOn) void send({ enabled: false }).catch(() => {});
    }

    function setHidden(value) {
        hidden = value;
        const track = microphone?.getAudioTracks()[0];
        if (track) track.enabled = !hidden;
        if (!hidden && phase !== 'off') getAudio();
    }

    function receive({ from, name, audio }) {
        const context = getAudio(false);
        if (context?.state !== 'running' || typeof audio !== 'string' || audio.length !== 1280) return;
        if (outputContext !== context) {
            outputContext = context;
            output = context.createDynamicsCompressor();
            const gain = context.createGain();
            gain.gain.value = 1.7;
            gain.connect(output).connect(context.destination);
            output = gain;
        }
        const time = context.currentTime;
        const channel = schedules.get(from) ?? { next: 0, sources: new Set() };
        if (channel.next > time + 0.34) return;
        if (channel.next < time) channel.next = time + 0.045;
        const buffer = context.createBuffer(1, VOICE_SAMPLES, VOICE_RATE);
        if (decodeVoice(atob(audio), buffer.getChannelData(0)) > 0.017) status(name);
        const node = context.createBufferSource();
        node.buffer = buffer;
        node.connect(output);
        node.start(channel.next);
        channel.next += buffer.duration;
        channel.sources.add(node);
        schedules.set(from, channel);
        node.onended = () => {
            channel.sources.delete(node);
            if (!channel.sources.size && schedules.get(from) === channel) schedules.delete(from);
        };
    }

    function createFallback(context, onFrame) {
        const processor = context.createScriptProcessor(2048, 1, 1);
        const encode = createEncoder(context.sampleRate, onFrame);
        processor.onaudioprocess = event => encode(event.inputBuffer.getChannelData(0));
        return processor;
    }

    async function toggle() {
        if (phase !== 'off') { stop(); return; }
        const context = getAudio();
        if (!navigator.mediaDevices?.getUserMedia || !context) {
            notify('Abra o jogo em um navegador compatível por HTTPS para usar o microfone.');
            return;
        }
        const attempt = ++generation;
        phase = 'opening';
        let stream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: {
                channelCount: { ideal: 1 }, echoCancellation: true, noiseSuppression: true, autoGainControl: true
            } });
            if (attempt !== generation) return;
            microphone = stream;
            const track = stream.getAudioTracks()[0];
            if (track?.readyState !== 'live') throw new Error('Microfone indisponível.');
            setHidden(document.hidden);
            track.addEventListener('ended', () => {
                if (attempt !== generation) return;
                stop();
                notify('O microfone foi desconectado. Toque para ligar novamente.');
            }, { once: true });
            source = context.createMediaStreamSource(stream);
            silent = context.createGain();
            silent.gain.value = 0;
            silent.connect(context.destination);
            const onFrame = block => {
                if (attempt !== generation || hidden) return;
                if (phase === 'opening') {
                    clearTimeout(firstFrameTimer);
                    phase = 'connecting';
                    void send({ enabled: true }).then(result => {
                        if (attempt !== generation) return;
                        if (result?.enabled !== true) throw new Error('Microfone indisponível nesta rodada.');
                        phase = 'on';
                    }).catch(error => {
                        if (attempt !== generation) return;
                        stop();
                        notify(error.message || 'Não foi possível conectar o microfone.');
                    });
                }
                if (phase !== 'on' || outgoing >= 2) return;
                outgoing++;
                void send({ audio: btoa(String.fromCharCode(...block)) }).catch(() => {}).finally(() => outgoing--);
            };
            let worklet = false;
            if (context.audioWorklet && typeof AudioWorkletNode === 'function') {
                try {
                    await context.audioWorklet.addModule('/voice-worklet.mjs');
                    if (attempt !== generation) return;
                    capture = new AudioWorkletNode(context, 'iris-microphone', {
                        channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1]
                    });
                    capture.port.onmessage = event => onFrame(event.data);
                    worklet = true;
                } catch {
                    if (attempt !== generation) return;
                }
            }
            if (!worklet) capture = createFallback(context, onFrame);
            source.connect(capture).connect(silent);

            let visibleWait = 0;
            function checkCapture() {
                if (attempt !== generation || phase !== 'opening') return;
                if (!hidden) visibleWait++;
                if (visibleWait >= 3 && worklet) {
                    disconnectCapture();
                    try {
                        capture = createFallback(context, onFrame);
                        source.connect(capture).connect(silent);
                        worklet = false;
                        visibleWait = 0;
                    } catch { visibleWait = 3; worklet = false; }
                }
                if (visibleWait >= 3) {
                    stop();
                    notify('O microfone não enviou áudio. Toque para ligar novamente.');
                    return;
                }
                firstFrameTimer = setTimeout(checkCapture, 1000);
            }
            firstFrameTimer = setTimeout(checkCapture, 1000);
        } catch (error) {
            if (attempt !== generation) return;
            stop();
            notify(error.name === 'NotAllowedError' ? 'Permita o microfone nas configurações do navegador.' :
                'Não foi possível abrir o microfone. Confira se ele está disponível.');
        } finally {
            if (attempt !== generation) for (const track of stream?.getTracks() ?? []) track.stop();
        }
    }

    return { toggle, stop, clear, receive, setHidden, get phase() { return phase; } };
}
