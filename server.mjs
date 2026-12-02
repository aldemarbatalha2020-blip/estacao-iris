import { createServer } from 'node:http';
import { randomBytes, randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { phrases, colors, cellAt, center, area, distance, move, stepMotion, visible, featureAt } from './public/station.mjs';
import { execFile } from 'node:child_process';
import { levels, findLevel } from './public/levels.mjs';
import { openAccounts } from './accounts.mjs';
import { join } from 'node:path';

const MIN = 3, MAX = 10;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const active = room => [...room.players.values()].filter(p => p.round && p.alive);
const now = () => Date.now();
const closeTo = (level, a, b, range = 2.5) => distance(a, b) <= range && visible(a, b, level);
const number = value => typeof value === 'number' && Number.isFinite(value) ? value : 0;
const invalid = (text, status = 400) => Object.assign(new Error(text), { status });
const isConnected = p => now() - p.seen < 14000;

// Busca no mapa para a criatura atravessar corredores, sem passar através de paredes.
function nextStep(level, from, to) {
    const { grid } = level;
    const a = cellAt(from), b = cellAt(to);
    if (a.x === b.x && a.z === b.z) return to;
    const start = `${a.x},${a.z}`;
    const reached = new Set([start]);
    const queue = [{ ...a, first: null }];
    for (let i = 0; i < queue.length; i++) {
        const { x, z, first } = queue[i];
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const xx = x + dx, zz = z + dz, key = `${xx},${zz}`;
            if (!grid[zz]?.[xx] || reached.has(key)) continue;
            const step = first ?? center(xx, zz);
            if (xx === b.x && zz === b.z) return step;
            reached.add(key);
            queue.push({ x: xx, z: zz, first: step });
        }
    }
    return from;
}

function spawn(level, p, i) {
    const { control, spawnRadius } = level;
    const angle = i * Math.PI * 2 / MAX;
    p.x = control.x + Math.cos(angle) * spawnRadius;
    p.z = control.z + Math.sin(angle) * spawnRadius;
    p.angle = Math.atan2(control.x - p.x, control.z - p.z);
    p.input = { x: 0, z: 0, run: false, crouch: false, until: 0 };
    Object.assign(p, { y: 0, vy: 0, crouch: false, grounded: true, speed: 0, running: false, jumpQueued: false, energy: 100 });
}

function record(room, text, type = 'notice', author = '') {
    room.log.push({ id: ++room.sequence, text, type, author });
    room.log = room.log.slice(-18);
}

function finish(room, winner, text) {
    room.phase = 'ended';
    room.winner = winner;
    room.result = text;
    room.blackoutUntil = 0;
    room.monster = null;
    room.meeting = null;
    for (const p of room.players.values()) p.working = null;
    record(room, text);
}

function checkWinner(room) {
    if (room.phase !== 'playing') return;
    if (!active(room).some(p => p.role === 'impostor')) finish(room, 'crew', 'O impostor foi identificado. O setor está seguro.');
    else if (room.done >= room.goal) finish(room, 'crew', 'A tripulação restaurou os sistemas do setor.');
    else if (!active(room).some(p => p.role === 'crew')) finish(room, 'impostor', 'A criatura eliminou a tripulação.');
}

function nearActions(room, p) {
    const idle = room.phase !== 'playing' || !p.alive || !p.round;
    if (idle) return {};
    const level = room.level;
    const done = p.role === 'crew' ? room.completed : p.fakeDone;
    const task = level.tasks.find(q => !done.has(q.id) && closeTo(level, p, q));
    const body = room.bodies.find(b => closeTo(level, p, b, 2.8));
    return {
        task: task ? { id: task.id, name: task.name } : null,
        report: body?.id ?? null,
        emergency: !p.emergency && closeTo(level, p, level.control),
        summon: p.role === 'impostor' && now() >= room.readyAt && !room.monster,
        sabotage: p.role === 'impostor' && now() >= room.sabotageReady,
        repair: p.role === 'crew' && now() < room.blackoutUntil && closeTo(level, p, level.control),
    };
}

function beginMeeting(room, p, reason) {
    room.meeting = { reason, by: p.name, until: now() + 38000, votes: new Map() };
    room.phase = 'meeting';
    room.blackoutUntil = 0;
    room.monster = null;
    room.readyAt = Math.max(room.readyAt, now() + 53000);
    room.bodies = [];
    for (const q of room.players.values()) q.working = null;
    record(room, `${p.name} convocou uma reunião. ${reason}`);
}

function resolveMeeting(room) {
    const counts = new Map();
    for (const [id, vote] of room.meeting.votes) {
        if (!room.players.get(id)?.alive) continue;
        if (vote !== 'skip' && !room.players.get(vote)?.alive) continue;
        counts.set(vote, (counts.get(vote) ?? 0) + 1);
    }
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const winner = best[0] && best[0][0] !== 'skip' && best[0][1] > (best[1]?.[1] ?? 0) ? room.players.get(best[0][0]) : null;
    room.meeting = null;
    room.phase = 'playing';
    room.readyAt = Math.min(room.readyAt, now() + 15000);
    if (winner) {
        winner.alive = false;
    }
    record(room, winner ? `${winner.name} foi retirado pela tripulação.` : 'Ninguém foi retirado. A operação continua.');
    for (const [i, p] of [...room.players.values()].entries()) spawn(room.level, p, i);
    checkWinner(room);
}

function targetScore(level, monster, player, candidates, clock) {
    const d = distance(monster, player);
    switch (level.monster.sense) {
        case 'lure': return clock < monster.lureUntil ? distance(monster.lure, player) + d * 0.18 : d;
        case 'running': return d - (player.running ? 8 : player.speed * 0.56);
        case 'standing': return d + (player.crouch ? 9 : 0);
        case 'visible': return d + (visible(monster, player, level) ? -7 : 12);
        case 'isolated': {
            const closest = candidates.reduce((nearest, other) => other === player ? nearest : Math.min(nearest, distance(player, other)), 18);
            return d - closest * 0.48;
        }
        default: return d;
    }
}

function progress(room, dt, clock) {
    if (room.phase === 'meeting') {
        if (clock >= room.meeting.until || active(room).every(p => room.meeting.votes.has(p.id))) resolveMeeting(room);
        return;
    }
    if (room.phase !== 'playing') return;
    const { level } = room;
    for (const p of active(room)) {
        const input = p.input.until >= clock ? p.input : { x: 0, z: 0, crouch: p.crouch };
        stepMotion(p, { ...input, run: p.role === 'crew' && input.run, jump: p.jumpQueued }, dt, level);
        p.jumpQueued = false;
        if (!p.working) continue;
        const panel = level.tasks.find(q => q.id === p.working.id);
        if (!closeTo(level, p, panel)) p.working = null;
        else if (clock >= p.working.until) {
            p.working = null;
            if (p.role === 'impostor') p.fakeDone.add(panel.id);
            else if (!room.completed.has(panel.id)) {
                room.completed.add(panel.id);
                room.done = room.completed.size;
                record(room, 'Um sistema foi restaurado.');
            }
        }
    }
    const m = room.monster;
    if (m && clock >= m.until) {
        room.monster = null;
        record(room, 'O sinal da criatura desapareceu.');
    } else if (m) {
        const profile = level.monster;
        const candidates = active(room).filter(p => p.role === 'crew');
        if (clock >= m.repath) {
            let target = null, score = Infinity;
            for (const p of candidates) {
                const priority = targetScore(level, m, p, candidates, clock);
                if (priority < score) { target = p; score = priority; }
            }
            const clear = target && visible(m, target, level);
            if (clear || !m.step || distance(m, m.step) < 0.24) m.step = target && (clear ? target : nextStep(level, m, target));
            m.spotted = clear;
            m.repath = clock + 210;
        }
        m.speedNow = 0;
        if (m.step) {
            const remaining = distance(m, m.step);
            const burst = profile.sense === 'visible' ? (m.spotted ? profile.burst : 0) : profile.burst * (Math.sin((clock - m.born) / 580) > 0.48 ? 1 : 0);
            const low = featureAt(m, level)?.kind === 'low';
            const speed = (m.speed + burst) * (low && profile.gait !== 'crawl' ? 0.64 : 1);
            const step = Math.min(remaining, speed * dt);
            if (remaining > 0.001) {
                const dx = m.step.x - m.x, dz = m.step.z - m.z;
                const x = m.x, z = m.z;
                m.angle = Math.atan2(dx, dz);
                move(m, dx * step / remaining, dz * step / remaining, 0.29, level);
                m.speedNow = Math.hypot(m.x - x, m.z - z) / dt;
                if (m.speedNow < 0.2) {
                    const c = cellAt(m);
                    const middle = center(c.x, c.z);
                    m.step = distance(m, middle) > 0.3 ? middle : null;
                    m.repath = clock + 130;
                }
            }
        }
        const victim = candidates.find(p => p.y < (profile.gait === 'crawl' ? 0.52 : 0.96) && closeTo(level, p, m, profile.reach));
        if (victim && clock >= m.recover) {
            victim.alive = false;
            victim.working = null;
            room.bodies.push({ id: victim.id, x: victim.x, z: victim.z, color: victim.color });
            // Uma eliminação por invocação dá tempo para denúncia até nas salas mínimas.
            room.monster = null;
            record(room, 'Um sinal vital desapareceu. Procurem rastros.');
        }
    }
    checkWinner(room);
}

function snapshot(room, p) {
    const { level } = room;
    const sight = q => distance(p, q) < 23 && visible(p, q, level);
    return {
        serverTime: now(), phase: room.phase, code: room.code, host: room.host, min: MIN, max: MAX, level: level.id,
        roster: [...room.players.values()].map(q => ({ id: q.id, name: q.name, color: q.color,
            alive: q.alive, connected: isConnected(q), ...(room.phase === 'ended' && q.round ? { role: q.role } : {}) })),
        world: active(room).filter(q => q !== p && sight(q)).map(q => ({ id: q.id, x: q.x, y: q.y, z: q.z, angle: q.angle, color: q.color,
            skin: q.crew, speed: q.speed, running: q.running, crouch: q.crouch, grounded: q.grounded })),
        bodies: room.bodies.filter(sight), monster: room.monster && sight(room.monster) ?
            { x: room.monster.x, z: room.monster.z, angle: room.monster.angle, speed: room.monster.speedNow, skin: room.monster.skin } : null,
        hunt: Boolean(room.monster), done: room.done, goal: room.goal, blackout: room.blackoutUntil > now(),
        meeting: room.meeting ? { reason: room.meeting.reason, by: room.meeting.by, until: room.meeting.until,
            voted: room.meeting.votes.has(p.id), count: room.meeting.votes.size } : null,
        log: room.log, winner: room.winner, result: room.result,
        you: { id: p.id, x: p.x, y: p.y, vy: p.vy, z: p.z, angle: p.angle, area: area(p, level), energy: p.energy,
            speed: p.speed, crouch: p.crouch, grounded: p.grounded,
            alive: p.alive, role: p.role, tasks: p.tasks, done: [...(p.role === 'impostor' ? p.fakeDone : room.completed)], working: p.working,
            readyAt: p.role === 'impostor' ? room.readyAt : 0, actions: nearActions(room, p) }
    };
}

function action(room, p, cmd) {
    if (cmd.type === 'chat') {
        const phrase = Number.isInteger(cmd.phrase) && phrases[cmd.phrase];
        if (!phrase || (room.phase !== 'lobby' && room.phase !== 'ended' && !p.alive)) throw invalid('Frase indisponível.');
        if (now() - p.lastTalk < 1150) throw invalid('Aguarde um instante para enviar outra frase.', 429);
        p.lastTalk = now();
        record(room, phrase, 'chat', p.name);
        return;
    }
    if (cmd.type === 'level') {
        if (p.id !== room.host || room.phase !== 'lobby') throw invalid('Apenas o anfitrião pode escolher a fase na sala.');
        const level = findLevel(cmd.level);
        if (!level) throw invalid('Fase inválida.');
        room.level = level;
        for (const [i, q] of [...room.players.values()].entries()) spawn(level, q, i);
        return;
    }
    if (cmd.type === 'start') {
        if (p.id !== room.host || !['lobby', 'ended'].includes(room.phase)) throw invalid('Apenas o anfitrião pode iniciar.');
        const players = [...room.players.values()].filter(isConnected);
        if (players.length < MIN) throw invalid('São necessárias 3 pessoas conectadas.');
        const level = cmd.level === undefined ? room.level : findLevel(cmd.level);
        if (!level) throw invalid('Fase inválida.');
        room.level = level;
        const impostor = players[randomInt(players.length)];
        room.phase = 'playing';
        room.readyAt = now() + 16000;
        room.blackoutUntil = 0;
        room.sabotageReady = now() + 10000;
        room.completed.clear();
        room.done = 0;
        room.goal = level.tasks.length;
        room.bodies = [];
        room.monster = null;
        room.winner = room.result = null;
        for (const [i, q] of [...room.players.values()].entries()) {
            const playing = players.includes(q);
            Object.assign(q, { round: playing, alive: playing, role: !playing ? 'observer' : q === impostor ? 'impostor' : 'crew',
                emergency: false, tasks: playing ? level.tasks.map(task => task.id) : [], fakeDone: new Set(), working: null, voice: false });
            spawn(level, q, i);
        }
        record(room, `Fase iniciada em ${level.name}. Sua função está disponível no visor.`);
        return;
    }
    if (!p.alive || !p.round) throw invalid('Você está observando a partida.');
    if (cmd.type === 'vote') {
        if (room.phase !== 'meeting' || room.meeting.votes.has(p.id)) throw invalid('Voto indisponível.');
        if (cmd.target !== 'skip' && !room.players.get(cmd.target)?.alive) throw invalid('Esse jogador não pode receber votos.');
        room.meeting.votes.set(p.id, cmd.target);
        return;
    }
    if (room.phase !== 'playing') throw invalid('Essa ação precisa de uma partida em andamento.');
    const options = nearActions(room, p);
    if (cmd.type === 'task' && options.task && !p.working) {
        p.working = { id: options.task.id, until: now() + 1750 };
        return;
    }
    if (cmd.type === 'sabotage' && options.sabotage) {
        room.blackoutUntil = now() + 28000;
        room.sabotageReady = now() + 55000;
        record(room, `Luzes sabotadas. Restaurem a energia em ${room.level.rooms[0].name}.`);
        return;
    }
    if (cmd.type === 'repair' && options.repair) {
        room.blackoutUntil = 0;
        record(room, 'A iluminação voltou.');
        return;
    }
    if (cmd.type === 'report' && options.report) {
        const body = room.bodies.find(q => q.id === options.report);
        beginMeeting(room, p, `Um rastro foi encontrado em ${area(body, room.level)}.`);
        return;
    }
    if (cmd.type === 'emergency' && options.emergency) {
        p.emergency = true;
        beginMeeting(room, p, `Alarme acionado em ${room.level.rooms[0].name}.`);
        return;
    }
    if (cmd.type === 'summon' && options.summon) {
        const clock = now();
        room.monster = { ...room.level.core, angle: 0, lure: { x: p.x, z: p.z }, lureUntil: clock + 8000,
            speed: room.level.monster.speed + (room.players.size > 4 ? 0.55 : 0), speedNow: 0, born: clock,
            until: clock + 41000, recover: clock + 1800, repath: 0, skin: p.monster };
        room.readyAt = now() + 44500;
        record(room, `Interferência nos sensores. ${room.level.monster.name} entrou na área.`);
        return;
    }
    throw invalid('Ação indisponível neste momento.');
}

const assets = new Map(Object.entries({ '/': ['index.html', 'text/html'], '/styles.css': ['styles.css', 'text/css'],
    '/mobile.css': ['mobile.css', 'text/css'], '/hud-layout.mjs': ['hud-layout.mjs', 'text/javascript'], '/biomes.mjs': ['biomes.mjs', 'text/javascript'],
    '/game.mjs': ['game.mjs', 'text/javascript'], '/station.mjs': ['station.mjs', 'text/javascript'],
    '/view.mjs': ['view.mjs', 'text/javascript'], '/touch.mjs': ['touch.mjs', 'text/javascript'], '/levels.mjs': ['levels.mjs', 'text/javascript'],
    '/wardrobe.mjs': ['wardrobe.mjs', 'text/javascript'], '/voice.mjs': ['voice.mjs', 'text/javascript'],
    '/soundscape.mjs': ['soundscape.mjs', 'text/javascript'], '/voice-worklet.mjs': ['voice-worklet.mjs', 'text/javascript'], '/voice-codec.mjs': ['voice-codec.mjs', 'text/javascript'] }));

async function body(req) {
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) throw invalid('Use conteúdo JSON.', 415);
    let data = '';
    for await (const part of req) {
        data += part.toString();
        if (data.length > 2400) throw invalid('Mensagem muito longa.', 413);
    }
    let value;
    try { value = JSON.parse(data); } catch { throw invalid('Mensagem inválida.'); }
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('Mensagem inválida.');
    return value;
}

// Clear the stored reference before ending. A timer can tick before 'close'.
function endEventStream(player) {
    const stream=player.stream;
    player.stream=null;
    if(stream&&!stream.writableEnded&&!stream.destroyed) stream.end();
}
function canWriteEvents(player) {
    const stream=player.stream;
    return Boolean(stream&&!stream.writableEnded&&!stream.destroyed&&stream.writable&&stream.writableLength<8192);
}

export function createGameServer({ accountPath = ':memory:', databaseUrl } = {}) {
    const accounts = openAccounts(accountPath, databaseUrl);
    const rooms = new Map(), tokens = new Map(), attempts = new Map();
    const respond = (res, status, data) => res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data));

    function depart(room, p) {
        endEventStream(p);
        room.players.delete(p.id);
        tokens.delete(p.token);
        if (room.host === p.id) room.host = [...room.players.values()].find(isConnected)?.id ?? room.players.keys().next().value;
        if (!room.players.size) rooms.delete(room.code);
        else checkWinner(room);
    }

    const server = createServer(async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Permissions-Policy', 'microphone=(self), camera=()');
        res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
        const method = req.method;
        const url = new URL(req.url, 'http://station.local');
        const path = url.pathname;
        try {
            if (method === 'GET' && path === '/health') {
                try { await accounts.check(); }
                catch { return respond(res, 503, { ok: false }); }
                return respond(res, 200, { ok: true, version: '2.4.0' });
            }
            if (method === 'GET' && assets.has(path)) {
                const [name, type] = assets.get(path);
                const content = await readFile(new URL(`./public/${name}`, import.meta.url));
                return res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` }).end(content);
            }
            if (method === 'GET' && path === '/api/profile') return respond(res, 200, accounts.publicProfile(await accounts.current(req)));
            if (method === 'POST' && ['/api/room', '/api/register', '/api/login'].includes(path)) {
                const ip = req.socket.remoteAddress === '127.0.0.1' ? req.socket.remoteAddress :
                    String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',').at(-1).trim();
                const key = `${path}:${ip}`;
                const recent = attempts.get(key) ?? { until: now() + 60000, count: 0 };
                if (now() > recent.until) { recent.count = 0; recent.until = now() + 60000; }
                attempts.set(key, recent);
                if (++recent.count > (path === '/api/room' ? 32 : 12)) throw invalid('Muitas tentativas. Aguarde um minuto.', 429);
                const data = await body(req);
                if (path !== '/api/room') return respond(res, path === '/api/register' ? 201 : 200,
                    await accounts.signIn(req, res, data, path === '/api/register'));
                const account = await accounts.current(req);
                if (!account) throw invalid('Entre na sua conta para jogar.', 401);
                const { name, crew, monster } = account;
                let room;
                if (data.code) {
                    room = rooms.get(String(data.code).trim().toUpperCase());
                    if (!room) throw invalid('Sala não encontrada. Confira o código.', 404);
                    if (!['lobby', 'ended'].includes(room.phase)) throw invalid('A partida já começou. Aguarde a próxima rodada.', 409);
                    for (const old of room.players.values()) if (!isConnected(old) && now() - old.seen > 30000) depart(room, old);
                    if (room.players.size >= MAX) throw invalid('Esta sala já tem 10 pessoas.', 409);
                    if ([...room.players.values()].some(p => p.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw invalid('Este apelido já está na sala.', 409);
                } else {
                    if (rooms.size >= 120) throw invalid('O servidor alcançou a capacidade de salas.', 503);
                    let code;
                    do { code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join(''); } while (rooms.has(code));
                    room = { code, host: null, phase: 'lobby', level: levels[0], players: new Map(), sequence: 0, log: [],
                        readyAt: 0, goal: 0, done: 0, completed: new Set(), bodies: [], monster: null, meeting: null,
                        blackoutUntil: 0, winner: null, result: null };
                }
                rooms.set(room.code, room);
                const token = randomBytes(24).toString('base64url');
                const p = { id: randomBytes(6).toString('hex'), token, name, crew, monster, seen: now(), stream: null,
                    color: colors.find(c => ![...room.players.values()].some(q => q.color === c)),
                    alive: true, round: false, role: null, tasks: [], fakeDone: new Set(), lastTalk: 0, lastInput: 0,
                    lastVoice: 0, voice: false };
                spawn(room.level, p, room.players.size);
                tokens.set(token, { room, p });
                room.players.set(p.id, p);
                room.host ??= p.id;
                record(room, `${p.name} entrou na sala.`);
                return respond(res, 201, { token, state: snapshot(room, p) });
            }
            if (method === 'POST' && path === '/api/logout') {
                await body(req);
                await accounts.logout(req, res);
                return respond(res, 200, { ok: true });
            }
            if (method === 'POST' && path === '/api/profile') return respond(res, 200, await accounts.wardrobe(req, await body(req)));
            if (!['/api/events', '/api/state', '/api/input', '/api/action', '/api/leave', '/api/voice'].includes(path)) return respond(res, 404, { error: 'Página não encontrada.' });
            const session = tokens.get((req.headers.authorization ?? '').replace(/^Bearer /, ''));
            if (!session) throw invalid('Sessão encerrada. Entre na sala novamente.', 401);
            const { room, p } = session;
            p.seen = now();
            if (method === 'GET' && path === '/api/events') {
                endEventStream(p);
                p.stream = res;
                const forget=()=>{ if(p.stream===res) p.stream=null; };
                res.once('close',forget);
                res.on('error',()=>{forget();if(!res.destroyed)res.destroy();});
                res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' });
                if(canWriteEvents(p))res.write(`data: ${JSON.stringify(snapshot(room, p))}\n\n`);
                return;
            }
            if (method === 'GET' && path === '/api/state') return respond(res, 200, snapshot(room, p));
            if (method !== 'POST') return respond(res, 405, { error: 'Método indisponível.' });
            if (path === '/api/leave') { depart(room, p); return respond(res, 200, { ok: true }); }
            const data = await body(req);
            if (path === '/api/voice') {
                let accepted=false;
                if(data.enabled===false) p.voice=false;
                else if(room.phase==='playing'&&p.alive&&p.round){
                    if(data.enabled===true) p.voice=true;
                    if(p.voice&&typeof data.audio==='string'&&/^[A-Za-z0-9+/]{1280}$/.test(data.audio)&&now()-p.lastVoice>=70){
                        accepted=true;
                        p.lastVoice=now();
                        const event=`event: voice\ndata: ${JSON.stringify({from:p.id,name:p.name,audio:data.audio})}\n\n`;
                        for(const recipient of active(room)){
                            if(recipient!==p&&canWriteEvents(recipient)&&
                                Math.abs(recipient.y-p.y)<3&&closeTo(room.level,p,recipient,9)) recipient.stream.write(event);
                        }
                    }
                }
                return respond(res,200,{enabled:p.voice&&room.phase==='playing'&&p.alive&&p.round,accepted});
            } else if (path === '/api/input') {
                if (now() - p.lastInput < 28) return respond(res, 200, { ok: true });
                p.lastInput = now();
                const x = Math.max(-1, Math.min(1, number(data.x))), z = Math.max(-1, Math.min(1, number(data.z)));
                const norm = Math.max(1, Math.hypot(x, z));
                p.angle = number(data.angle) % (2 * Math.PI);
                p.input = { x: x / norm, z: z / norm, run: data.run === true, crouch: data.crouch === true, until: now() + 200 };
                if (data.jump === true && room.phase === 'playing' && p.alive) p.jumpQueued = true;
            } else action(room, p, data);
            respond(res, 200, { ok: true });
        } catch (e) {
            if (!res.headersSent) respond(res, e.status ?? 500, { error: e.status ? e.message : 'Não foi possível concluir esta ação.' });
            else res.end();
        }
    });

    let previous = now(), frame = 0;
    const ticker = setInterval(() => {
        const clock = now(), dt = Math.min(0.085, (clock - previous) / 1000);
        previous = clock;
        frame++;
        for (const room of rooms.values()) {
            if (frame % 30 === 0) {
                for (const p of room.players.values()) {
                    if (p.stream && clock - p.seen > 40000) endEventStream(p);
                    if (clock - p.seen > (room.phase === 'playing' || room.phase === 'meeting' ? 50000 : 65000)) depart(room, p);
                }
                if (!isConnected(room.players.get(room.host) ?? { seen: 0 })) {
                    room.host = [...room.players.values()].find(isConnected)?.id ?? room.host;
                }
            }
            progress(room, dt, clock);
            if (frame % 2 === 0) for (const p of room.players.values()) {
                if (canWriteEvents(p)) p.stream.write(`data: ${JSON.stringify(snapshot(room, p))}\n\n`);
            }
        }
        if (frame % 300 === 0) for (const [key, value] of attempts) if (clock > value.until) attempts.delete(key);
    }, 34);
    ticker.unref();
    server.on('close', () => { clearInterval(ticker); accounts.close(); });
    return { server, rooms, ready: accounts.ready };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    const databaseUrl = process.env.IRIS_DATABASE_URL;
    if (process.env.RENDER === 'true' && !databaseUrl) throw new Error('Configure IRIS_DATABASE_URL para salvar as contas no Render.');
    const { server, ready } = createGameServer({
        accountPath: process.env.IRIS_ACCOUNT_DB || join(process.cwd(), 'data', 'accounts.sqlite'), databaseUrl
    });
    await ready;
    const port = Number(process.env.PORT || 10000);
    server.listen(port, '0.0.0.0', () => {
        const localUrl = `http://localhost:${port}/`;
        console.log(`O Sepulcro de Vharûn pronto em ${localUrl}`);
        if (process.platform === 'win32' && process.argv.includes('--abrir')) {
            execFile('rundll32.exe', ['url.dll,FileProtocolHandler', localUrl], error => {
                if (error) console.log(`Abra ${localUrl} no navegador.`);
            });
        }
    });
}
