import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createGameServer } from '../server.mjs';
import { grid, center, control, core, panels, phrases, cellAt, move, walkable } from '../public/station.mjs';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function fixture(t) {
    const { server, rooms } = createGameServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = `http://127.0.0.1:${server.address().port}`;
    t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
    async function call(path, data, token) {
        const res = await fetch(url + path, {
            method: data === undefined ? 'GET' : 'POST',
            headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
            ...(data === undefined ? {} : { body: JSON.stringify(data) })
        });
        return { status: res.status, payload: await res.json() };
    }
    async function join(name, code) {
        const r = await call('/api/room', { name, code });
        assert.equal(r.status, 201);
        return r.payload;
    }
    return { url, rooms, call, join };
}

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
    assert.equal((await call('/api/room', { name: 'Extra', code: host.state.code })).status, 409);
    assert.equal((await call('/api/action', { type: 'start' }, host.token)).status, 200);
    assert.equal(rooms.get(host.state.code).goal, 18);
    for (const name of ['Cora', 'Duda', 'José']) await join(name, other.state.code);
    assert.equal((await call('/api/action', { type: 'start' }, other.token)).status, 200);
    assert.equal(rooms.get(other.state.code).goal, 6);
    const room = rooms.get(other.state.code);
    const crew = [...room.players.values()].find(p => p.role === 'crew');
    const panel = panels.find(p => p.id === crew.tasks[0]);
    Object.assign(crew, { x: panel.x, z: panel.z });
    assert.equal((await call('/api/action', { type: 'task' }, crew.token)).status, 200);
    await wait(1900);
    assert.equal(room.done, 1);
});
