export const CELL = 3;
const width = 25;
const height = 21;
const tiles = Array.from({ length: height }, () => Array(width).fill(0));
function open(x, z, w, h) {
    for (let j = z; j < z + h; j++) for (let i = x; i < x + w; i++) tiles[j][i] = 1;
}

export const rooms = [
    { name: 'Controle', x: 9, z: 8, w: 7, h: 5, tone: '#d3aa64' },
    { name: 'Arquivo', x: 2, z: 2, w: 5, h: 5, tone: '#67938c' },
    { name: 'Enfermaria', x: 10, z: 2, w: 5, h: 3, tone: '#98a5a0' },
    { name: 'Oficina', x: 18, z: 2, w: 5, h: 5, tone: '#bc7959' },
    { name: 'Depósito', x: 2, z: 10, w: 4, h: 5, tone: '#b98c5e' },
    { name: 'Ventilação', x: 19, z: 9, w: 4, h: 5, tone: '#668885' },
    { name: 'Reator', x: 3, z: 17, w: 6, h: 3, tone: '#c79a50' },
    { name: 'Antenas', x: 12, z: 17, w: 5, h: 3, tone: '#7c91a6' },
    { name: 'Câmara fria', x: 20, z: 16, w: 3, h: 4, tone: '#7f9fa8' }
];
for (const r of rooms) open(r.x, r.z, r.w, r.h);
for (const run of [[4, 5, 1, 7], [4, 9, 7, 1], [6, 3, 13, 1], [12, 4, 1, 5],
    [15, 10, 5, 1], [21, 6, 1, 4], [4, 14, 1, 4], [7, 11, 1, 7], [4, 12, 6, 1],
    [12, 12, 1, 6], [8, 18, 5, 1], [16, 18, 5, 1], [21, 13, 1, 4], [16, 14, 6, 1], [15, 12, 2, 3],
    [5, 6, 1, 2], [5, 7, 4, 1], [8, 7, 1, 3], [17, 3, 1, 5], [17, 7, 5, 1]]) open(...run);

export const grid = tiles.map(row => Object.freeze(row));
export const center = (x, z) => ({ x: (x + 0.5) * CELL, z: (z + 0.5) * CELL });
export const control = center(12, 10);
export const core = center(21, 18);
export const panels = [
    { id: 'arquivo', name: 'Restaurar registros', room: 'Arquivo', ...center(3, 3) },
    { id: 'enfermaria', name: 'Recalibrar sensores', room: 'Enfermaria', ...center(13, 2) },
    { id: 'oficina', name: 'Conectar relé', room: 'Oficina', ...center(21, 3) },
    { id: 'deposito', name: 'Inventariar suprimentos', room: 'Depósito', ...center(2, 13) },
    { id: 'ventilacao', name: 'Regular circulação', room: 'Ventilação', ...center(22, 11) },
    { id: 'reator', name: 'Estabilizar núcleo', room: 'Reator', ...center(5, 19) },
    { id: 'antenas', name: 'Alinhar antenas', room: 'Antenas', ...center(15, 19) }
];

export const phrases = [
    'Encontraram algum rastro?', 'Vi a criatura!', 'Vi uma invocação.', 'Onde foi?',
    'Estava fazendo uma tarefa.', 'Vamos juntos.', 'Suspeito de alguém.', 'Entendi.',
    'Fiquem no ponto de partida.', 'Vou para a próxima tarefa.', 'Vamos pelo caminho alternativo.', 'Vou pular o voto.'
];
export const colors = ['#ecb960', '#75c9bd', '#db8d75', '#9aa4e6', '#cb88b0', '#a1c775', '#d7c3a1', '#6aaacb', '#bd9958', '#e4e4d0'];
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const cellAt = p => ({ x: Math.floor(p.x / CELL), z: Math.floor(p.z / CELL) });
export const walkable = (p, level) => (level?.grid ?? grid)[Math.floor(p.z / CELL)]?.[Math.floor(p.x / CELL)] === 1;

export const LOW_CLEARANCE = 1.27;
export const STEP_HEIGHT = 0.46;
export const STEP_HALF_DEPTH = 0.36;
const STANDING_HEIGHT = 1.78;
const CROUCH_HEIGHT = 1.05;

export function featureAt(p, level) {
    const cell = cellAt(p);
    return level?.features.get(`${cell.x},${cell.z}`);
}

function footprint(x, z, radius) {
    return [{ x: x - radius, z: z - radius }, { x: x + radius, z: z - radius },
        { x: x - radius, z: z + radius }, { x: x + radius, z: z + radius }];
}

function ceiling(p, level) {
    return featureAt(p, level)?.kind === 'low' ? LOW_CLEARANCE : 3.24;
}

function floor(p, level) {
    const feature = featureAt(p, level);
    if (feature?.kind !== 'step') return 0;
    const axis = feature.axis;
    return Math.abs(p[axis] - (feature[axis] + 0.5) * CELL) <= STEP_HALF_DEPTH ? STEP_HEIGHT : 0;
}

export function move(point, dx, dz, radius = 0.33, level, terrain = false) {
    const height = point.crouch ? CROUCH_HEIGHT : STANDING_HEIGHT;
    const foot = point.y ?? 0;
    const valid = (x, z) => footprint(x, z, radius).every(p => walkable(p, level) &&
        (!terrain || (floor(p, level) <= foot + 0.025 && foot + height <= ceiling(p, level) + 0.015)));
    if (valid(point.x + dx, point.z)) point.x += dx;
    if (valid(point.x, point.z + dz)) point.z += dz;
}

export function stepMotion(player, input, dt, level) {
    const corners = footprint(player.x, player.z, 0.33);
    const headroom = Math.min(...corners.map(p => ceiling(p, level)));
    const grounded = player.grounded !== false;
    player.crouch = input.crouch || player.y + STANDING_HEIGHT > headroom + 0.015;
    const ground = Math.max(...corners.map(p => floor(p, level)));
    if (input.jump && grounded && !player.crouch) player.vy = 5.9;
    if (!grounded || player.vy > 0 || player.y > ground + 0.02) player.vy -= 17.5 * dt;
    player.y = Math.max(ground, Math.min(headroom - (player.crouch ? CROUCH_HEIGHT : STANDING_HEIGHT), player.y + player.vy * dt));
    if (player.y <= ground || player.y >= headroom - (player.crouch ? CROUCH_HEIGHT : STANDING_HEIGHT)) player.vy = 0;
    player.grounded = player.y <= ground + 0.02 && player.vy <= 0;

    const running = input.run && !player.crouch && player.grounded && player.energy > 1 && Math.hypot(input.x, input.z) > 0.13;
    const pace = player.crouch ? 2.65 : running ? 7.2 : 4.65;
    const x = player.x, z = player.z;
    move(player, input.x * pace * dt, input.z * pace * dt, 0.33, level, true);
    player.speed = Math.hypot(player.x - x, player.z - z) / dt;
    player.running = running && player.speed > 4.75;
    player.energy = Math.max(0, Math.min(100, player.energy + (running ? -22 : 14) * dt));
}

export function visible(a, b, level) {
    const steps = Math.max(1, Math.ceil(distance(a, b) / 0.38));
    for (let i = 1; i < steps; i++) {
        const t = i / steps;
        if (!walkable({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, level)) return false;
    }
    return true;
}

export function area(p, level) {
    const c = cellAt(p);
    const feature = featureAt(p, level);
    if (feature?.kind === 'low') return 'Passagem baixa';
    return (level?.rooms ?? rooms).find(r => c.x >= r.x && c.x < r.x + r.w && c.z >= r.z && c.z < r.z + r.h)?.name ?? 'Corredor';
}
