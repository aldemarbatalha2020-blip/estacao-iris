import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createGameServer } from '../server.mjs';
import { grid, center, control, core, panels, phrases, cellAt, move, walkable, stepMotion, STEP_HEIGHT } from '../public/station.mjs';
import { levels, nextLevel } from '../public/levels.mjs';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function fixture(t) {
    const { server, rooms } = createGameServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = `http://127.0.0.1:${server.address().port}`;
    t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
    async function call(path, data, token, cookie) {
        const res = await fetch(url + path, {
            method: data === undefined ? 'GET' : 'POST',
            headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cookie ? { Cookie: cookie } : {}),
                ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
            ...(data === undefined ? {} : { body: JSON.stringify(data) })
        });
        return { status: res.status, payload: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
    }
    const cookies = new Map();
    async function join(name, code) {
        if (!cookies.has(name)) {
            const registered = await call('/api/register', { name, password: 'teste-iris-2026' });
            assert.equal(registered.status, 201);
            cookies.set(name, registered.cookie);
        }
        const r = await call('/api/room', { code }, null, cookies.get(name));
        assert.equal(r.status, 201);
        return r.payload;
    }
    return { url, rooms, call, join };
}

test('uma conexão encerrada não recebe eventos durante os próximos ticks', async t=>{
    const {rooms,join,call}=await fixture(t);
    const a=await join('Reconexão');
    const player=[...rooms.get(a.state.code).players.values()][0];
    let writes=0;
    player.stream={writableEnded:true,destroyed:false,writable:true,writableLength:0,
        write(){writes++;},end(){throw Error('não se encerra duas vezes');}};
    await wait(180);
    assert.equal(writes,0);
    assert.equal((await call('/api/state',undefined,a.token)).status,200);
    assert.equal((await call('/api/leave',{},a.token)).status,200);
    assert.equal(player.stream,null);
});

test('a planta liga todos os painéis ao Controle e respeita colisões de parede', () => {
    const start = cellAt(control);
    const queue = [start];
    const ids = new Set([`${start.x},${start.z}`]);
    for (let i = 0; i < queue.length; i++) {
        const { x, z } = queue[i];
        for (const [a, b] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
            const id = `${a},${b}`;
            if (!grid[b]?.[a] || ids.has(id)) continue;
            ids.add(id);
            queue.push({ x: a, z: b });
        }
    }
    for (const p of [...panels, core]) {
        const c = cellAt(p);
        assert.ok(ids.has(`${c.x},${c.z}`));
    }
    assert.equal(queue.length, grid.flat().filter(Boolean).length);
    const p = center(2, 2);
    for (let i = 0; i < 40; i++) move(p, -0.08, 0);
    assert.ok(walkable(p));
    assert.ok(p.x > 6.25 && p.x < 6.6);
});

test('salas, comunicação por frases, invocação, denúncia e voto funcionam com três clientes', async t => {
    const { url, rooms, call, join } = await fixture(t);
    const a = await join('Luna');
    const code = a.state.code;
    const b = await join('Rio', code);
    assert.equal((await call('/api/action', { type: 'start' }, a.token)).status, 400);
    const c = await join('Sol', code);
    const clients = [a, b, c];
    assert.equal((await call('/api/action', { type: 'start' }, b.token)).status, 400);
    assert.equal((await call('/api/action', { type: 'start' }, a.token)).status, 200);
    const read = async client => (await call('/api/state', undefined, client.token)).payload;
    const all = await Promise.all(clients.map(read));
    assert.equal(all.filter(s => s.you.role === 'impostor').length, 1);
    assert.ok(all.every(s => s.roster.every(p => !Object.hasOwn(p, 'role'))));
    const i = all.findIndex(s => s.you.role === 'impostor');
    const impostor = clients[i];
    const crew = clients.filter(client => client !== impostor);
    const live = rooms.get(code);
    assert.equal((await call('/api/action', { type: 'attack' }, impostor.token)).status, 400);
    assert.equal((await call('/api/action', { type: 'chat', message: 'texto livre' }, a.token)).status, 400);
    assert.equal((await call('/api/action', { type: 'chat', phrase: 1 }, a.token)).status, 200);
    assert.ok((await read(b)).log.some(entry => entry.text === phrases[1]));
    assert.equal((await call('/api/action', { type: 'chat', phrase: 2 }, a.token)).status, 429);
    assert.equal((await call('/api/action', { type: 'summon' }, crew[0].token)).status, 400);
    assert.equal((await call('/api/action', { type: 'summon' }, impostor.token)).status, 400);

    const abort = new AbortController();
    const events = await fetch(url + '/api/events', { signal: abort.signal, headers: { Authorization: `Bearer ${crew[1].token}` } });
    assert.equal(events.headers.get('content-type'), 'text/event-stream');
    const stream = events.body.getReader();
    assert.match(new TextDecoder().decode((await stream.read()).value), /data: .*"phase":"playing"/);
    abort.abort();

    live.readyAt = Date.now() - 1;
    assert.equal((await call('/api/action', { type: 'summon' }, impostor.token)).status, 200);
    const traitor = [...live.players.values()].find(p => p.token === impostor.token);
    const victim = [...live.players.values()].find(p => p.token === crew[0].token);
    const witness = [...live.players.values()].find(p => p.token === crew[1].token);
    Object.assign(traitor, core);
    Object.assign(victim, { x: core.x + 0.42, z: core.z });
    live.monster.recover = Date.now() - 1;
    await wait(130);
    assert.equal(traitor.alive, true);
    assert.equal(victim.alive, false);
    assert.equal(live.bodies.length, 1);
    Object.assign(witness, core);
    assert.equal((await call('/api/action', { type: 'report' }, crew[1].token)).status, 200);
    assert.equal((await read(impostor)).phase, 'meeting');
    assert.equal((await call('/api/action', { type: 'vote', target: traitor.id }, crew[0].token)).status, 400);
    assert.equal((await call('/api/action', { type: 'vote', target: traitor.id }, crew[1].token)).status, 200);
    assert.equal((await call('/api/action', { type: 'vote', target: traitor.id }, crew[1].token)).status, 400);
    assert.equal((await call('/api/action', { type: 'vote', target: traitor.id }, impostor.token)).status, 200);
    await wait(100);
    assert.equal((await read(crew[1])).winner, 'crew');
});

test('limite de dez conexões e início com quatro jogadores', async t => {
    const { rooms, call, join } = await fixture(t);
    const host = await join('Zeta');
    const other = await join('Beta');
    for (let i = 1; i < 10; i++) await join(`Equipe ${i}`, host.state.code);
    const extra = await call('/api/login', { name: 'Beta', password: 'teste-iris-2026' });
    assert.equal((await call('/api/room', { code: host.state.code }, null, extra.cookie)).status, 409);
    assert.equal((await call('/api/action', { type: 'start' }, host.token)).status, 200);
    assert.equal(rooms.get(host.state.code).goal, 20);
    for (const name of ['Equipe 1', 'Equipe 2', 'Equipe 3']) await join(name, other.state.code);
    assert.equal((await call('/api/action', { type: 'start' }, other.token)).status, 200);
    assert.equal(rooms.get(other.state.code).goal, 20);
    const room = rooms.get(other.state.code);
    const crew = [...room.players.values()].find(p => p.role === 'crew');
    const panel = room.level.tasks.find(p => p.id === crew.tasks[0]);
    Object.assign(crew, { x: panel.x, z: panel.z });
    assert.equal((await call('/api/action', { type: 'task' }, crew.token)).status, 200);
    await wait(1900);
    assert.equal(room.done, 1);
});

test('tarefas falsas, sabotagem e voz são validadas durante uma partida de três jogadores', async t => {
    const { url, rooms, call, join } = await fixture(t);
    const host = await join('Aline');
    const code = host.state.code;
    await join('Bia', code);
    await join('Caio', code);
    assert.equal((await call('/api/action', { type: 'start' }, host.token)).status, 200);
    const room = rooms.get(code);
    const players = [...room.players.values()];
    const impostor = players.find(p => p.role === 'impostor');
    const [crew, far] = players.filter(p => p.role === 'crew');
    const system = room.level.tasks[0];
    for (const p of players) Object.assign(p, { x: system.x, z: system.z });
    for (const p of [impostor, crew, far]) {
        assert.equal((await call('/api/action', { type: 'task' }, p.token)).status, 200);
        assert.equal(p.working.id, system.id);
    }
    for (const p of players) p.working.until = Date.now() - 1;
    await wait(90);
    assert.equal(impostor.fakeDone.has(system.id), true);
    assert.equal(room.done, 1);
    assert.equal(room.goal, 20);
    assert.equal((await call('/api/action', { type: 'sabotage' }, crew.token)).status, 400);
    room.sabotageReady = Date.now() - 1;
    assert.equal((await call('/api/action', { type: 'sabotage' }, impostor.token)).status, 200);
    assert.equal((await call('/api/state', undefined, crew.token)).payload.blackout, true);
    assert.equal((await call('/api/action', { type: 'repair' }, crew.token)).status, 400);
    Object.assign(crew, control);
    assert.equal((await call('/api/action', { type: 'repair' }, crew.token)).status, 200);
    assert.equal((await call('/api/state', undefined, crew.token)).payload.blackout, false);

    Object.assign(impostor, control);
    Object.assign(far, core);
    const payload = 'A'.repeat(1280);
    const controller = new AbortController();
    try {
        assert.equal((await call('/api/voice', { enabled: true }, impostor.token)).payload.enabled, true);
        const nearChunks = [], farChunks = [];
        function startListening(player, chunks) {
            return fetch(url + '/api/events', { signal: controller.signal, headers: { Authorization: `Bearer ${player.token}` } })
                .then(response => {
                    assert.equal(response.status, 200);
                    const decoder = new TextDecoder();
                    const done = (async () => {
                        for await (const chunk of response.body) chunks.push(decoder.decode(chunk, { stream: true }));
                    })().catch(error => { if (!controller.signal.aborted) throw error; });
                    return { done };
                });
        }
        const subscribers = await Promise.all([startListening(crew, nearChunks), startListening(far, farChunks)]);
        try {
            const rejected = await call('/api/voice', { audio: 'inválido' }, impostor.token);
            assert.equal(rejected.payload.accepted, false);
            const published = await call('/api/voice', { audio: payload }, impostor.token);
            assert.equal(published.payload.accepted, true);
            for (let i = 0; i < 12 && !nearChunks.join('').includes('event: voice'); i++) await wait(50);
            assert.ok(nearChunks.join('').includes(`"from":"${impostor.id}"`));
            assert.ok(farChunks.join('').includes('data: '));
            assert.ok(!farChunks.join('').includes('event: voice'));
            assert.equal((await call('/api/voice', { enabled: false }, impostor.token)).payload.enabled, false);
        } finally { controller.abort(); await Promise.all(subscribers.map(result => result.done)); }
    } finally { controller.abort(); }

    for (const task of room.level.tasks.slice(1)) {
        Object.assign(crew, { x: task.x, z: task.z });
        assert.equal((await call('/api/action', { type: 'task' }, crew.token)).status, 200);
        crew.working.until = Date.now() - 1;
        const remaining = room.done;
        for (let i = 0; i < 10 && room.done === remaining; i++) await wait(15);
        assert.equal(room.done, remaining + 1);
    }
    assert.equal(room.done, 20);
    assert.equal(room.winner, 'crew');
});

test('as dez fases têm layouts e monstros distintos e uma rota para cada objetivo', () => {
    assert.equal(levels.length, 11);
    assert.equal(new Set(levels.map(level => level.monster.id)).size, 11);
    assert.equal(new Set(levels.map(level => JSON.stringify(level.grid))).size, 11);
    for (const [index, level] of levels.entries()) {
        const cells = [cellAt(level.control)];
        const seen = new Set(cells.map(({ x, z }) => `${x},${z}`));
        for (const { x, z } of cells) {
            for (const [a, b] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
                const key = `${a},${b}`;
                if (!level.grid[b]?.[a] || seen.has(key)) continue;
                seen.add(key);
                cells.push({ x: a, z: b });
            }
        }
        assert.equal(cells.length, level.grid.flat().filter(Boolean).length, level.name);
        for (const objective of [...level.panels, level.core]) {
            const { x, z } = cellAt(objective);
            assert.ok(seen.has(`${x},${z}`), level.name);
        }
        if (index) assert.ok(level.features.size, level.name);
        assert.equal(nextLevel(level.id), levels[index + 1]);
    }
});

test('pulo atravessa barreiras e o agachamento permite entrar em passagens baixas', () => {
    const terrain = { grid: [[1, 1, 1, 1, 1]], features: new Map([
        ['1,0', { x: 1, z: 0, axis: 'x', kind: 'low' }],
        ['3,0', { x: 3, z: 0, axis: 'x', kind: 'step' }]
    ]) };
    const advance = (player, frames, crouch = false, jump = false) => {
        for (let i = 0; i < frames; i++) stepMotion(player, { x: 1, z: 0, crouch, jump: jump && i === 0 }, 1 / 60, terrain);
    };
    const player = { ...center(0, 0), y: 0, vy: 0, grounded: true, energy: 100 };
    advance(player, 28);
    assert.ok(player.x < 3);
    advance(player, 30, true);
    assert.ok(player.x > 3 && player.crouch);
    advance(player, 25);
    assert.equal(player.crouch, true);
    advance(player, 75);
    assert.equal(player.crouch, false);
    assert.ok(player.x < 10.2 && player.y === 0);
    advance(player, 1, false, true);
    assert.ok(player.y > 0 && !player.grounded);
    const initialVelocity = player.vy;
    advance(player, 2, false, true);
    assert.ok(player.vy < initialVelocity);
    advance(player, 22);
    assert.ok(player.x > 11 && player.y >= STEP_HEIGHT);
    advance(player, 35);
    assert.ok(player.grounded && player.y === 0);
});

test('o anfitrião escolhe a fase para toda a sala e pode avançar após a partida', async t => {
    const { rooms, call, join } = await fixture(t);
    const host = await join('Íris');
    const code = host.state.code;
    const guest = await join('Raul', code);
    const third = await join('Nara', code);
    const stage = levels[3];
    assert.equal((await call('/api/action', { type: 'level', level: stage.id }, guest.token)).status, 400);
    assert.equal((await call('/api/action', { type: 'level', level: stage.id }, host.token)).status, 200);
    assert.equal((await call('/api/state', undefined, guest.token)).payload.level, stage.id);
    assert.equal((await call('/api/action', { type: 'start' }, host.token)).status, 200);
    const active = await Promise.all([host, guest, third].map(({ token }) => call('/api/state', undefined, token)));
    assert.ok(active.every(({ payload }) => payload.phase === 'playing' && payload.level === stage.id));
    const room = rooms.get(code);
    for (const p of room.players.values()) assert.ok(p.tasks.every(id => stage.tasks.some(task => task.id === id)));
    assert.equal(Object.hasOwn(active[0].payload, 'deadline'), false);
    const impostor = [...room.players.values()].find(p => p.role === 'impostor');
    assert.equal((await call('/api/leave', {}, impostor.token)).status, 200);
    await wait(120);
    assert.equal(room.phase, 'ended');
    const names = new Map([[host.token, 'Íris'], [guest.token, 'Raul'], [third.token, 'Nara']]);
    const rejoined = await join(names.get(impostor.token), code);
    const nextHost = [...room.players.values()].find(p => p.id === room.host);
    const observer = rejoined.token === nextHost.token ? guest.token : rejoined.token;
    assert.equal((await call('/api/action', { type: 'start', level: nextLevel(stage.id).id }, nextHost.token)).status, 200);
    assert.equal((await call('/api/state', undefined, observer)).payload.level, nextLevel(stage.id).id);
});
