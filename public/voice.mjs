const RATE = 8000;
const CHUNK = 960;

export function createVoice({ send, notify, status }) {
    let context, microphone, capture, enabled = false, generation = 0, outgoing = 0;
    const schedules = new Map();

    function clear() {
        for (const channel of schedules.values()) for (const source of channel.sources) source.stop();
        schedules.clear();
        status('');
    }

    function close() {
        generation++;
        enabled = false;
        clear();
        for (const track of microphone?.getTracks() ?? []) track.stop();
        capture?.disconnect();
        context?.close().catch(() => {});
        context = microphone = capture = undefined;
    }

    async function toggle() {
        if (enabled) {
            close();
            await send({ enabled: false }).catch(() => {});
            return;
        }
        if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode) {
            notify('A voz precisa de um navegador compatível e de uma conexão HTTPS.');
            return;
        }
        const attempt = ++generation;
        let stream;
        try {
            const audio = new AudioContext();
            context = audio;
            await audio.resume();
            stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
            if (attempt !== generation) return;
            microphone = stream;
            await audio.audioWorklet.addModule('/voice-worklet.mjs');
            if (attempt !== generation) return;
            capture = new AudioWorkletNode(audio, 'iris-microphone', { outputChannelCount: [1] });
            const silent = audio.createGain();
            silent.gain.value = 0;
            capture.connect(silent).connect(audio.destination);
            audio.createMediaStreamSource(stream).connect(capture);
            await send({ enabled: true });
            if (attempt !== generation) return;
            enabled = true;
            capture.port.onmessage = ({ data }) => {
                if (!enabled || outgoing >= 2) return;
                outgoing++;
                send({ audio: btoa(String.fromCharCode(...data)) }).catch(() => {}).finally(() => outgoing--);
            };
        } catch {
            if (attempt === generation) {
                close();
                notify('Não foi possível ligar a voz. Confira a permissão do microfone.');
            }
        } finally {
            if (attempt !== generation) for (const track of stream?.getTracks() ?? []) track.stop();
        }
    }

    function receive({ from, name, audio }) {
        if (!enabled || context?.state !== 'running' || audio.length !== 1280) return;
        const time = context.currentTime;
        const channel = schedules.get(from) ?? { next: 0, sources: new Set() };
        if (channel.next > time + 0.34) return;
        if (channel.next < time) channel.next = time + 0.035;
        const bytes = atob(audio);
        const buffer = context.createBuffer(1, CHUNK, RATE);
        const samples = buffer.getChannelData(0);
        let peak = 0;
        for (let i = 0; i < CHUNK; i++) {
            const value = (bytes.charCodeAt(i) - 127.5) / 127.5;
            samples[i] = Math.sign(value) * Math.expm1(Math.abs(value) * Math.log(256)) / 255;
            peak = Math.max(peak, Math.abs(samples[i]));
        }
        if (peak > 0.045) status(name);
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        source.start(channel.next);
        channel.next += buffer.duration;
        channel.sources.add(source);
        schedules.set(from, channel);
        source.onended = () => {
            channel.sources.delete(source);
            if (!channel.sources.size && schedules.get(from) === channel) schedules.delete(from);
        };
    }

    return { toggle, close, clear, receive, get enabled() { return enabled; } };
}
