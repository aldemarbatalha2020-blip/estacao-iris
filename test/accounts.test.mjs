import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createGameServer } from '../server.mjs';

test('conta, sessão e skins sobrevivem à reinicialização', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'iris-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const accountPath = join(dir, 'profiles.db');
    let server;
    async function request(path, payload, cookie) {
        const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
            method: payload ? 'POST' : 'GET',
            headers: { ...(cookie ? { cookie } : {}), ...(payload ? { 'content-type': 'application/json' } : {}) },
            body: payload ? JSON.stringify(payload) : undefined
        });
        return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie') };
    }
    async function start() {
        ({ server } = createGameServer({ accountPath }));
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
    }
    const stop = async () => {
        if (!server?.listening) return;
        server.close();
        server.closeAllConnections();
        await once(server, 'close');
    };
    try {
        await start();
        assert.equal((await request('/api/room', {})).status, 401);
        const account = { name: 'Nébula', password: 'mantem-essa-senha' };
        const registered = await request('/api/register', account);
        assert.equal(registered.status, 201);
        assert.match(registered.cookie, /HttpOnly; SameSite=Strict/);
        const cookie = registered.cookie.split(';')[0];
        const selected = { name: 'Nébula', crew: 'solar', monster: 'bioluz' };
        assert.equal((await request('/api/profile', { crew: 'constructor', monster: 'bioluz' }, cookie)).status, 400);
        assert.deepEqual((await request('/api/profile', selected, cookie)).data, selected);
        await stop();
        await start();
        assert.deepEqual((await request('/api/profile', undefined, cookie)).data, selected);
        assert.equal((await request('/api/login', { ...account, password: 'senha-incorreta' })).status, 401);
        assert.deepEqual((await request('/api/login', { ...account, name: 'NÉBULA' })).data, selected);
        await request('/api/logout', {}, cookie);
        assert.equal((await request('/api/profile', undefined, cookie)).data, null);
    } finally { await stop(); }
});
