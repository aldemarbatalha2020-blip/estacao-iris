import { createEncoder, decodeVoice, VOICE_RATE, VOICE_SAMPLES } from './voice-codec.mjs';

export const voiceLabels = Object.freeze({
    off: 'Ligar mic.', requesting: 'Autorizar mic.…', opening: 'Abrindo mic.…',
    connecting: 'Testando mic.…', on: 'Mic. ligado', paused: 'Mic. pausado'
});

export function microphoneError(error, android = false) {
    switch (error?.name) {
        case 'NotAllowedError':
        case 'SecurityError': return android
            ? 'Microfone bloqueado. No Android, permita o microfone para o Chrome ou para Vharûn nas configurações.'
            : 'Permita o microfone nas configurações deste site.';
        case 'NotFoundError': return 'Nenhum microfone encontrado.';
        case 'NotReadableError':
        case 'AbortError': return 'Não foi possível usar o microfone. Feche outros apps de chamada e confira o acesso ao microfone no Android.';
        default: return 'Não foi possível abrir o microfone. Toque para tentar novamente.';
    }
}

export function createVoice({ getAudio, send, notify, status, change = () => {}, level = () => 1,
    android = /Android/i.test(navigator.userAgent) }) {
    const schedules = new Map();
    let microphone, source, capture, silent, context, output, outputContext;
    let phase = 'off', generation = 0, monitor, backend = '', openedAt = 0;
    const pending=new Set();
    let lastCapture = 0, lastReply = 0, acknowledged = false, needSignature = true, lastActivity = 0;
    let hidden = document.hidden, muted = false, switching = false;
    const cleanups = [];
    const worklets = new WeakMap();
    const now = () => performance.now();

    function setPhase(next) {
        if (phase === next) return;
        phase = next;
        change(next);
    }
    function clear() {
        for (const channel of schedules.values()) for (const node of channel.sources) {try {node.stop();}catch{/* já terminou */}}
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
        clearInterval(monitor);
        for(const remove of cleanups.splice(0)) remove();
        for(const request of pending)request.abort();
        pending.clear();
        disconnectCapture();
        for (const track of microphone?.getTracks() ?? []) track.stop();
        silent?.disconnect();
        microphone = source = silent = context = undefined;
        hidden = document.hidden;
        muted = switching = acknowledged = false;
        needSignature = true;
        setPhase('off');
        if (wasOn) void send({ enabled: false }).catch(() => {});
    }
    function fail(message){stop();notify(message);}
    function resume() {
        if(context?.state!=='running') {
            getAudio();
            void context?.resume().catch(()=>{});
        }
    }
    function setHidden(value) {
        hidden = value;
        const track = microphone?.getAudioTracks()[0];
        if (track) track.enabled = !hidden;
        if(phase==='off'||phase==='requesting') return;
        if(hidden) {
            needSignature=true;
            for(const request of pending)request.abort();
            pending.clear();
            setPhase('paused');
            if(acknowledged) void send({enabled:false}).catch(()=>{});
            return;
        }
        openedAt=lastCapture=lastReply=now();
        resume();
        setPhase(muted?'paused':'opening');
    }

    function receive({ from, name, audio }) {
        const context = getAudio(false);
        if (context?.state !== 'running' || typeof audio !== 'string' || audio.length !== 1280 || level() <= 0) return;
        if (outputContext !== context) {
            outputContext = context;
            const compressor = context.createDynamicsCompressor();
            output = context.createGain();
            output.connect(compressor).connect(context.destination);
        }
        const time = context.currentTime;
        output.gain.setTargetAtTime(level()*1.65,time,.08);
        const channel = schedules.get(from) ?? { next: 0, sources: new Set() };
        if (channel.next > time + 0.40) return;
        if (channel.next < time) channel.next = time + 0.075;
        const buffer = context.createBuffer(1, VOICE_SAMPLES, VOICE_RATE);
        try{ if (decodeVoice(atob(audio), buffer.getChannelData(0)) > 0.017) status(name); }
        catch{return;}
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
    function listen(target,event,fn){
        target.addEventListener(event,fn);
        cleanups.push(()=>target.removeEventListener(event,fn));
    }

    function scripted(onFrame) {
        const processor = context.createScriptProcessor(2048, 1, 1);
        const encode = createEncoder(context.sampleRate, onFrame);
        processor.onaudioprocess = event => encode(event.inputBuffer.getChannelData(0));
        return processor;
    }
    async function worklet(attempt,onFrame) {
        const current=context;
        if(!current.audioWorklet||typeof AudioWorkletNode!=='function') throw Error('AudioWorklet indisponível');
        if(!worklets.has(current)) worklets.set(current,current.audioWorklet.addModule('/voice-worklet.mjs').catch(error=>{
            worklets.delete(current);throw error;
        }));
        await Promise.race([worklets.get(current),new Promise((_,reject)=>setTimeout(()=>reject(Error('Áudio não carregou')),2800))]);
        if(attempt!==generation) return null;
        const node=new AudioWorkletNode(current,'iris-microphone',{
            channelCount:1,channelCountMode:'explicit',outputChannelCount:[1]
        });
        node.port.onmessage=event=>onFrame(event.data);
        return node;
    }

    async function openCapture(kind,attempt,onFrame) {
        switching=true;
        if(capture)disconnectCapture();
        try{
            const next=kind==='script'?scripted(onFrame):await worklet(attempt,onFrame);
            if(attempt!==generation||!next){next?.disconnect();return false;}
            capture=next;backend=kind;
            openedAt=lastCapture=now();
            source.connect(capture).connect(silent);
            resume();
            return true;
        }catch{return false;}
        finally{ if(attempt===generation)switching=false; }
    }

    async function toggle() {
        if (phase !== 'off') { stop(); return; }
        if (!navigator.mediaDevices?.getUserMedia) {
            notify('Abra o endereço HTTPS do jogo no Chrome ou no app para usar o microfone.');
            return;
        }
        context=getAudio();
        if(!context){notify('Este navegador não conseguiu iniciar o sistema de áudio.');return;}
        // Call resume synchronously in the user gesture, and again after Android's permission sheet closes.
        resume();
        const attempt=++generation;
        setPhase('requesting');
        let stream;
        try{
            const audio={channelCount:{ideal:1},echoCancellation:true,noiseSuppression:true,autoGainControl:true};
            try{stream=await navigator.mediaDevices.getUserMedia({audio,video:false});}
            catch(error){
                if(attempt!==generation||!['OverconstrainedError','TypeError'].includes(error.name)) throw error;
                stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
            }
            if(attempt!==generation)return;
            microphone=stream;
            const track=stream.getAudioTracks()[0];
            if(track?.readyState!=='live')throw Object.assign(Error(),{name:'NotReadableError'});
            hidden=document.hidden;
            muted=track.muted;
            track.enabled=!hidden;
            listen(track,'ended',()=>{if(attempt===generation)fail('Microfone desconectado. Toque para ligar novamente.');});
            listen(track,'mute',()=>{
                if(attempt!==generation)return;
                muted=true; needSignature=true;setPhase('paused');
            });
            listen(track,'unmute',()=>{
                if(attempt!==generation)return;
                muted=false;lastCapture=lastReply=now();resume();
                if(!hidden)setPhase('opening');
            });
            listen(context,'statechange',()=>{
                if(attempt!==generation||hidden||muted)return;
                if(context.state==='running'&&phase==='paused'){lastCapture=lastReply=now();setPhase('opening');}
                else if(context.state==='suspended'||context.state==='interrupted')resume();
            });
            source=context.createMediaStreamSource(stream);
            silent=context.createGain();
            silent.gain.value=0;
            silent.connect(context.destination);

            const onFrame=block=>{
                if(attempt!==generation||hidden||muted||block?.length!==VOICE_SAMPLES)return;
                const time=now();
                lastCapture=time;
                if(pending.size<(needSignature?1:2)){
                    const first=needSignature, controller=new AbortController();
                    pending.add(controller);
                    if(first)setPhase('connecting');
                    const timer=setTimeout(()=>controller.abort(),3600);
                    const packet={audio:btoa(String.fromCharCode(...block)),...(first?{enabled:true}:{})};
                    void send(packet,controller.signal).then(response=>{
                        if(attempt!==generation||hidden||muted)return;
                        if(response?.enabled!==true||response?.accepted!==true){
                            if(response?.enabled===false) fail('O microfone só transmite durante uma partida ativa.');
                            return;
                        }
                        lastReply=now();
                        acknowledged=true;
                        needSignature=false;
                        setPhase('on');
                        let peak=0;
                        for(const sample of block)peak=Math.max(peak,Math.abs(sample-128));
                        if(peak>15)lastActivity=lastReply;
                    }).catch(()=>{}).finally(()=>{
                        clearTimeout(timer);
                        pending.delete(controller);
                        if(attempt!==generation&&phase==='off'&&first) void send({enabled:false}).catch(()=>{});
                    });
                }
            };
            setPhase(hidden||muted?'paused':'opening');
            const chain=android?['script','worklet']:['worklet','script'];
            let device=0;
            if(!await openCapture(chain[device],attempt,onFrame) && ++device<chain.length){
                if(!await openCapture(chain[device],attempt,onFrame)) {
                    if(attempt===generation)fail('O sistema de áudio não iniciou. Atualize o Chrome ou o Android System WebView.');
                    return;
                }
            }
            if(attempt!==generation)return;
            lastReply=now();
            monitor=setInterval(async()=>{
                if(attempt!==generation||hidden||switching)return;
                const time=now();
                if(muted) {
                    if(time-openedAt>9500)fail('O Android silenciou o microfone. Confira o acesso ao microfone nas configurações rápidas.');
                    return;
                }
                if(context.state!=='running')resume();
                if(time-lastCapture>3100){
                    if(++device<chain.length&&await openCapture(chain[device],attempt,onFrame))return;
                    if(attempt===generation)fail('O Android não entregou áudio. Confira a permissão e tente ligar o microfone novamente.');
                }else if(time-lastReply>5600){
                    fail('O microfone captou áudio, mas a sala não confirmou o envio. Confira a conexão e tente de novo.');
                }
            },750);
        }catch(error){if(attempt===generation)fail(microphoneError(error,android));}
        finally{if(attempt!==generation)for(const track of stream?.getTracks()??[])track.stop();}
    }
    return { toggle, stop, clear, receive, setHidden, get phase(){return phase;},
        get speaking(){return phase==='on'&&now()-lastActivity<420;},
        get backend(){return backend;} };
}
