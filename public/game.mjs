import { CELL, phrases, move, stepMotion } from './station.mjs';
import { levels, findLevel, nextLevel } from './levels.mjs';
import { renderer, graphicsPresets } from './view.mjs';
import { createTouchControls } from './touch.mjs';
import { crewSkins, monsterSkins } from './wardrobe.mjs';
import { createVoice, voiceLabels } from './voice.mjs';
import { createSoundscape } from './soundscape.mjs';
import { createHudLayout } from './hud-layout.mjs';

const $ = id => document.getElementById(id);
const canvas = $('station');
const lobbyCamera = () => ({ x: level.control.x - Math.min(5.3, level.spawnRadius), y: 1.62,
    z: level.control.z + Math.min(5.4, level.spawnRadius), angle: 2.45, pitch: 0.01 });
let level = levels[0];
const camera = lobbyCamera();
const avatar = { x: camera.x, y: 0, vy: 0, z: camera.z, grounded: true, energy: 100, speed: 0, crouch: false };
const pressed = new Set();
const movementKeys = new Map([['w', 'w'], ['arrowup', 'w'], ['s', 's'], ['arrowdown', 's'],
    ['a', 'a'], ['arrowleft', 'a'], ['d', 'd'], ['arrowright', 'd'], ['shift', 'shift']]);
const flightNodes = new Map();
let paint, state, token = '', stream, toastTimer, drag, lastFrame = performance.now(), serverOffset = 0;
let listKey = '', logKey = '', phase = null, actionType = null, awaiting = false, lastSent = 0, moving = false;
let audio, heard = false, touchTip = null, wasGrounded=true, airborneStart=0;
let jumpQueued = false, jumpLocal = false, sentCrouch = false, mobileCrouch = false, walkCycle = 0, lastJump = 0;
let profile, taskKey = '', speakingTimer;
const soundscape=createSoundscape(wakeAudio);
const voice = createVoice({
    getAudio: wakeAudio,
    send: (data,signal) => request('/api/voice', data, token, signal),
    level: () => soundscape.mix.voice,
    change: refreshMic,
    notify: flash,
    status: name => {
        clearTimeout(speakingTimer);
        $('speaking').hidden = !name;
        text('speaking', name ? `${name} está falando` : '');
        if (name) speakingTimer = setTimeout(() => { $('speaking').hidden = true; }, 350);
    }
});

function text(id, value) {
    const node = $(id);
    if (node.textContent !== String(value)) node.textContent = value;
}

function flash(message) {
    text('toast', message);
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}

async function request(path, data, auth = token, signal) {
    const response = await fetch(path, {
        method: data === undefined ? 'GET' : 'POST', signal,
        headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(data === undefined ? {} : { body: JSON.stringify(data) })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(payload.error || 'Servidor indisponível. Tente de novo em instantes.'), { status: response.status });
    return payload;
}

function reset() {
    voice.stop();
    voice.clear();
    token = '';
    state = null;
    phase = null;
    flightNodes.clear();
    stream?.abort();
    sessionStorage.removeItem('iris.session');
    sessionStorage.removeItem('iris.room');
    pressed.clear();
    touch.clear();
    clearMovement();
    level = levels[0];
    Object.assign(camera, lobbyCamera());
    $('lobby').hidden = $('hud').hidden = $('meeting').hidden = $('result').hidden = true;
    $('map-panel').hidden = $('chat-panel').hidden = true;
    $('welcome').hidden = false;
    $('game').classList.remove('threat-near');
    heard = false;
    document.exitPointerLock?.();
}

function wakeAudio(activate = true) {
    if (!activate) return audio;
    try {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        if(!audio||audio.state==='closed')audio=new Audio();
        if (audio.state !== 'running') void audio.resume().catch(() => {});
        return audio;
    } catch { /* o jogo também funciona sem som */ }
}

function refreshMic(next) {
    const button=$('voice');
    button.setAttribute('aria-pressed',String(next==='on'));
    button.dataset.state=next;
    text('voice',voiceLabels[next]);
    text('mic-note',next==='on'?'Microfone conectado. Voz por proximidade.':next==='off'?'Microfone desligado.':voiceLabels[next]);
}

function duration(target) {
    const seconds = Math.max(0, Math.ceil((target - (Date.now() + serverOffset)) / 1000));
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

const add = (tag, label) => {
    const node = document.createElement(tag);
    node.textContent = label;
    return node;
};

function fillRoster(container, role = false) {
    $(container).replaceChildren(...state.roster.map(p => {
        const li = document.createElement('li');
        li.append(add('strong', p.name), add('small', role ? p.role === 'impostor' ? 'Impostor' : p.role === 'crew' ? 'Tripulante' : 'Observador' :
            p.id === state.host ? 'Anfitrião' : p.connected ? 'Pronto' : 'Ausente'));
        return li;
    }));
}

async function sendAction(type, extra = {}) {
    wakeAudio();
    if (!token) return;
    try { await request('/api/action', { type, ...extra }); }
    catch (e) { if (e.status === 401) reset(); flash(e.message); }
}

for (const panel of ['radio-phrases', 'meeting-phrases']) {
    $(panel).replaceChildren(...phrases.map((phrase, index) => {
        const b = add('button', phrase);
        b.type = 'button';
        b.addEventListener('click', () => sendAction('chat', { phrase: index }));
        return b;
    }));
}

function fillLog() {
    const key = state.log.at(-1)?.id ?? 0;
    if (logKey === key) return;
    logKey = key;
    for (const id of ['radio-log', 'meeting-log']) {
        const box = $(id);
        box.replaceChildren(...state.log.map(row => {
            const li = add('li', '');
            if (row.author) li.append(add('b', `${row.author} · `));
            if (row.type === 'notice') li.className = 'notice';
            li.append(document.createTextNode(row.text));
            return li;
        }));
        box.scrollTop = box.scrollHeight;
    }
}

function fillVotes() {
    const vote = $('votes');
    const players = state.roster.filter(p => p.alive).map(p => ({ id: p.id, name: p.name + (p.id === state.you.id ? ' (você)' : '') }));
    players.push({ id: 'skip', name: 'Pular voto' });
    vote.replaceChildren(...players.map(p => {
        const b = add('button', p.name);
        b.type = 'button';
        b.disabled = !state.you.alive || state.meeting.voted;
        b.addEventListener('click', () => {
            for (const choice of vote.children) choice.disabled = true;
            sendAction('vote', { target: p.id });
        });
        return b;
    }));
    text('voted', !state.you.alive ? 'Você pode acompanhar a reunião.' : state.meeting.voted ? 'Voto registrado.' : 'Escolha quem retirar da partida.');
}

function drawMap() {
    const { grid, rooms, features } = level;
    const map = $('map');
    const ctx = map.getContext('2d');
    const step = Math.min((map.width - 20) / grid[0].length, (map.height - 20) / grid.length);
    const start = 10;
    ctx.fillStyle = '#171d17';
    ctx.fillRect(0, 0, map.width, map.height);
    ctx.fillStyle = '#56513b';
    grid.forEach((row, z) => row.forEach((v, x) => { if (v) ctx.fillRect(start + x * step, start + z * step, step + 0.5, step + 0.5); }));
    for (const feature of features.values()) {
        ctx.fillStyle = feature.kind === 'low' ? '#438785' : '#ab6841';
        ctx.fillRect(start + feature.x * step, start + feature.z * step, step, step);
    }
    ctx.textAlign = 'center';
    ctx.font = `700 ${Math.min(13, step * 0.61)}px system-ui`;
    for (const r of rooms) {
        ctx.fillStyle = r.tone;
        ctx.globalAlpha = 0.33;
        ctx.fillRect(start + r.x * step, start + r.z * step, r.w * step, r.h * step);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#f4e7c7';
        ctx.fillText(r.name, start + (r.x + r.w / 2) * step, start + (r.z + r.h / 2) * step, r.w * step - 4);
    }
    if (!state) return;
    ctx.fillStyle = '#b3ebb5';
    const point = p => {
        ctx.beginPath();
        ctx.arc(start + p.x / CELL * step, start + p.z / CELL * step, 4.3, 0, Math.PI * 2);
        ctx.fill();
    };
    const pending = level.tasks.filter(p => state.you.tasks.includes(p.id) && !state.you.done.includes(p.id));
    pending.forEach(point);
    ctx.fillStyle = '#ffcc75';
    point(state.you);
    const guide = state.you.role === 'crew' ? pending.length ? 'Pendentes · ' + pending.map(p => `${p.name} (${p.room})`).join(' · ') : 'Suas tarefas já foram concluídas.' : 'O ponto amarelo mostra sua posição.';
    text('task-list', guide + (features.size ? ' | Verde-azulado: agache. Laranja: pule.' : ''));
}

function flyout(target) {
    if (state?.phase !== 'playing') return;
    const panel = $(target);
    const wasOpen = !panel.hidden;
    $('map-panel').hidden = $('chat-panel').hidden = true;
    if (!wasOpen) {
        panel.hidden = false;
        pressed.clear();
        touch.clear();
        clearMovement();
        document.exitPointerLock?.();
        if (target === 'map-panel') drawMap();
    }
}

function applyState(next) {
    const previous = state;
    state = next;
    serverOffset = state.serverTime - Date.now();
    const nextMap = findLevel(state.level) ?? levels[0];
    if (state.phase !== phase || nextMap.id !== level.id) {
        level = nextMap;
        const enter = state.phase === 'playing';
        phase = state.phase;
        $('welcome').hidden = true;
        $('lobby').hidden = phase !== 'lobby';
        $('hud').hidden = !enter;
        $('meeting').hidden = phase !== 'meeting';
        $('result').hidden = phase !== 'ended';
        if (!enter) $('game').classList.remove('threat-near');
        $('chat-panel').hidden = $('map-panel').hidden = true;
        if (!enter) document.exitPointerLock?.();
        pressed.clear();
        touch.clear();
        clearMovement();
        Object.assign(avatar, state.you);
        wasGrounded=avatar.grounded; airborneStart=0;
        Object.assign(camera, phase === 'lobby' ? lobbyCamera() : { x: state.you.x, y: (state.you.y ?? 0) + 1.62,
            z: state.you.z, angle: state.you.angle, pitch: 0 });
        flightNodes.clear();
        listKey = '';
        taskKey = '';
        if (enter) {
            canvas.focus({ preventScroll: true });
            if (touch.coarse.matches && previous?.phase !== 'meeting') {
                clearTimeout(touchTip);
                $('touch-tip').hidden = false;
                touchTip = setTimeout(() => { $('touch-tip').hidden = true; }, 4600);
            }
            if (previous?.phase !== 'meeting') flash(state.you.role === 'impostor' ? 'Você é o impostor. Rompa o selo e finja cumprir tarefas. A criatura não ataca você.' : 'Você é tripulante. Abra o mapa para localizar os painéis. Conserve o fôlego para a fuga.');
        }
    }
    if ((previous?.phase === 'playing' && phase !== 'playing') || (previous?.you.alive && !state.you.alive)) {
        voice.stop();
        voice.clear();
    }
    if (previous?.phase==='playing'&&previous.you.alive&&!state.you.alive) soundscape.cue('hit');
    if (state.hunt && !heard) soundscape.cue('hunt');
    heard = state.hunt;

    const list = JSON.stringify([state.phase, state.level, state.host, state.roster, state.meeting?.voted]);
    if (listKey !== list) {
        listKey = list;
        if (phase === 'lobby') {
            text('lobby-code', state.code);
            fillRoster('roster');
            const connected = state.roster.filter(p => p.connected).length;
            text('count', `${connected} / ${state.max}`);
            const host = state.host === state.you.id;
            $('level').value = level.id;
            $('level').disabled = !host;
            text('level-detail', `${level.hint} Criatura: ${level.monster.name}. ${level.monster.detail}`);
            $('start').disabled = !host || connected < state.min;
            text('waiting', connected < state.min ? `Faltam ${state.min - connected} para começar.` : host ? 'Você já pode iniciar a partida.' : 'Aguardando o anfitrião iniciar.');
        }
        if (phase === 'meeting') { text('meeting-reason', state.meeting.reason); fillVotes(); }
        if (phase === 'ended') {
            text('result-title', state.winner === 'crew' ? 'A tripulação venceu' : 'O impostor venceu');
            text('result-text', state.result);
            fillRoster('roles', true);
            const disabled = state.host !== state.you.id || state.roster.filter(p => p.connected).length < state.min;
            $('again').disabled = disabled;
            $('next-level').hidden = !nextLevel(level.id);
            $('next-level').disabled = disabled;
        }
    }
    fillLog();
    const speaking = state.you.alive || ['lobby', 'ended'].includes(state.phase);
    for (const panel of ['radio-phrases', 'meeting-phrases']) for (const b of $(panel).children) b.disabled = !speaking;
    if (!$('map-panel').hidden) drawMap();
}

async function connect(asToken) {
    stream?.abort();
    const controller = new AbortController();
    stream = controller;
    while (!controller.signal.aborted && token === asToken) {
        try {
            const response = await fetch('/api/events', { cache: 'no-store', signal: controller.signal, headers: { Authorization: `Bearer ${asToken}` } });
            if (response.status === 401) { reset(); flash('A sala expirou. Entre de novo com o código.'); return; }
            if (!response.ok || !response.body) throw new Error('Conexão indisponível.');
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let pending = '';
            for (;;) {
                const { value, done } = await reader.read();
                if (done || token !== asToken) break;
                pending += decoder.decode(value, { stream: true });
                let split;
                while ((split = pending.indexOf('\n\n')) >= 0) {
                    const line = pending.slice(0, split);
                    pending = pending.slice(split + 2);
                    if (line.startsWith('data: ')) applyState(JSON.parse(line.slice(6)));
                    else if (line.startsWith('event: voice\ndata: ') && phase === 'playing' && state?.you.alive) {
                        voice.receive(JSON.parse(line.slice('event: voice\ndata: '.length)));
                    }
                }
            }
        } catch (error) {
            if (controller.signal.aborted) return;
            flash(error.message || 'Reconectando à sala…');
        }
        voice.clear();
        await new Promise(resolve => setTimeout(resolve, 1300));
    }
}

const invite = new URL(location.href).searchParams.get('sala')?.toUpperCase();
if (/^[A-Z2-9]{6}$/.test(invite ?? '')) $('code').value = invite;

function showProfile(next) {
    profile = next;
    $('account').hidden = Boolean(profile);
    $('entry').hidden = !profile;
    text('profile-name', profile?.name ?? '');
}

document.addEventListener('visibilitychange',()=>{
    voice.setHidden(document.hidden);
    soundscape.setVisible(!document.hidden);
    if(!document.hidden)wakeAudio();
});
document.addEventListener('pointerdown',()=>wakeAudio(),{passive:true});
document.addEventListener('click',()=>wakeAudio(),{passive:true});

$('account').addEventListener('submit', async event => {
    event.preventDefault();
    if (awaiting) return;
    awaiting = true;
    text('account-error', '');
    try {
        const endpoint = event.submitter?.value === 'register' ? '/api/register' : '/api/login';
        showProfile(await request(endpoint, { name: $('name').value, password: $('password').value }, ''));
        $('password').value = '';
    } catch (error) { text('account-error', error.message); }
    finally { awaiting = false; }
});

$('logout').addEventListener('click', async () => {
    try { await request('/api/logout', {}, ''); showProfile(null); }
    catch (error) { text('entry-error', error.message); }
});

const skinPreview = { field: 'crew', skin: 'aurora', angle: 0.32 };
let drawSkin, skinFrame = null;
const skinMotion = matchMedia('(prefers-reduced-motion: reduce)');
function showSkin(field, id) {
    const skin = (field === 'crew' ? crewSkins : monsterSkins)[id];
    if (!skin) return;
    Object.assign(skinPreview, { field, skin: id, angle: 0.32 });
    text('skin-name', skin.name);
    text('skin-kind', field === 'crew' ? 'Tripulante' : 'Criatura');
    const fallback = $('skin-preview-fallback');
    fallback.style.setProperty('--skin-tone', skin.suit ?? skin.tone);
    fallback.style.setProperty('--skin-helmet', skin.helmet ?? skin.tone);
    fallback.style.setProperty('--skin-eyes', skin.visor ?? skin.eyes);
    fallback.dataset.kind = field;
}
function previewFrame(at) {
    if (!$('wardrobe').open || !drawSkin) { skinFrame = null; return; }
    const angle = skinPreview.angle + (skinMotion.matches ? 0 : Math.sin(at / 1250) * .45);
    drawSkin({ x: .16, y: 1.4, z: 3.2, angle: Math.atan2(-.16, -3.2), pitch: -.10 },
        { display: { ...skinPreview, angle } }, at / 1000, levels[0]);
    skinFrame = requestAnimationFrame(previewFrame);
}

function fillWardrobe(container, field, skins) {
    $(container).replaceChildren(...Object.entries(skins).map(([id, skin]) => {
        const label = add('label', skin.name);
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = field;
        input.value = id;
        input.checked = profile[field] === id;
        const swatch = add('span', '');
        swatch.className = 'skin-swatch';
        swatch.style.setProperty('--skin-swatch', skin.suit ?? skin.tone);
        swatch.setAttribute('aria-hidden', 'true');
        input.addEventListener('change', () => { if (input.checked) showSkin(field, id); });
        label.prepend(input, swatch);
        return label;
    }));
}

$('open-wardrobe').addEventListener('click', () => {
    fillWardrobe('crew-skins', 'crew', crewSkins);
    fillWardrobe('monster-skins', 'monster', monsterSkins);
    text('wardrobe-error', '');
    $('wardrobe').showModal();
    showSkin('crew', profile.crew in crewSkins ? profile.crew : 'aurora');
    try { drawSkin ??= renderer($('skin-preview-canvas'), { preview: true }); } catch { /* use palette preview */ }
    $('skin-preview-canvas').hidden = !drawSkin;
    $('skin-preview-fallback').hidden = Boolean(drawSkin);
    $('skin-turn-left').disabled = $('skin-turn-right').disabled = !drawSkin;
    if (drawSkin && skinFrame === null) skinFrame = requestAnimationFrame(previewFrame);
});
for (const [id, amount] of [['skin-turn-left', -.45], ['skin-turn-right', .45]]) {
    $(id).addEventListener('click', () => { skinPreview.angle += amount; });
}
$('close-wardrobe').addEventListener('click', () => $('wardrobe').close());
$('wardrobe-form').addEventListener('submit', async event => {
    event.preventDefault();
    try {
        showProfile(await request('/api/profile', Object.fromEntries(new FormData(event.currentTarget)), ''));
        $('wardrobe').close();
    } catch (error) { text('wardrobe-error', error.message); }
});

$('voice').addEventListener('click', () => { void voice.toggle(); });
$('summon').addEventListener('click', () => sendAction('summon'));
$('sabotage').addEventListener('click', () => sendAction('sabotage'));

$('entry').addEventListener('submit', async e => {
    e.preventDefault();
    if (awaiting) return;
    wakeAudio();
    const code = $('code').value.trim().toUpperCase();
    const joining = (e.submitter?.value ?? (code ? 'join' : 'create')) === 'join';
    if (joining && !/^[A-Z2-9]{6}$/.test(code)) return text('entry-error', 'Digite o código de 6 caracteres.');
    awaiting = true;
    text('entry-error', 'Conectando ao servidor…');
    try {
        const room = await request('/api/room', joining ? { code } : {}, '');
        token = room.token;
        logKey = '';
        sessionStorage.setItem('iris.session', token);
        sessionStorage.setItem('iris.room', room.state.code);
        applyState(room.state);
        connect(token);
    } catch (error) {
        if (error.status === 401) { showProfile(null); text('account-error', error.message); }
        else text('entry-error', error.message);
    }
    finally { awaiting = false; }
});

async function leave() {
    try { await request('/api/leave', {}); } catch { /* reconciliação no servidor */ }
    reset();
}

$('copy').addEventListener('click', async () => {
    const link = new URL('/', location.origin);
    link.searchParams.set('sala', state.code);
    try { await navigator.clipboard.writeText(link.href); flash('Convite copiado.'); }
    catch { flash(`Compartilhe o código ${state.code}.`); }
});
$('start').addEventListener('click', () => sendAction('start', { level: $('level').value }));
$('again').addEventListener('click', () => sendAction('start'));
$('level').replaceChildren(...levels.map((l, i) => {
    const option = add('option', i ? `${i}. ${l.name}` : l.name);
    option.value = l.id;
    return option;
}));
$('level').addEventListener('change', () => {
    const selected = findLevel($('level').value);
    if (selected) sendAction('level', { level: selected.id });
});
$('next-level').addEventListener('click', () => {
    const next = nextLevel(level.id);
    if (next) sendAction('start', { level: next.id });
});
$('leave-lobby').addEventListener('click', leave);
$('leave-result').addEventListener('click', leave);
$('leave-game').addEventListener('click', () => { document.exitPointerLock?.(); $('exit').showModal(); });
$('cancel-exit').addEventListener('click', () => $('exit').close());
$('confirm-exit').addEventListener('click', () => { $('exit').close(); leave(); });
$('open-map').addEventListener('click', () => flyout('map-panel'));
$('open-chat').addEventListener('click', () => flyout('chat-panel'));
$('close-map').addEventListener('click', () => { $('map-panel').hidden = true; });
$('close-chat').addEventListener('click', () => { $('chat-panel').hidden = true; });
$('interact').addEventListener('click', () => { if (actionType) sendAction(actionType); });

const playing = () => state?.phase === 'playing' && $('chat-panel').hidden && $('map-panel').hidden && !$('exit').open && !touch.needsRotation;
const touch = createTouchControls({ game: $('game'), joystick: $('joystick'), knob: $('stick-knob'), run: $('run'),
    fullscreen: $('fullscreen'), rotateHelp: $('rotate-help'), canMove: () => playing() && state.you.alive });

function queueJump() {
    if (!playing() || !state.you.alive) return;
    jumpLocal = jumpQueued = true;
    lastJump = performance.now();
}

function clearMovement() {
    jumpLocal = jumpQueued = false;
    mobileCrouch = false;
    lastJump = 0;
}

$('jump').addEventListener('click', queueJump);
$('crouch').addEventListener('click', () => {
    if (playing() && state.you.alive) mobileCrouch = !mobileCrouch;
});
window.addEventListener('keydown', e => {
    if (state?.phase !== 'playing' || (/INPUT|BUTTON|SELECT/.test(e.target?.tagName) && document.pointerLockElement !== canvas)) return;
    const key = e.key.toLowerCase();
    if (key === 'q' && !e.repeat) flyout('chat-panel');
    if (key === 'm' && !e.repeat) flyout('map-panel');
    if (!playing()) return;
    if (key === ' ') {
        e.preventDefault();
        if (!e.repeat) queueJump();
    }
    if (key === 'c' || key === 'control') { pressed.add(key); e.preventDefault(); }
    if (key === 'e' && !e.repeat && actionType) sendAction(actionType);
    if (movementKeys.has(key)) { pressed.add(movementKeys.get(key)); e.preventDefault(); }
});
window.addEventListener('keyup', e => {
    const key = e.key.toLowerCase();
    pressed.delete(movementKeys.get(key) ?? key);
});
function releaseControls() {
    pressed.clear();
    touch.clear();
    clearMovement();
    drag = null;
}
window.addEventListener('blur', releaseControls);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseControls(); });
document.addEventListener('pointerlockchange', () => { $('look-tip').hidden = document.pointerLockElement === canvas; });

function look(dx, dy) {
    camera.angle += dx * (touch.coarse.matches ? 0.005 : 0.0035);
    const sensitivity = touch.coarse.matches ? 0.004 : 0.0032;
    camera.pitch = Math.max(-1.02, Math.min(1.02, camera.pitch - dy * sensitivity));
}

canvas.addEventListener('pointerdown', e => {
    if (!playing()) return;
    wakeAudio();
    if (touch.coarse.matches) {
        if (drag) return;
        e.preventDefault();
    } else if (canvas.requestPointerLock && document.pointerLockElement !== canvas) {
        try { const locked = canvas.requestPointerLock(); locked?.catch(() => {}); } catch { /* arraste para olhar */ }
    }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture?.(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
    if (!playing() || document.pointerLockElement === canvas || drag?.id !== e.pointerId) return;
    look(e.clientX - drag.x, e.clientY - drag.y);
    drag.x = e.clientX;
    drag.y = e.clientY;
});
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, e => { if (drag?.id === e.pointerId) drag = null; });
}
document.addEventListener('mousemove', e => { if (playing() && document.pointerLockElement === canvas) look(e.movementX, e.movementY); });

function currentInput() {
    if (!playing() || !state.you.alive) return { x: 0, z: 0, angle: camera.angle, run: false, crouch: false };
    const forward = Number(pressed.has('w')) - Number(pressed.has('s')) + touch.axis.forward;
    const side = Number(pressed.has('d')) - Number(pressed.has('a')) + touch.axis.side;
    const s = Math.sin(camera.angle), c = Math.cos(camera.angle);
    const norm = Math.max(1, Math.hypot(forward, side));
    return { x: (forward * s + side * c) / norm, z: (forward * c - side * s) / norm, angle: camera.angle,
        run: pressed.has('shift') || touch.sprint, crouch: mobileCrouch || pressed.has('c') || pressed.has('control') };
}

setInterval(() => {
    if (!token || !state) return;
    const input = currentInput(), active = Boolean(input.x || input.z);
    const t = Date.now();
    if (!active && !moving && sentCrouch === input.crouch && !jumpQueued && t - lastSent < 1450) return;
    input.jump = jumpQueued && playing() && state.you.alive;
    jumpQueued = false;
    sentCrouch = input.crouch;
    moving = active;
    lastSent = t;
    const asToken = token;
    request('/api/input', input).catch(e => { if (e.status === 401 && token === asToken) reset(); });
}, 65);

function showHud() {
    if (phase === 'meeting') { text('meeting-clock', duration(state.meeting.until)); return; }
    if (phase !== 'playing') return;
    const p = state.you;
    text('area-label', level.name.toLocaleUpperCase('pt-BR'));
    text('area', p.area);
    text('role', !p.alive ? 'OBSERVADOR' : p.role === 'impostor' ? 'IMPOSTOR' : 'TRIPULANTE');
    text('objective', !p.alive ? 'Rodada em andamento' : p.role === 'impostor' ? `Sistemas ${state.done}/${state.goal}` : `${state.done}/${state.goal} sistemas`);
    $('energy-wrap').hidden = !p.alive || p.role !== 'crew';
    $('energy').value = p.energy;
    const lowEnergy = p.alive && p.role === 'crew' && p.energy <= 24;
    $('energy-wrap').classList.toggle('low-energy', lowEnergy);
    text('energy-label', lowEnergy ? 'Fôlego baixo' : 'Fôlego');
    // The server only shares the monster when it is in line of sight.
    const closeThreat = p.alive && p.role === 'crew' && Boolean(state.monster &&
        Math.hypot(state.monster.x - p.x, state.monster.z - p.z) <= 7);
    $('game').classList.toggle('threat-near', closeThreat);
    $('danger').classList.toggle('danger-near', closeThreat);
    $('danger').hidden = !state.hunt;
    text('danger', closeThreat ? 'CRIATURA PERTO · PROCURE ABRIGO' :
        'SELO ROMPIDO · ' + level.monster.name.toLocaleUpperCase('pt-BR') + ' EM CAÇA');
    $('touch').hidden = !p.alive;
    $('run').hidden = p.role !== 'crew';
    $('crouch').setAttribute('aria-pressed', String(mobileCrouch || p.crouch));
    $('stance').hidden = !p.crouch || !p.alive;
    text('stance', 'Agachado');
    const a = p.actions;
    const impostor = p.alive && p.role === 'impostor';
    $('blackout').hidden = !state.blackout || p.role !== 'crew' || !p.alive;
    $('summon').hidden = $('sabotage').hidden = !impostor;
    $('summon').disabled = !a.summon;
    $('sabotage').disabled = !a.sabotage;
    $('voice').hidden = !p.alive;
    $('voice').classList.toggle('mic-speech',voice.speaking);
    const key = `${level.id}:${p.alive}:${p.role}:${p.done.join(',')}`;
    if (key !== taskKey) {
        taskKey = key;
        $('task-board').hidden = !p.alive;
        text('task-board-title', `${impostor ? 'Tarefas falsas' : 'Tarefas'} · ${p.done.length}/${state.goal}`);
        $('hud-tasks').replaceChildren(...level.tasks.filter(task => p.tasks.includes(task.id)).map(task => {
            const item = add('li', `${task.name} · ${task.room}`);
            if (p.done.includes(task.id)) item.classList.add('completed');
            return item;
        }));
    }
    actionType = p.working || !p.alive ? null : a.report ? 'report' : a.repair ? 'repair' : a.task ? 'task' : a.emergency ? 'emergency' : null;
    let label = '';
    if (actionType === 'report') label = 'Denunciar rastro';
    if (actionType === 'task') label = a.task.name;
    if (actionType === 'repair') label = 'Restaurar iluminação';
    if (actionType === 'emergency') label = 'Convocar reunião';
    $('interact').hidden = !label;
    text('interact', label ? label + (touch.coarse.matches ? '' : ' · E') : '');
    text('nearest', p.working ? 'Operação em andamento. Fique perto do painel.' : !p.alive ? 'Você pode acompanhar a rodada e abrir o rádio.' :
        state.blackout && !impostor ? `Sabotagem ativa. Restaure as luzes em ${level.rooms[0].name}.` :
        impostor && !a.summon && !state.hunt ? `Invocação em ${duration(p.readyAt)}` : '');
}

function smoothActors(list, dt) {
    const ids = new Set(list.map(p => p.id));
    for (const id of flightNodes.keys()) if (!ids.has(id)) flightNodes.delete(id);
    for (const p of list) {
        const entity = flightNodes.get(p.id) ?? { ...p, stance: Number(p.crouch), stride: 0 };
        const t = Math.min(1, dt * 15);
        entity.x += (p.x - entity.x) * t;
        entity.z += (p.z - entity.z) * t;
        entity.y += ((p.y ?? 0) - entity.y) * t;
        entity.speed += ((p.speed ?? 0) - entity.speed) * t;
        entity.stance += (Number(p.crouch) - entity.stance) * t;
        entity.stride += entity.speed * dt * 2.7;
        entity.running = p.running;
        entity.grounded = p.grounded;
        entity.angle = p.angle;
        flightNodes.set(p.id, entity);
    }
    return [...flightNodes.values()];
}

function frame(at) {
    const dt = Math.min(0.055, (at - lastFrame) / 1000);
    lastFrame = at;
    soundscape.mode({playing:phase==='playing',hunt:Boolean(phase==='playing'&&state?.hunt),biome:level.biome,live:state?.you?.alive!==false});
    if (!state) {
        camera.angle = 2.45 + Math.sin(at / 7200) * 0.12;
    } else if (state.phase === 'playing' && dt > 0) {
        const input = currentInput();
        const p = state.you;
        avatar.energy = p.energy;
        const oldX=avatar.x,oldZ=avatar.z;
        stepMotion(avatar, { ...input, run: input.run && p.role === 'crew', jump: jumpLocal }, dt, level);
        jumpLocal = false;
        const distance = Math.hypot(p.x - avatar.x, p.z - avatar.z);
        if (distance > 3.3) Object.assign(avatar, p);
        else move(avatar, (p.x - avatar.x) * dt * 9, (p.z - avatar.z) * dt * 9, 0.33, level, true);
        if (at - lastJump > 180) avatar.y += ((p.y ?? 0) - avatar.y) * Math.min(1, dt * 7);
        walkCycle += avatar.speed * dt * 2.85;
        const bob = avatar.grounded ? Math.sin(walkCycle * 2) * Math.min(avatar.speed, 7.2) * (avatar.running ? 0.008 : 0.0048) : 0;
        const eye = (avatar.crouch ? 0.91 : 1.62) + avatar.y + bob;
        camera.y += (eye - camera.y) * Math.min(1, dt * 14);
        camera.x = avatar.x;
        camera.z = avatar.z;
        if(p.alive){
            if(wasGrounded&&!avatar.grounded&&avatar.vy>0){airborneStart=at;soundscape.cue('jump');}
            if(!wasGrounded&&avatar.grounded&&airborneStart&&at-airborneStart>115){soundscape.cue('land');airborneStart=0;}
            wasGrounded=avatar.grounded;
            const threat=state.monster?Math.min(1,Math.max(0,(11-Math.hypot(avatar.x-state.monster.x,avatar.z-state.monster.z))/11)):0;
            soundscape.movement({distance:Math.hypot(avatar.x-oldX,avatar.z-oldZ),moving:avatar.speed>.24&&playing(),
                grounded:avatar.grounded,running:avatar.running,crouch:avatar.crouch,biome:level.biome,alert:threat});
        }
    }
    if (state) showHud();
    if (paint && !$('wardrobe').open) paint(camera, state ? { ...state, world: smoothActors(state.world, dt) } : null, at / 1000, level);
    requestAnimationFrame(frame);
}

for(const button of document.querySelectorAll('[data-open-audio]')){
    button.addEventListener('click',()=>{
        wakeAudio();
        for(const [key,volume] of Object.entries(soundscape.mix)){
            $(`audio-${key}`).value=Math.round(volume*100);
            text(`audio-${key}-value`,Math.round(volume*100)+'%');
        }
        $('audio-dialog').showModal();
    });
}
$('audio-close').addEventListener('click',()=>$('audio-dialog').close());
for(const key of ['music','effects','voice']){
    $(`audio-${key}`).addEventListener('input',e=>{
        soundscape.updateMix(key,Number(e.target.value)/100);
        text(`audio-${key}-value`,e.target.value+'%');
    });
}

createHudLayout({ game: $('game'), dialog: $('hud-editor'), safe: $('hud-safe-area'), stage: $('hud-editor-stage'),
    size: $('hud-size'), opacity: $('hud-opacity'), onSaved: flash });

const graphicsKey='iris.graphics.v1';
const graphicsInfo={
    economy:'Menos resolução e detalhe. Experimente este perfil se o celular estiver esquentando ou travando.',
    balanced:'Equilíbrio entre nitidez, iluminação e desempenho.',
    high:'Mais nitidez, materiais e detalhes. Indicado para aparelhos mais potentes.'
};
let graphics='balanced';
try {
    const stored=localStorage.getItem(graphicsKey);
    if(Object.hasOwn(graphicsPresets,stored)) graphics=stored;
} catch { /* mantém o perfil padrão */ }
for(const button of document.querySelectorAll('[data-open-graphics]')){
    button.addEventListener('click',()=>{
        $('graphics-select').value=graphics;
        text('graphics-description',graphicsInfo[graphics]);
        $('graphics-dialog').showModal();
    });
}
$('graphics-close').addEventListener('click',()=>$('graphics-dialog').close());
$('graphics-select').addEventListener('change',e=>{
    if(!Object.hasOwn(graphicsPresets,e.target.value)) return;
    graphics=e.target.value;
    try {localStorage.setItem(graphicsKey,graphics);} catch { /* mantém a opção nesta sessão */ }
    text('graphics-description',graphicsInfo[graphics]);
});
try { paint = renderer(canvas,{getGraphics:()=>graphics}); }
catch (e) { text('entry-error', e.message || 'Seu navegador não conseguiu iniciar a cena 3D.'); }
requestAnimationFrame(frame);
request('/api/profile', undefined, '').then(showProfile).catch(error => text('account-error', error.message));
const saved = sessionStorage.getItem('iris.session');
if (saved && (!invite || sessionStorage.getItem('iris.room') === invite)) {
    token = saved;
    request('/api/state').then(s => { applyState(s); connect(saved); }).catch(() => reset());
}
