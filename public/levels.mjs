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
    { id: 'arquivo-submerso', name: 'Arquivo Submerso', hint: 'Passarelas baixas e luz verde entre estantes inundadas.',
        palette: ['#638884','#405c61','#93a7a3','#cdf6db','#3e685b'], motif: 'shelves',
        rooms: [['Eclusa',2,8,5,4],['Registros',2,2,5,3,'Restaurar arquivos'],['Filtro',10,2,4,4,'Trocar membrana'],['Bomba',11,9,5,4,'Ligar bombas'],['Reserva',19,4,4,5,'Verificar pressão'],['Sumidouro',19,13,4,4]],
        routes: [[0,1,'z',1,'low'],[0,3,'x',2],[1,2,'x',1],[2,4,'x',1],[2,3,'z',1],[3,5,'x',1,'step'],[4,5,'z',1]] },
    { id: 'fundicao', name: 'Fundição Solar', hint: 'Cruze trilhos e atalhos ao redor das fornalhas.',
        palette: ['#b97145','#7c4936','#8b7156','#ffe4aa','#8a5233'], motif: 'pipes',
        rooms: [['Galpão',1,8,5,5],['Caldeira',8,2,5,3,'Fechar válvulas'],['Forja',8,8,6,5,'Resfriar a liga'],['Oficina',9,16,4,3,'Soldar contatos'],['Expedição',18,4,5,4,'Liberar esteira'],['Fornalha',19,13,5,5]],
        routes: [[0,2,'x',2,'step'],[1,2,'z',1],[2,3,'z',1,'step'],[1,4,'x',1],[4,5,'z',2],[2,5,'x',1],[3,5,'x',1]] },
    { id: 'condutos', name: 'Condutos de Selênio', hint: 'Dutos estreitos conectam salas pequenas; agache nos trechos marcados.',
        palette: ['#83955f','#525d40','#a1a273','#e4efae','#637345'], motif: 'ducts',
        rooms: [['Inspeção',11,9,4,4],['Compressor',2,2,4,3,'Equalizar compressão'],['Cabos',12,2,4,3,'Reencaixar fiação'],['Exaustão',23,3,4,4,'Trocar registro'],['Captação',4,15,4,3,'Ajustar captação'],['Drenagem',21,15,4,4]],
        routes: [[0,2,'z',1,'low'],[2,1,'x',1],[1,4,'z',1,'low'],[4,0,'x',1],[0,5,'x',1,'low'],[5,3,'z',1],[2,3,'x',1]] },
    { id: 'arquivo-espelhado', name: 'Arquivo Espelhado', hint: 'Alas parecidas confundem a orientação. Use o mapa antes de cruzar os corredores.',
        palette: ['#967e9a','#57475b','#b49ca9','#f6ddfb','#6f5475'], motif: 'frames',
        rooms: [['Pórtico',11,9,5,4],['Índice Oeste',3,2,5,4,'Reindexar volumes'],['Índice Leste',20,2,5,4,'Verificar volumes'],['Cofre Oeste',3,15,5,4,'Rearmar fechadura'],['Cofre Leste',20,15,5,4,'Sincronizar leitores'],['Espelho',12,2,3,3]],
        routes: [[0,1,'x',1],[0,2,'x',1],[0,3,'x',1],[0,4,'x',1],[1,5,'x',1,'step'],[2,5,'x',1],[1,3,'z',1],[2,4,'z',1,'low'],[3,4,'x',1]] },
    { id: 'camara-polar', name: 'Câmara Polar', hint: 'Salas frias e corredores largos favorecem fugas em grupo.',
        palette: ['#89aab8','#526a7d','#bacbd0','#e3f8ff','#648699'], motif: 'crates',
        rooms: [['Anteparo',4,4,5,5],['Geladeira',12,2,5,4,'Calibrar temperatura'],['Cristais',21,3,5,5,'Guardar as amostras'],['Núcleo',12,10,5,5,'Reparar refrigeração'],['Degelo',4,16,5,4,'Drenar condensação'],['Geada',21,15,5,4]],
        routes: [[0,1,'x',2],[1,2,'x',2],[1,3,'z',1],[0,4,'z',2,'step'],[4,3,'x',1],[3,5,'x',2],[2,5,'z',1,'low']] },
    { id: 'estufa-noturna', name: 'Estufa Noturna', hint: 'As divisórias da estufa abrem rotas laterais para fugir do Vulto.',
        palette: ['#72844c','#465638','#8b8157','#f0da96','#526b43'], motif: 'planters',
        rooms: [['Portaria',2,12,5,4],['Germinação',3,3,5,5,'Reativar irrigação'],['Herbário',12,4,4,4,'Organizar sementes'],['Mudas',11,13,4,4,'Medir umidade'],['Luz Artificial',21,4,4,5,'Religar lâmpadas'],['Raízes',21,13,5,5]],
        routes: [[0,1,'z',2],[0,3,'x',1],[1,2,'x',1,'step'],[2,3,'z',2],[2,4,'x',1],[3,5,'x',1,'low'],[4,5,'z',2],[1,3,'x',1]] },
    { id: 'hangar-desativado', name: 'Hangar Desativado', hint: 'Uma pista central aberta liga depósitos fechados e rotas técnicas.',
        palette: ['#956b56','#64534b','#9b8276','#ffe5c4','#79604c'], motif: 'crates',
        rooms: [['Torre',3,3,5,4],['Cabine',13,2,4,4,'Testar cabine'],['Pista',9,9,10,4,'Liberar a pista'],['Cargas',3,15,5,4,'Registrar carga'],['Ferramentas',21,5,5,5,'Trocar ferramentas'],['Docas',21,15,5,4]],
        routes: [[0,1,'x',1],[0,2,'z',1],[1,2,'z',1,'step'],[2,3,'x',2],[2,4,'x',2],[2,5,'x',2,'step'],[4,5,'z',1,'low'],[3,5,'x',1]] },
    { id: 'frequencia-zero', name: 'Frequência Zero', hint: 'Trechos longos levam aos emissores. Corridas chamam a atenção do Eco.',
        palette: ['#948454','#5e553c','#aa9f80','#f2e2a5','#6c6148'], motif: 'antenna',
        rooms: [['Sinal',12,16,5,4],['Rádio',2,15,4,4,'Restaurar rádio'],['Relay Norte',3,2,4,4,'Parear retransmissor'],['Gravação',12,3,5,4,'Sincronizar gravação'],['Antena Leste',21,3,4,4,'Mirar antena'],['Silêncio',21,15,4,4]],
        routes: [[0,1,'x',1],[1,2,'z',1,'step'],[2,3,'x',1],[3,4,'x',1,'low'],[4,5,'z',1],[0,5,'x',1],[0,3,'z',2,'step']] },
    { id: 'galerias-de-basalt', name: 'Galerias de Basalto', hint: 'Bifurcações e passagens baixas cortam o trajeto entre galerias.',
        palette: ['#817986','#4b4553','#a195a5','#eee0f5','#605369'], motif: 'columns',
        rooms: [['Marco',11,8,5,4],['Galeria Alta',2,2,6,3,'Medir vibração'],['Extração',19,2,5,4,'Religar broca'],['Minerais',2,12,4,5,'Catalogar minerais'],['Perfuração',12,15,5,4,'Travar a perfuratriz'],['Fenda',21,13,4,5]],
        routes: [[0,1,'x',1,'low'],[0,2,'x',1],[0,3,'x',1],[0,4,'z',1,'step'],[0,5,'x',1],[1,3,'z',1],[2,5,'z',1,'low'],[3,4,'x',1],[4,5,'x',1]] },
    { id: 'torre-do-vigia', name: 'Torre do Vigia', hint: 'O último setor reúne barreiras, dutos e atalhos entre os painéis de defesa.',
        palette: ['#8e9a65','#4e5943','#bdba8f','#f2ffc4','#65714a'], motif: 'antenna',
        rooms: [['Bastião',11,10,5,5],['Anel Oeste',2,3,5,4,'Destravar o anel oeste'],['Observatório',12,2,4,4,'Ajustar a lente'],['Anel Leste',22,3,5,4,'Destravar o anel leste'],['Células',3,15,5,4,'Carregar baterias'],['Vigília',21,15,5,5]],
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
    return Object.freeze({ id: plan.id, name: plan.name, hint: plan.hint, motif: plan.motif,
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
    Object.freeze({ id: 'estacao-iris', name: 'Sepulcro Zero', hint: 'A estação de pesquisa foi erguida sobre a primeira prisão de Vharûn.',
        grid, rooms, control, core, panels, features: new Map(), spawnRadius: 4.5, motif: 'station', monster: originalCreature,
        palette: Object.freeze({ wall: '#c0a371', floor: '#897151', ceiling: '#766451', light: '#fff1bb', trim: '#8d7449' }) }),
    ...plans.map((plan, i) => build(plan, silhouettes[i]))
].map(addTasks));

const byId = new Map(levels.map(level => [level.id, level]));
export const findLevel = id => byId.get(id);
export function nextLevel(id) {
    const index = levels.findIndex(level => level.id === id);
    return index < 0 ? undefined : levels[index + 1];
}
