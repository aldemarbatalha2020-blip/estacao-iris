import { center, grid, rooms, control, core, panels } from './station.mjs';

// Eyes, body color, gait and hunting strategy are shared by the client and server.
const creature = (id, name, gait, sense, speed, burst, reach, tone, eyes, detail) =>
    Object.freeze({ id, name, gait, sense, speed, burst, reach, tone, eyes, detail });

export const originalCreature = creature('original', 'Vharûn', 'stride', 'lure', 6.8, 0, 0.96,
    '#292329', '#f06949', 'Segue primeiro o sinal da invocação. Use esse tempo para sair do corredor.');

const silhouettes = [
    creature('sussurro', 'Sussurro', 'stalker', 'standing', 5.9, 1.2, 0.93, '#315557', '#8dffdc', 'Prefere alvos em pé. Agachar ajuda a passar despercebido.'),
    creature('fagulha', 'Fagulha', 'stride', 'running', 5.6, 2.25, 0.94, '#745027', '#ffd071', 'Corre em arrancadas e segue quem está correndo.'),
    creature('rastejante', 'Rastejante', 'crawl', 'nearest', 7.16, 0.31, 0.78, '#425944', '#c2f48a', 'Leva vantagem em dutos. Um salto bem calculado pode evitar o contato.'),
    creature('sentinela', 'Sentinela', 'stride', 'visible', 6.05, 0.92, 1.11, '#66596c', '#ee9cff', 'Prioriza quem está na linha de visão.'),
    creature('nevoa', 'Névoa', 'float', 'isolated', 6.25, 0.61, 1.02, '#274960', '#b4defe', 'Procura tripulantes separados do grupo.'),
    creature('vulto', 'Vulto', 'stalker', 'visible', 6.5, 1.55, 0.94, '#492b46', '#fca9d9', 'Acelera depois de avistar um tripulante.'),
    creature('ferrugem', 'Ferrugem', 'stride', 'lure', 5.7, 1.05, 1.24, '#753f2d', '#ff9f69', 'É mais lento, mas alcança alvos de mais longe.'),
    creature('eco', 'Eco', 'float', 'running', 6.45, 0.67, 0.98, '#4f4b31', '#fae17f', 'Desvia a rota para seguir as passadas de quem corre.'),
    creature('rachadura', 'Rachadura', 'crawl', 'isolated', 6.72, 1.15, 0.8, '#534a60', '#e8c4ff', 'Atravessa passagens baixas para perseguir jogadores isolados.'),
    creature('vigia', 'Vigia', 'stalker', 'standing', 6.37, 1.9, 1.04, '#4e592c', '#efff94', 'Alterna caça silenciosa e arrancadas. Prefere alvos em pé.')
];

// Cada planta tem salas e ligações próprias. Nos corredores marcados, é preciso pular ou abaixar.
// Ligação: índices das salas, direção da primeira curva, largura e obstáculo opcional.
const plans = [
    { id: 'arquivo-submerso', name: 'Hospital Santa Bruma', hint: 'Macas e divisórias entre alas. Agache na passagem de manutenção para despistar o Sussurro.',
        palette: ['#94aaa3','#52656a','#899a96','#d7f5ee','#547c7f'], biome: 'hospital',
        rooms: [['Recepção',2,8,5,4],['Enfermaria',2,2,5,3,'Restaurar monitores'],['Centro cirúrgico',10,2,4,4,'Religar luz cirúrgica'],['Lavanderia',11,9,5,4,'Isolar tubulação'],['Farmácia',19,4,4,5,'Abrir dispensário'],['Necrotério',19,13,4,4]],
        routes: [[0,1,'z',1,'low'],[0,3,'x',2],[1,2,'x',1],[2,4,'x',1],[2,3,'z',1],[3,5,'x',1,'step'],[4,5,'z',1]] },
    { id: 'fundicao', name: 'Fundição das Brasas', hint: 'O galpão abre acima das fornalhas. Salte os trilhos e evite correr quando a Fagulha estiver à solta.',
        palette: ['#75504c','#594344','#55404a','#ffc480','#ab593e'], biome: 'foundry',
        rooms: [['Galpão',1,8,5,5],['Caldeira',8,2,5,3,'Fechar válvulas'],['Forja',8,8,6,5,'Resfriar a liga'],['Oficina',9,16,4,3,'Soldar contatos'],['Expedição',18,4,5,4,'Liberar esteira'],['Fornalha',19,13,5,5]],
        routes: [[0,2,'x',2,'step'],[1,2,'z',1],[2,3,'z',1,'step'],[1,4,'x',1],[4,5,'z',2],[2,5,'x',1],[3,5,'x',1]] },
    { id: 'condutos', name: 'Esgoto das Marés Mortas', hint: 'Tubos atravessam passagens apertadas. Pule as comportas baixas e agache sob os coletores.',
        palette: ['#69755b','#41594a','#59644e','#c8d597','#496f5a'], biome: 'sewer',
        rooms: [['Poço de acesso',11,9,4,4],['Grade Norte',2,2,4,3,'Erguer grades'],['Coletor',12,2,4,3,'Desviar vazão'],['Reservatório',23,3,4,4,'Abrir comporta'],['Estação de bombas',4,15,4,3,'Partir bombas'],['Deságue',21,15,4,4]],
        routes: [[0,2,'z',1,'low'],[2,1,'x',1],[1,4,'z',1,'low'],[4,0,'x',1],[0,5,'x',1,'step'],[5,3,'z',1],[2,3,'x',1]] },
    { id: 'arquivo-espelhado', name: 'Hotel do Último Hóspede', hint: 'Use o mapa para distinguir as alas do hotel, ligadas por salões e corredores espelhados.',
        palette: ['#744c59','#4f3142','#886d78','#ffd1ad','#a66459'], biome: 'hotel',
        rooms: [['Saguão',11,9,5,4],['Quartos Oeste',3,2,5,4,'Verificar chaves'],['Quartos Leste',20,2,5,4,'Religar interfone'],['Salão de baile',3,15,5,4,'Restaurar vitrola'],['Lavanderia',20,15,5,4,'Destravar serviço'],['Quarto 13',12,2,3,3]],
        routes: [[0,1,'x',1],[0,2,'x',1],[0,3,'x',1],[0,4,'x',1],[1,5,'x',1,'step'],[2,5,'x',1],[1,3,'z',1],[2,4,'z',1,'low'],[3,4,'x',1]] },
    { id: 'camara-polar', name: 'Mosteiro do Gelo Eterno', hint: 'Pátios abertos sob as estrelas separam os claustros. A Névoa procura quem se afasta do grupo.',
        palette: ['#829dac','#728fa6','#a0b5c2','#c4f3ff','#6387ab'], biome: 'frost',
        rooms: [['Portão nevado',4,4,5,5],['Claustro',12,2,5,4,'Destravar claustro'],['Jardim congelado',21,3,5,5,'Recolher cristais'],['Pátio do sino',12,10,5,5,'Soltar o sino'],['Refúgio',4,16,5,4,'Acender aquecedor'],['Gruta selada',21,15,5,4]],
        routes: [[0,1,'x',2],[1,2,'x',2],[1,3,'z',1],[0,4,'z',2,'step'],[4,3,'x',1],[3,5,'x',2],[2,5,'z',1,'low']] },
    { id: 'estufa-noturna', name: 'Floresta dos Sussurros', hint: 'Clareiras, troncos caídos e trilhas a céu aberto. Contorne os limites de mata fechada para quebrar a linha de visão.',
        palette: ['#394c3d','#414b36','#5c6552','#d2bb8f','#5f5240'], biome: 'forest',
        rooms: [['Acampamento',2,12,5,4],['Lago Negro',3,3,5,5,'Sondar margem'],['Trilha das fitas',12,4,4,4,'Recolher marcadores'],['Clareira',11,13,4,4,'Acender baliza'],['Cabana',21,4,4,5,'Ligar gerador'],['Raiz oca',21,13,5,5]],
        routes: [[0,1,'z',2,'step'],[0,3,'x',1],[1,2,'x',1],[2,3,'z',2],[2,4,'x',1],[3,5,'x',1,'low'],[4,5,'z',2],[1,3,'x',1]] },
    { id: 'hangar-desativado', name: 'Aeródromo do Voo Perdido', hint: 'O avião abandonado marca a pista larga. As rotas fechadas pelas docas oferecem cobertura.',
        palette: ['#726766','#544d52','#89827e','#ffc8a5','#8d7061'], biome: 'airfield',
        rooms: [['Torre',3,3,5,4],['Cabine',13,2,4,4,'Testar cabine'],['Pista',9,9,10,4,'Liberar a pista'],['Cargas',3,15,5,4,'Registrar carga'],['Oficina',21,5,5,5,'Trocar ferramentas'],['Docas',21,15,5,4]],
        routes: [[0,1,'x',1],[0,2,'z',1],[1,2,'z',1,'step'],[2,3,'x',2],[2,4,'x',2],[2,5,'x',2,'step'],[4,5,'z',1,'low'],[3,5,'x',1]] },
    { id: 'frequencia-zero', name: 'Vila do Farol Afogado', hint: 'Trapiches e casas iluminadas a querosene contornam o cais. Tábuas e redes cortam os atalhos.',
        palette: ['#665b54','#56514d','#7c6958','#ffe1a8','#6d5647'], biome: 'harbor',
        rooms: [['Estrada costeira',12,16,5,4],['Atracadouro',2,15,4,4,'Conferir amarras'],['Pescaria',3,2,4,4,'Recolher boias'],['Mercado',12,3,5,4,'Abrir armazém'],['Farol',21,3,4,4,'Acender farol'],['Casa das marés',21,15,4,4]],
        routes: [[0,1,'x',1],[1,2,'z',1,'step'],[2,3,'x',1],[3,4,'x',1,'low'],[4,5,'z',1],[0,5,'x',1],[0,3,'z',2,'step']] },
    { id: 'galerias-de-basalt', name: 'Caverna do Osso Negro', hint: 'Cristais marcam bifurcações de teto irregular. Agache nas fendas e use as marcas para se orientar.',
        palette: ['#5e536b','#514754','#65556a','#ccaff8','#74578c'], biome: 'cave',
        rooms: [['Boca da caverna',11,8,5,4],['Galeria alta',2,2,6,3,'Medir vibração'],['Carvão',19,2,5,4,'Religar broca'],['Leito de cristais',2,12,4,5,'Marcar cristais'],['Poço de ossos',12,15,5,4,'Travar guincho'],['Fenda profunda',21,13,4,5]],
        routes: [[0,1,'x',1,'low'],[0,2,'x',1],[0,3,'x',1],[0,4,'z',1,'step'],[0,5,'x',1],[1,3,'z',1],[2,5,'z',1,'low'],[3,4,'x',1],[4,5,'x',1]] },
    { id: 'torre-do-vigia', name: 'Catedral das Cinzas', hint: 'Naves altas e vitrais rachados cercam a cripta. Há passagens secretas e barreiras no trajeto até o altar.',
        palette: ['#827087','#53394d','#6b526f','#ffd3ae','#985d81'], biome: 'cathedral',
        rooms: [['Nave',11,10,5,5],['Sacristia',2,3,5,4,'Abrir sacristia'],['Torre sineira',12,2,4,4,'Tocar o sino'],['Capela Leste',22,3,5,4,'Conferir lamparinas'],['Claustro de cinzas',3,15,5,4,'Destravar claustro'],['Altar de cinzas',21,15,5,5]],
        routes: [[0,2,'z',1,'step'],[2,1,'x',1,'low'],[2,3,'x',1],[0,4,'x',1,'low'],[0,5,'x',1,'step'],[1,4,'z',1],[3,5,'z',1,'low'],[4,5,'x',2],[0,1,'x',1],[0,3,'x',1]] }
];

function build(plan, monster) {
    const [wall, floor, ceiling, light, trim] = plan.palette;
    const rooms = plan.rooms.map(([name, x, z, w, h, task]) => ({ name, x, z, w, h, task, tone: trim }));
    const cells = Array.from({ length: Math.max(...rooms.map(r => r.z + r.h)) + 2 },
        () => Array(Math.max(...rooms.map(r => r.x + r.w)) + 2).fill(0));
    const roomAt = (x, z) => rooms.some(r => x >= r.x && x < r.x + r.w && z >= r.z && z < r.z + r.h);
    const midpoint = r => ({ x: r.x + Math.floor(r.w / 2), z: r.z + Math.floor(r.h / 2) });
    for (const r of rooms) for (let z = r.z; z < r.z + r.h; z++) for (let x = r.x; x < r.x + r.w; x++) cells[z][x] = 1;
    // Break the rectilinear rooms in outdoor and geological maps before carving the connecting trails.
    if (['forest', 'frost', 'harbor', 'cave'].includes(plan.biome)) {
        for (const [i, r] of rooms.entries()) {
            const farX = r.x + r.w - 1, farZ = r.z + r.h - 1;
            if (plan.biome !== 'harbor' || i % 2 === 0) cells[r.z][r.x] = 0;
            if (plan.biome !== 'frost' || i % 2 === 1) cells[farZ][farX] = 0;
            if (plan.biome === 'forest' && i !== 4) cells[r.z][farX] = 0;
            if (plan.biome === 'cave' && i % 2 === 0) cells[farZ][r.x] = 0;
        }
    }
    const features = new Map();
    for (const [from, to, first, width, feature] of plan.routes) {
        const a = midpoint(rooms[from]), b = midpoint(rooms[to]);
        const path = [];
        let x = a.x, z = a.z;
        for (const axis of first === 'x' ? ['x', 'z'] : ['z', 'x']) {
            while (x !== b.x && axis === 'x' || z !== b.z && axis === 'z') {
                x += axis === 'x' ? Math.sign(b.x - x) : 0;
                z += axis === 'z' ? Math.sign(b.z - z) : 0;
                cells[z][x] = 1;
                if (width === 2) cells[z + (axis === 'x' ? 1 : 0)][x + (axis === 'z' ? 1 : 0)] = 1;
                if (!roomAt(x, z)) path.push({ x, z, axis });
            }
        }
        if (feature && path.length) {
            const p = path[Math.floor(path.length / 2)];
            features.set(`${p.x},${p.z}`, Object.freeze({ ...p, kind: feature }));
            if (width === 2) {
                const xx = p.x + (p.axis === 'z' ? 1 : 0), zz = p.z + (p.axis === 'x' ? 1 : 0);
                if (!roomAt(xx, zz)) features.set(`${xx},${zz}`, Object.freeze({ x: xx, z: zz, axis: p.axis, kind: feature }));
            }
        }
    }
    const entry = midpoint(rooms[0]), nest = midpoint(rooms.at(-1));
    const panels = rooms.flatMap((r, i) => r.task ? [{ id: `${plan.id}-${i}`, name: r.task, room: r.name, ...center(r.x + 1, r.z + 1) }] : []);
    return Object.freeze({ id: plan.id, name: plan.name, hint: plan.hint, biome: plan.biome,
        palette: Object.freeze({ wall, floor, ceiling, light, trim }), monster,
        grid: Object.freeze(cells.map(row => Object.freeze(row))), rooms: Object.freeze(rooms), panels: Object.freeze(panels),
        control: center(entry.x, entry.z), core: center(nest.x, nest.z), spawnRadius: 3.4, features });
}

const systems = [
    'Verificar tensão', 'Reiniciar alimentação', 'Calibrar telemetria', 'Sincronizar relógio',
    'Validar diagnóstico', 'Testar redundância', 'Limpar contatos', 'Ajustar frequência',
    'Conferir fusíveis', 'Restabelecer comunicação', 'Estabilizar corrente', 'Rearmar proteção',
    'Atualizar controle', 'Redirecionar energia', 'Inspecionar conexões', 'Testar alarme',
    'Restaurar configuração', 'Verificar aterramento', 'Ajustar regulador', 'Confirmar leitura'
];

function addTasks(level) {
    const tasks = Array.from({ length: 20 }, (_, i) => {
        const panel = level.panels[i % level.panels.length];
        return Object.freeze({ ...panel, id: `${panel.id}:${i}`, panel: panel.id,
            name: i < level.panels.length ? panel.name : systems[i - level.panels.length] });
    });
    return Object.freeze({ ...level, tasks: Object.freeze(tasks) });
}

export const levels = Object.freeze([
    Object.freeze({ id: 'estacao-iris', name: 'Sepulcro Zero', hint: 'O laboratório foi erguido sobre uma cripta. Use o mapa para ligar os setores e chegar ao primeiro túmulo de Vharûn.',
        grid, rooms, control, core, panels, features: new Map(), spawnRadius: 4.5, biome: 'tomb', monster: originalCreature,
        palette: Object.freeze({ wall: '#c0a371', floor: '#897151', ceiling: '#766451', light: '#fff1bb', trim: '#8d7449' }) }),
    ...plans.map((plan, i) => build(plan, silhouettes[i]))
].map(addTasks));

const byId = new Map(levels.map(level => [level.id, level]));
export const findLevel = id => byId.get(id);
export function nextLevel(id) {
    const index = levels.findIndex(level => level.id === id);
    return index < 0 ? undefined : levels[index + 1];
}
