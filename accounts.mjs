import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { crewSkins, monsterSkins } from './public/wardrobe.mjs';

const derive = promisify(scrypt);
const ttl = 30 * 24 * 60 * 60;
const hash = value => createHash('sha256').update(value).digest('hex');
const profile = ({ name, crew, monster }) => ({ name, crew, monster });

const schema = `
        CREATE TABLE IF NOT EXISTS players (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, salt TEXT NOT NULL, secret TEXT NOT NULL,
            crew TEXT NOT NULL DEFAULT 'aurora', monster TEXT NOT NULL DEFAULT 'obsidiana'
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY, player TEXT NOT NULL REFERENCES players(id), expires BIGINT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS sessions_expiration ON sessions(expires);
`;

function openStorage(path, connectionString) {
    if (connectionString) {
        const ready = import('pg').then(async ({ default: { Pool } }) => {
            const pool = new Pool({ connectionString, max: 4, connectionTimeoutMillis: 3500 });
            pool.on('error', error => console.error('Conexão com o banco de contas:', error.code ?? error.name));
            try { await pool.query(schema); return pool; }
            catch (error) { await pool.end(); throw error; }
        });
        ready.catch(error => console.error('Não foi possível abrir o banco de contas:', error.code ?? error.name));
        async function query(sql, ...params) {
            let index = 0;
            return (await ready).query(sql.replaceAll('?', () => '$' + ++index), params);
        }
        return {
            ready, get: async (sql, ...params) => (await query(sql, ...params)).rows[0],
            run: async (sql, ...params) => (await query(sql, ...params)).rowCount,
            check: () => query('SELECT 1'), close: () => ready.then(pool => pool.end()).catch(() => {})
        };
    }
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    const db = new DatabaseSync(path);
    db.exec('PRAGMA busy_timeout = 3000; PRAGMA foreign_keys = ON;');
    db.exec(schema);
    return {
        ready: Promise.resolve(), get: (sql, ...params) => db.prepare(sql).get(...params),
        run: (sql, ...params) => db.prepare(sql).run(...params).changes,
        check: () => db.prepare('SELECT 1').get(), close: () => db.close()
    };
}

export function openAccounts(path, connectionString) {
    const db = openStorage(path, connectionString);
    const error = (message, status) => Object.assign(new Error(message), { status });
    function session(req) {
        const token = /(?:^|;\s*)iris_account=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
        return token ? hash(token) : null;
    }
    function setCookie(req, res, token, age) {
        const local = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(req.headers.host ?? '');
        res.setHeader('Set-Cookie', `iris_account=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${local ? '' : '; Secure'}`);
    }
    function current(req) {
        const token = session(req);
        if (!token) return undefined;
        return db.get('SELECT p.* FROM sessions s JOIN players p ON p.id = s.player WHERE s.token = ? AND s.expires > ?',
            token, Date.now());
    }
    async function signIn(req, res, data, register) {
        const name = typeof data.name === 'string' ? data.name.trim().normalize('NFC') : '';
        const id = name.toLocaleLowerCase('pt-BR');
        const password = typeof data.password === 'string' ? data.password : '';
        if (!/^[\p{L}\p{N} _-]{2,18}$/u.test(name) || password.length < 8 || password.length > 128) {
            throw error('Use um apelido de 2 a 18 caracteres e uma senha de 8 a 128 caracteres.', 400);
        }
        let row = !register && await db.get('SELECT * FROM players WHERE id = ?', id);
        const salt = !register && row ? row.salt : randomBytes(16).toString('hex');
        const secret = await derive(password, salt, 64);
        if (register) {
            const changes = await db.run('INSERT INTO players (id, name, salt, secret) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING',
                id, name, salt, secret.toString('hex'));
            if (!changes) throw error('Este apelido já está em uso.', 409);
            row = await db.get('SELECT * FROM players WHERE id = ?', id);
        } else if (!row || !timingSafeEqual(secret, Buffer.from(row.secret, 'hex'))) {
            throw error('Apelido ou senha incorretos.', 401);
        }
        const token = randomBytes(32).toString('base64url');
        await db.run('INSERT INTO sessions VALUES (?, ?, ?)', hash(token), id, Date.now() + ttl * 1000);
        await db.run('DELETE FROM sessions WHERE expires <= ? OR token = ?', Date.now(), session(req));
        setCookie(req, res, token, ttl);
        return profile(row);
    }
    async function logout(req, res) {
        await db.run('DELETE FROM sessions WHERE token = ?', session(req));
        setCookie(req, res, '', 0);
    }
    async function wardrobe(req, data) {
        const row = await current(req);
        if (!row) throw error('Entre na conta para selecionar suas skins.', 401);
        if (typeof data.crew !== 'string' || !Object.hasOwn(crewSkins, data.crew) ||
            typeof data.monster !== 'string' || !Object.hasOwn(monsterSkins, data.monster)) {
            throw error('Escolha skins disponíveis no seu armário.', 400);
        }
        await db.run('UPDATE players SET crew = ?, monster = ? WHERE id = ?', data.crew, data.monster, row.id);
        return { name: row.name, crew: data.crew, monster: data.monster };
    }
    return { current, signIn, logout, wardrobe, ready: db.ready, check: db.check, close: db.close,
        publicProfile: row => row ? profile(row) : null };
}
