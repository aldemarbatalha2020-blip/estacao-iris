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
    'Fiquem no Controle.', 'Vou para o Reator.', 'Vou para a Oficina.', 'Vou pular o voto.'
];
export const colors = ['#ecb960', '#75c9bd', '#db8d75', '#9aa4e6', '#cb88b0', '#a1c775', '#d7c3a1', '#6aaacb', '#bd9958', '#e4e4d0'];
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const cellAt = p => ({ x: Math.floor(p.x / CELL), z: Math.floor(p.z / CELL) });
export const walkable = p => grid[Math.floor(p.z / CELL)]?.[Math.floor(p.x / CELL)] === 1;

export function move(point, dx, dz, radius = 0.33) {
    const valid = (x, z) => [-radius, radius].every(i => [-radius, radius].every(j => walkable({ x: x + i, z: z + j })));
    if (valid(point.x + dx, point.z)) point.x += dx;
    if (valid(point.x, point.z + dz)) point.z += dz;
}

export function visible(a, b) {
    const steps = Math.max(1, Math.ceil(distance(a, b) / 0.38));
    for (let i = 1; i < steps; i++) {
        const t = i / steps;
        if (!walkable({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })) return false;
    }
    return true;
}

export function area(p) {
    const c = cellAt(p);
    return rooms.find(r => c.x >= r.x && c.x < r.x + r.w && c.z >= r.z && c.z < r.z + r.h)?.name ?? 'Corredor';
}
