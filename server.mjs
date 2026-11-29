import { createServer } from 'node:http';
import { randomBytes, randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { grid, CELL, control, core, panels, phrases, colors, cellAt, center, area, distance, move, visible } from './public/station.mjs';

const MIN = 3, MAX = 10;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const active = room => [...room.players.values()].filter(p => p.round && p.alive);
const now = () => Date.now();
const closeTo = (a, b, range = 2.5) => distance(a, b) <= range && visible(a, b);
const number = value => typeof value === 'number' && Number.isFinite(value) ? value : 0;
const invalid = (text, status = 400) => Object.assign(new Error(text), { status });
const isConnected = p => now() - p.seen < 14000;

// Busca no mapa para a criatura atravessar corredores, sem passar através de paredes.
function nextStep(from, to) {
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

function spawn(p, i) {
    const angle = i * Math.PI * 2 / MAX;
    p.x = control.x + Math.cos(angle) * 4.5;
    p.z = control.z + Math.sin(angle) * 4.5;
    p.angle = Math.atan2(control.x - p.x, control.z - p.z);
    p.input = { x: 0, z: 0, run: false, until: 0 };
    p.energy = 100;
}

function record(room, text, type = 'notice', author = '') {
    room.log.push({ id: ++room.sequence, text, type, author });
    room.log = room.log.slice(-18);
}

function finish(room, winner, text) {
    room.phase = 'ended';
    room.winner = winner;
    room.result = text;
    room.deadline = 0;
    room.monster = null;
    room.meeting = null;
    for (const p of room.players.values()) p.working = null;
    record(room, text);
}

function checkWinner(room) {
    if (room.phase !== 'playing') return;
    if (!active(room).some(p => p.role === 'impostor')) finish(room, 'crew', 'O impostor foi identificado. A estação está segura.');
    else if (room.done >= room.goal) finish(room, 'crew', 'A tripulação restaurou os sistemas da estação.');
    else if (!active(room).some(p => p.role === 'crew')) finish(room, 'impostor', 'A criatura eliminou a tripulação.');
    else if (now() >= room.deadline) finish(room, 'impostor', 'O tempo acabou antes que a estação fosse restaurada.');
}

function nearActions(room, p) {
    const idle = room.phase !== 'playing' || !p.alive || !p.round;
    if (idle) return {};
    const task = p.role === 'crew' && panels.find(q => p.tasks.includes(q.id) && !p.done.includes(q.id) && closeTo(p, q));
    const body = room.bodies.find(b => closeTo(p, b, 2.8));
    return {
        task: task ? { id: task.id, name: task.name } : null,
        report: body?.id ?? null,
        emergency: !p.emergency && closeTo(p, control),
        summon: p.role === 'impostor' && now() >= room.readyAt && !room.monster,
    };
}

function beginMeeting(room, p, reason) {
    room.meeting = { reason, by: p.name, until: now() + 38000, votes: new Map(), paused: room.deadline - now() };
    room.phase = 'meeting';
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
    const remaining = room.meeting.paused;
    room.meeting = null;
    room.phase = 'playing';
    room.deadline = now() + Math.max(0, remaining);
    room.readyAt = Math.min(room.readyAt, now() + 15000);
    if (winner) {
        winner.alive = false;
        if (winner.role === 'crew') room.goal = Math.max(1, room.goal - (winner.tasks.length - winner.done.length));
    }
    record(room, winner ? `${winner.name} foi retirado da estação pela tripulação.` : 'Ninguém foi retirado. A operação continua.');
    for (const [i, p] of [...room.players.values()].entries()) spawn(p, i);
    checkWinner(room);
}

function progress(room, dt, clock) {
    if (room.phase === 'meeting') {
        if (clock >= room.meeting.until || active(room).every(p => room.meeting.votes.has(p.id))) resolveMeeting(room);
        return;
    }
    if (room.phase !== 'playing') return;
    for (const p of active(room)) {
        const input = p.input;
        if (input.until >= clock && (input.x || input.z)) {
            const run = p.role === 'crew' && input.run && p.energy > 1;
            const speed = run ? 7.2 : 4.65;
            p.energy = Math.max(0, p.energy + (run ? -22 : 13) * dt);
            move(p, input.x * speed * dt, input.z * speed * dt);
        } else p.energy = Math.min(100, p.energy + 16 * dt);
        p.energy = Math.min(100, p.energy);
        if (!p.working) continue;
        const panel = panels.find(q => q.id === p.working.id);
        if (!closeTo(p, panel)) p.working = null;
        else if (clock >= p.working.until) {
            p.done.push(panel.id);
            p.working = null;
            room.done++;
            record(room, 'Um sistema foi restaurado.');
        }
    }
    const m = room.monster;
    if (m && clock >= m.until) {
        room.monster = null;
        record(room, 'O sinal da criatura desapareceu.');
    } else if (m) {
        const candidates = active(room).filter(p => p.role === 'crew');
        if (clock >= m.repath) {
            const source = clock < m.lureUntil ? m.lure : m;
            const target = candidates.reduce((best, p) => !best || distance(source, p) < distance(source, best) ? p : best, null);
            m.step = target && (visible(m, target) ? target : nextStep(m, target));
            m.repath = clock + 210;
        }
        if (m.step) {
            const remaining = distance(m, m.step);
            const step = Math.min(remaining, m.speed * dt);
            if (remaining > 0.001) {
                const dx = m.step.x - m.x, dz = m.step.z - m.z;
                m.angle = Math.atan2(dx, dz);
                move(m, dx * step / remaining, dz * step / remaining, 0.29);
            }
        }
        const victim = candidates.find(p => closeTo(p, m, 0.96));
        if (victim && clock >= m.recover) {
            victim.alive = false;
            victim.working = null;
            room.bodies.push({ id: victim.id, x: victim.x, z: victim.z, color: victim.color });
            room.goal = Math.max(1, room.goal - (victim.tasks.length - victim.done.length));
            // Uma eliminação por invocação dá tempo para denúncia até nas salas mínimas.
            room.monster = null;
            record(room, 'Um sinal vital desapareceu. Procurem rastros.');
        }
    }
    checkWinner(room);
}

function snapshot(room, p) {
    const sight = q => distance(p, q) < 23 && visible(p, q);
    return {
        serverTime: now(), phase: room.phase, code: room.code, host: room.host, min: MIN, max: MAX,
        roster: [...room.players.values()].map(q => ({ id: q.id, name: q.name, color: q.color,
            alive: q.alive, connected: isConnected(q), ...(room.phase === 'ended' && q.round ? { role: q.role } : {}) })),
        world: active(room).filter(q => q !== p && sight(q)).map(q => ({ id: q.id, x: q.x, z: q.z, angle: q.angle, color: q.color })),
        bodies: room.bodies.filter(sight), monster: room.monster && sight(room.monster) ?
            { x: room.monster.x, z: room.monster.z, angle: room.monster.angle } : null,
        hunt: Boolean(room.monster), done: room.done, goal: room.goal, deadline: room.deadline,
        meeting: room.meeting ? { reason: room.meeting.reason, by: room.meeting.by, until: room.meeting.until,
            voted: room.meeting.votes.has(p.id), count: room.meeting.votes.size } : null,
        log: room.log, winner: room.winner, result: room.result,
        you: { id: p.id, x: p.x, z: p.z, angle: p.angle, area: area(p), energy: p.energy,
            alive: p.alive, role: p.role, tasks: p.tasks, done: p.done, working: p.working,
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
    if (cmd.type === 'start') {
        if (p.id !== room.host || !['lobby', 'ended'].includes(room.phase)) throw invalid('Apenas o anfitrião pode iniciar.');
        const players = [...room.players.values()].filter(isConnected);
        if (players.length < MIN) throw invalid('São necessárias 3 pessoas conectadas.');
        const impostor = players[randomInt(players.length)];
        room.phase = 'playing';
        room.deadline = now() + 335000;
        room.readyAt = now() + 16000;
        room.done = 0;
        room.goal = (players.length - 1) * 2;
        room.bodies = [];
        room.monster = null;
        room.winner = room.result = null;
        for (const [i, q] of [...room.players.values()].entries()) {
            const playing = players.includes(q);
            const first = randomInt(panels.length);
            const second = (first + 1 + randomInt(panels.length - 1)) % panels.length;
            Object.assign(q, { round: playing, alive: playing, role: !playing ? 'observer' : q === impostor ? 'impostor' : 'crew',
                emergency: false, tasks: playing && q !== impostor ? [panels[first].id, panels[second].id] : [], done: [], working: null });
            spawn(q, i);
        }
        record(room, 'Portas abertas. Sua função está disponível no visor.');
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
    if (cmd.type === 'report' && options.report) {
        const body = room.bodies.find(q => q.id === options.report);
        beginMeeting(room, p, `Um rastro foi encontrado em ${area(body)}.`);
        return;
    }
    if (cmd.type === 'emergency' && options.emergency) {
        p.emergency = true;
        beginMeeting(room, p, 'Alarme acionado no Controle.');
        return;
    }
    if (cmd.type === 'summon' && options.summon) {
        room.monster = { ...core, angle: 0, lure: { x: p.x, z: p.z }, lureUntil: now() + 8000,
            speed: room.players.size <= 4 ? 6.8 : 7.35, until: now() + 41000, recover: now() + 1800, repath: 0 };
        room.readyAt = now() + 44500;
        record(room, 'Interferência nos sensores. Uma criatura entrou na estação.');
        return;
    }
    throw invalid('Ação indisponível neste momento.');
}

const assets = new Map(Object.entries({ '/': ['index.html', 'text/html'], '/styles.css': ['styles.css', 'text/css'],
    '/mobile.css': ['mobile.css', 'text/css'],
    '/game.mjs': ['game.mjs', 'text/javascript'], '/station.mjs': ['station.mjs', 'text/javascript'],
    '/view.mjs': ['view.mjs', 'text/javascript'], '/touch.mjs': ['touch.mjs', 'text/javascript'] }));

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

export function createGameServer() {
    const rooms = new Map(), tokens = new Map(), attempts = new Map();
    const respond = (res, status, data) => res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data));

    function depart(room, p) {
        p.stream?.end();
        room.players.delete(p.id);
        tokens.delete(p.token);
        if (room.host === p.id) room.host = [...room.players.values()].find(isConnected)?.id ?? room.players.keys().next().value;
        if (p.round && p.alive && p.role === 'crew') room.goal = Math.max(1, room.goal - (p.tasks.length - p.done.length));
        if (!room.players.size) rooms.delete(room.code);
        else checkWinner(room);
    }

    const server = createServer(async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
        const method = req.method;
        const url = new URL(req.url, 'http://station.local');
        const path = url.pathname;
        try {
            if (method === 'GET' && path === '/health') return respond(res, 200, { ok: true });
            if (method === 'GET' && assets.has(path)) {
                const [name, type] = assets.get(path);
                const content = await readFile(new URL(`./public/${name}`, import.meta.url));
                return res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` }).end(content);
            }
            if (method === 'POST' && path === '/api/room') {
                const ip = req.socket.remoteAddress === '127.0.0.1' ? req.socket.remoteAddress :
                    String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',').at(-1).trim();
                const recent = attempts.get(ip) ?? { until: now() + 60000, count: 0 };
                if (now() > recent.until) { recent.count = 0; recent.until = now() + 60000; }
                attempts.set(ip, recent);
                if (++recent.count > 32) throw invalid('Muitas tentativas. Aguarde um minuto.', 429);
                const data = await body(req);
                const name = typeof data.name === 'string' ? data.name.trim().normalize('NFC') : '';
                if (!/^[\p{L}\p{N} _-]{2,18}$/u.test(name)) throw invalid('Use um apelido com 2 a 18 caracteres, sem símbolos especiais.');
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
                    room = { code, host: null, phase: 'lobby', players: new Map(), sequence: 0, log: [], deadline: 0,
                        readyAt: 0, goal: 0, done: 0, bodies: [], monster: null, meeting: null, winner: null, result: null };
                }
                rooms.set(room.code, room);
                const token = randomBytes(24).toString('base64url');
                const p = { id: randomBytes(6).toString('hex'), token, name, seen: now(), stream: null,
                    color: colors.find(c => ![...room.players.values()].some(q => q.color === c)),
                    alive: true, round: false, role: null, tasks: [], done: [], lastTalk: 0, lastInput: 0 };
                spawn(p, room.players.size);
                tokens.set(token, { room, p });
                room.players.set(p.id, p);
                room.host ??= p.id;
                record(room, `${p.name} entrou na sala.`);
                return respond(res, 201, { token, state: snapshot(room, p) });
            }
            if (!['/api/events', '/api/state', '/api/input', '/api/action', '/api/leave'].includes(path)) return respond(res, 404, { error: 'Página não encontrada.' });
            const session = tokens.get((req.headers.authorization ?? '').replace(/^Bearer /, ''));
            if (!session) throw invalid('Sessão encerrada. Entre na sala novamente.', 401);
            const { room, p } = session;
            p.seen = now();
            if (method === 'GET' && path === '/api/events') {
                p.stream?.end();
                p.stream = res;
                res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' });
                res.write(`data: ${JSON.stringify(snapshot(room, p))}\n\n`);
                res.on('close', () => { if (p.stream === res) p.stream = null; });
                return;
            }
            if (method === 'GET' && path === '/api/state') return respond(res, 200, snapshot(room, p));
            if (method !== 'POST') return respond(res, 405, { error: 'Método indisponível.' });
            if (path === '/api/leave') { depart(room, p); return respond(res, 200, { ok: true }); }
            const data = await body(req);
            if (path === '/api/input') {
                if (now() - p.lastInput < 28) return respond(res, 200, { ok: true });
                p.lastInput = now();
                const x = Math.max(-1, Math.min(1, number(data.x))), z = Math.max(-1, Math.min(1, number(data.z)));
                const norm = Math.max(1, Math.hypot(x, z));
                p.angle = number(data.angle) % (2 * Math.PI);
                p.input = { x: x / norm, z: z / norm, run: data.run === true, until: now() + 200 };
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
                    if (p.stream && clock - p.seen > 40000) p.stream.end();
                    if (clock - p.seen > (room.phase === 'playing' || room.phase === 'meeting' ? 50000 : 65000)) depart(room, p);
                }
                if (!isConnected(room.players.get(room.host) ?? { seen: 0 })) {
                    room.host = [...room.players.values()].find(isConnected)?.id ?? room.host;
                }
            }
            progress(room, dt, clock);
            if (frame % 2 === 0) for (const p of room.players.values()) {
                if (p.stream && p.stream.writableLength < 8192) p.stream.write(`data: ${JSON.stringify(snapshot(room, p))}\n\n`);
            }
        }
        if (frame % 300 === 0) for (const [key, value] of attempts) if (clock > value.until) attempts.delete(key);
    }, 34);
    ticker.unref();
    server.on('close', () => clearInterval(ticker));
    return { server, rooms };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    const { server } = createGameServer();
    const port = Number(process.env.PORT || 10000);
    server.listen(port, '0.0.0.0', () => console.log(`Estação Íris pronta na porta ${port}`));
}
