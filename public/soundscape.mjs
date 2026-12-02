// Original procedural score and effects. No external recordings or network downloads.
const MIX_KEY = 'iris.sound.v1';
export const defaultMix = Object.freeze({ music: .43, effects: .72, voice: .83 });
export function normalizeMix(value) {
    return Object.fromEntries(Object.entries(defaultMix).map(([name, fallback]) =>
        [name, typeof value?.[name] === 'number' && Number.isFinite(value[name]) ? Math.min(1, Math.max(0,value[name])) : fallback]));
}
const textures = Object.freeze({
    tomb:'stone', hospital:'tile', foundry:'metal', sewer:'water', hotel:'carpet', frost:'snow',
    forest:'earth', airfield:'metal', harbor:'wood', cave:'stone', cathedral:'stone'
});
const texture = {
    stone:[960,.20,.11,76], tile:[1650,.34,.06,101], metal:[2420,.44,.13,122], water:[1190,.62,.24,71],
    carpet:[460,.13,.065,62], snow:[2180,.38,.16,64], earth:[780,.47,.13,66], wood:[800,.50,.17,88]
};

export function createSoundscape(getAudio) {
    let saved;
    try { saved=JSON.parse(localStorage.getItem(MIX_KEY)); } catch { /* não disponível */ }
    let mix=normalizeMix(saved);
    let graph, ambient=false, intensity=0, lastBeat=0, pitch=43, steps=0, wasMoving=false, serial=0;
    let visible=true;
    const mute=()=>!visible;
    function connect() {
        const ctx=getAudio(false);
        if(!ctx||ctx.state!=='running') return;
        if(graph?.ctx===ctx) return graph;
        if(graph) stopNodes(graph);
        const main=ctx.createDynamicsCompressor(), music=ctx.createGain(), fx=ctx.createGain();
        main.threshold.value=-20;
        main.ratio.value=5;
        music.gain.value=0;fx.gain.value=0;
        music.connect(main);fx.connect(main);main.connect(ctx.destination);
        const noise=ctx.createBuffer(1,Math.round(ctx.sampleRate*2),ctx.sampleRate);
        const data=noise.getChannelData(0);
        let seed=39187;
        for(let i=0;i<data.length;i++){
            seed=(Math.imul(1664525,seed)+1013904223)|0;
            data[i]=(seed>>>0)/2147483648-1;
        }
        graph={ctx,main,music,fx,noise,nodes:[]};
        ambient=false;
        return graph;
    }
    function stopNodes(g) {
        for(const node of g.nodes){try{node.stop();}catch{/* já encerrado */}}
        g.nodes=[];
    }
    function target(node,value,g,constant=.14){node.gain.setTargetAtTime(value,g.ctx.currentTime,constant);}
    function tone(g,at,from,to,level,life,type='sine',out=g.fx){
        const oscillator=g.ctx.createOscillator(),gain=g.ctx.createGain();
        oscillator.type=type;
        oscillator.frequency.setValueAtTime(from,at);
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(18,to),at+life*.86);
        gain.gain.setValueAtTime(.0001,at);
        gain.gain.exponentialRampToValueAtTime(Math.max(.0001,level),at+.014);
        gain.gain.exponentialRampToValueAtTime(.0001,at+life);
        oscillator.connect(gain).connect(out);
        oscillator.start(at);oscillator.stop(at+life+.025);
    }
    function noiseHit(g,at,freq,amp,length,q=1.1){
        const source=g.ctx.createBufferSource(), filter=g.ctx.createBiquadFilter(), gain=g.ctx.createGain();
        source.buffer=g.noise;filter.type='bandpass';filter.frequency.value=freq;filter.Q.value=q;
        gain.gain.setValueAtTime(.0001,at);
        gain.gain.exponentialRampToValueAtTime(amp,at+.009);
        gain.gain.exponentialRampToValueAtTime(.0001,at+length);
        source.connect(filter).connect(gain).connect(g.fx);
        source.start(at,(serial++*.173)%1.2);source.stop(at+length+.01);
    }
    function startAmbience(g,playing,hunt,biome){
        const t=g.ctx.currentTime;
        const name=Object.keys(textures).indexOf(biome);
        const base=playing? [43.65,41.2,36.7,36.7,46.25,38.89,41.2,43.65,38.89,36.7,46.25][Math.max(0,name)] : 41.2;
        if(!g.nodes.length){
            const low=g.ctx.createBiquadFilter();
            low.type='lowpass';low.frequency.value=490;low.Q.value=.63;
            low.connect(g.music);
            g.notes=[1,1.503,2.018,2.827].map((ratio,i)=>{
                const o=g.ctx.createOscillator(),a=g.ctx.createGain();
                o.type=i===1?'triangle':'sine';o.frequency.value=base*ratio;
                o.detune.value=i%2===0?-6:5;
                a.gain.value=[.082,.045,.031,.011][i];
                o.connect(a).connect(low);o.start();g.nodes.push(o);
                return {o,ratio};
            });
            const rush=g.ctx.createBufferSource(),air=g.ctx.createBiquadFilter(),gain=g.ctx.createGain();
            rush.buffer=g.noise;rush.loop=true;air.type='bandpass';air.frequency.value=218;air.Q.value=.49;
            gain.gain.value=.12;rush.connect(air).connect(gain).connect(g.music);rush.start();g.nodes.push(rush);
        }
        pitch=base*(hunt?.946:1);
        intensity=hunt?1:playing?.43:.20;
        for(const {o,ratio} of g.notes)o.frequency.setTargetAtTime(pitch*ratio,t,.59);
    }

    function mode({ playing=false, hunt=false, biome='tomb', live=true }={}) {
        const g=connect();
        if(!g) return;
        const volume=`${visible}:${live}:${mix.music}:${mix.effects}`;
        if(g.volume!==volume){
            g.volume=volume;
            target(g.fx,mute()?0:mix.effects,g,.07);
            target(g.music,mute()?0:mix.music*(live?1:.38),g,.14);
        }
        const key=`${playing}:${hunt}:${biome}`;
        if(!ambient||g.mode!==key){
            g.mode=key;ambient=true;startAmbience(g,playing,hunt,biome);lastBeat=0;
        }
    }

    function movement({distance=0,moving=false,grounded=true,running=false,crouch=false,biome='tomb',alert=0}={}) {
        const g=connect();if(!g||mute())return;
        const now=g.ctx.currentTime;
        if(intensity>.38&&mix.music>0&&now-lastBeat>(.98-.31*Math.max(intensity,alert))){
            const strength=Math.max(intensity,alert);
            lastBeat=now;
            tone(g,now,71,39,.083*strength,.18,'sine',g.music);
            tone(g,now+.17,58,41,.05*strength,.14,'sine',g.music);
        }
        if(!moving||!grounded) {wasMoving=false;steps=0;return;}
        const step=running?1.64:crouch?1.03:1.43;
        steps=Math.min(step*1.4,steps+distance);
        if(!wasMoving){steps=Math.max(steps,step*.61);wasMoving=true;}
        if(steps<step)return;
        steps-=step;
        if(!mix.effects)return;
        const [freq,gain,life,thump]=texture[textures[biome]??'stone'];
        const amp=running?1:crouch?.26:.51, tune=serial%3;
        noiseHit(g,now,freq*(.93+tune*.04),gain*amp,life*(running?1.15:1));
        tone(g,now,thump+22,thump,.19*amp,.12,'sine');
        if(['metal','wood'].includes(textures[biome]))tone(g,now+.012,freq*.45,freq*.3,.031*amp,.09,'triangle');
    }

    function cue(kind) {
        const g=connect();if(!g||mute()||!mix.effects)return;
        const t=g.ctx.currentTime;
        if(kind==='jump'){
            noiseHit(g,t,630,.26,.15,.8);tone(g,t,116,57,.09,.13,'triangle');
        }else if(kind==='land'){
            noiseHit(g,t,470,.34,.18,.9);tone(g,t,87,43,.18,.19);
        }else if(kind==='hunt'){
            tone(g,t,174,52,.19,.78,'triangle');noiseHit(g,t+.07,880,.21,.47,.95);
        }else if(kind==='hit'){
            noiseHit(g,t,990,.61,.28,.77);noiseHit(g,t+.028,230,.38,.46,1.4);
            tone(g,t,107,31,.31,.46,'triangle');tone(g,t+.05,401,62,.105,.53,'triangle');
        }
    }
    function updateMix(key,value) {
        mix=normalizeMix({...mix,[key]:value});
        try {localStorage.setItem(MIX_KEY,JSON.stringify(mix));}catch{/* só nesta sessão */}
        if(graph){target(graph.music,mute()?0:mix.music,graph);target(graph.fx,mute()?0:mix.effects,graph,.07);}
    }
    return {mode,movement,cue,updateMix,get mix(){return {...mix};},setVisible(value){
        visible=value;
        if(!visible&&graph){target(graph.music,0,graph,.055);target(graph.fx,0,graph,.055);}
    }};
}
