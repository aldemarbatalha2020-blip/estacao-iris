import { biomes, openToSky } from './biomes.mjs';
import { CELL, LOW_CLEARANCE, STEP_HEIGHT, STEP_HALF_DEPTH, featureAt } from './station.mjs';
import { levels } from './levels.mjs';
import { crewSkins, monsterSkins } from './wardrobe.mjs';

const vertex = `
attribute vec3 aPoint;
attribute vec3 aColor;
uniform vec3 uEye;
uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uAspect;
varying vec3 vPoint;
varying vec3 vColor;
varying float vDistance;
void main() {
  vec3 local = aPoint - uEye;
  float depth = dot(local,uForward);
  gl_Position = vec4(dot(local,uRight)/(0.64*uAspect),dot(local,uUp)/0.64,depth*1.0016-0.1401,depth);
  vPoint = aPoint;
  vColor = aColor;
  vDistance = length(local);
}`;
const fragment = `
precision mediump float;
varying vec3 vPoint;
varying vec3 vColor;
varying float vDistance;
uniform float uTime;
uniform float uHunt;
uniform float uReduceMotion;
uniform vec3 uFogColor;
uniform float uFogRange;
void main() {
  vec2 lamp = mod(vPoint.xz, 3.0)-vec2(1.5);
  float bloom = 1.0-clamp(length(lamp)*0.18,0.0,0.48);
  vec2 grain = floor((vPoint.xz+vPoint.yy*0.77)*23.0);
  float grit = fract(sin(dot(grain,vec2(47.43, 29.17)))*173.7);
  float flicker = 1.0 - (1.0-uReduceMotion)*step(0.96,sin(uTime*1.63 + floor(vPoint.x/6.0)))*0.20;
  float intensity = (bloom*0.74+0.26)*flicker;
  float fog = clamp((vDistance-8.0)/mix(uFogRange,uFogRange*0.78,uHunt),0.0,0.91);
  vec3 color = vColor*intensity*(0.93+grit*0.13);
  color = mix(color,vec3(color.r*1.17,color.g*0.61,color.b*0.53),uHunt*0.41);
  gl_FragColor = vec4(mix(color,mix(uFogColor,vec3(0.125,0.046,0.059),uHunt*0.68),fog),1.0);
}`;

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const color = hex => rgb(hex);
const multiply = (c, s) => c.map(v => v * s);
const dark = color('#293435');

function face(out, a, b, c, d, tone) {
    for (const p of [a, b, c, a, c, d]) out.push(...p, ...tone);
}

function box(out, x, y, z, width, height, depth, tone, angle = 0, pitch = 0) {
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const hang = Math.sin(pitch), flat = Math.cos(pitch);
    const v = (a, b, c) => {
        const vert = b - height / 2;
        const depth = c * flat + vert * hang;
        return [x + a * cos + depth * sin, y + height / 2 + vert * flat - c * hang, z - a * sin + depth * cos];
    };
    const w = width / 2, d = depth / 2;
    const vertices = [v(-w, 0, -d), v(w, 0, -d), v(w, 0, d), v(-w, 0, d),
        v(-w, height, -d), v(w, height, -d), v(w, height, d), v(-w, height, d)];
    for (const [indices, shade] of [[[0, 1, 5, 4], 0.83], [[1, 2, 6, 5], 0.92], [[2, 3, 7, 6], 0.89],
        [[3, 0, 4, 7], 0.77], [[4, 5, 6, 7], 1.12], [[0, 1, 2, 3], 0.63]]) {
        face(out, ...indices.map(i => vertices[i]), multiply(tone, shade));
    }
}

// A pyramid with a narrow summit makes foliage, crystal and carved ornaments visibly distinct.
function spire(scene, x, y, z, width, height, tone, drift = 0) {
    const w = width * .5, a = [x-w,y,z-w], b = [x+w,y,z-w], c = [x+w,y,z+w], d = [x-w,y,z+w];
    const tip = [x+drift,y+height,z];
    for (const [i,j,k] of [[a,b,.79],[b,c,.94],[c,d,1.09],[d,a,.88]]) {
        for (const v of [i,j,tip]) scene.push(...v,...multiply(tone,k));
    }
}

function tree(scene,x,z,seed,snow=false) {
    const h = 3.5 + (seed % 5) * .51;
    box(scene,x,0,z,.36,h,.43,color('#4c392f'),(seed%7)*.2);
    for (let i=0;i<3;i++) spire(scene,x,h*.32+i*h*.21,z,h*.78-i*.45,h*.62,
        color(snow ? (i%2 ? '#9eb2ba' : '#677d88') : (i%2 ? '#314638' : '#44604a')), ((seed%3)-1)*.23);
}

function landmark(scene, x, z, type, accent, i) {
    const b=(dx,y,dz,w,h,d,t=accent,a=0,p=0)=>box(scene,x+dx,y,z+dz,w,h,d,typeof t==='string'?color(t):t,a,p);
    const s=(dx,y,dz,w,h,t,drift=0)=>spire(scene,x+dx,y,z+dz,w,h,color(t),drift);
    switch (type) {
        case 'tomb': // stone sarcophagi and a cracked capstone
            b(0,0,0,1.17,.16,2.18,'#4d4145'); b(0,.16,0,.92,.63,1.81,'#777075');
            b(0,.79,0,1.08,.12,1.94,'#9a8883'); b(0,.91,0,.13,.025,1.29,'#62515a',.17);
            if (i===0) { b(-.7,0,0,.14,1,.14,'#795d45'); b(-.7,1,0,.12,.17,.12,'#ffc084'); }
            break;
        case 'hospital': // metal stretcher, mattress, drip stand, cabinet in the pharmacy
            if (i===4) for(let k=0;k<4;k++) b(0,k*.42,0,1.64,.36,.45,k===2?'#627c7c':'#a0b4ae');
            else {
                for(const dx of [-.46,.46]) for(const dz of [-.75,.75]) b(dx,0,dz,.08,.63,.08,'#7f9497');
                b(0,.55,0,1.06,.13,1.95,'#a6b5ad'); b(0,.68,0,.88,.09,1.71,'#c8c8ad');
                b(0,.75,-.63,.67,.11,.36,'#d7dddd'); b(.7,0,-.59,.058,1.97,.06,'#abb9bf');
                b(.7,1.74,-.57,.19,.32,.09,'#a7d5bf');
            }
            break;
        case 'foundry': // raised furnace with an ember bed
            b(0,0,0,1.9,1.52,1.68,'#65403a'); b(0,.34,.85,1.35,.62,.056,'#291b20');
            b(0,.38,.891,1.08,.29,.044,'#ef7954'); b(0,.28,.91,1.13,.08,.054,'#ffbd76');
            b(0,1.48,-.28,.59,2.5,.58,'#513d42');
            break;
        case 'sewer': // iron grates, pipes and wheel
            for (const off of [-.68,-.34,0,.34,.68]) b(off,.1,0,.09,1.65,.13,'#4e584f');
            for (const y of [.28,1.48]) b(0,y,.02,1.51,.12,.14,'#859264');
            for(const dx of [-.82,.82]) { b(dx,0,-.34,.3,2.2,.33,'#6e7e57'); b(dx,1.4,-.32,.39,.18,.39,'#9b8f63'); }
            break;
        case 'hotel': // armchair in the lobby, beds and side tables in the rooms
            b(0,0,.07,1.52,.41,1.08,'#754451'); b(0,.39,-.43,1.54,.72,.24,'#a36d6b');
            for(const dx of [-.65,.65]) b(dx,.35,.1,.21,.27,1.02,'#996571');
            b(-.99,0,-.06,.38,.54,.42,'#8f684d'); b(-.99,.54,-.06,.055,.46,.055,'#a27858');
            s(-.99,.85,-.06,.36,.27,'#ffd39c');
            break;
        case 'frost':
            for(const dx of [-.69,-.28,.28,.57]) s(dx,0,dx*.51,.68,1.8+dx*.55,dx>0?'#a2d0ed':'#719aba',-dx*.36);
            if(i===3) { b(-.82,0,-.75,.22,2.8,.23,'#526173'); b(.82,0,-.75,.22,2.8,.23,'#526173'); b(0,2.65,-.75,1.75,.18,.25,'#708093'); s(0,1.55,-.75,.58,.8,'#9ea7ae'); }
            break;
        case 'forest':
            if(i===0||i===3) {
                b(0,0,.17,1.6,.19,.74,'#685744'); s(0,.18,.12,1.22,1.07,'#827563'); b(.75,.02,.5,.49,.28,.42,'#524738');
            } else if(i===4) {
                for(const y of [.15,.51,.87,1.23]) b(0,y,0,1.9,.31,.58,'#795f48');
                s(0,1.45,0,2.1,1.01,'#6c7864');
            } else if(i===1) b(0,.003,0,2.15,.012,2.25,'#506c6a');
            else tree(scene,x,z,i);
            break;
        case 'airfield':
            if(i===2||i===1) { // fuselage, swept wings, tail plane, cockpit
                b(0,.64,0,.8,.57,4,'#a4998d'); b(0,.68,.1,4.8,.11,.86,'#8e8b87',.17);
                b(0,.76,-1.53,.13,1.2,.57,'#a46b59'); b(0,.93,-1.49,1.92,.075,.46,'#9e8174');
                b(0,1.19,1.01,.58,.22,.75,'#657f89'); b(0,.21,.7,.50,.45,.24,'#524845');
            } else {
                b(0,0,0,1.55,.83,1.16,'#8c634c'); b(-.27,.82,0,.64,.58,.71,'#a7815f');
            }
            break;
        case 'harbor':
            if(i===4) {
                for(let k=0;k<4;k++) b(0,k*.93,0,1.15-k*.105,.93,1.15-k*.105,k%2?'#a45f54':'#c4b49b');
                b(0,3.72,0,.88,.37,.88,'#ffe4a6'); s(0,4.09,0,1.1,.54,'#785851');
            } else {
                b(0,0,0,1.92,.96,1.21,'#7a5d4e'); s(0,.96,0,2.03,.76,'#694849'); b(0,.44,.62,.45,.37,.05,'#ecbb84');
                b(-.66,.04,.81,.21,.45,.22,'#9b8568');
            }
            break;
        case 'cave':
            for(const dx of [-.57,-.25,.13,.44,.66]) s(dx,0,dx*.6,.5,1.53+Math.abs(dx)*1.55,dx>0?'#b599d5':'#765d91',dx*.55);
            break;
        case 'cathedral':
            for(const row of [-.56,.53]) { b(0,.34,row,1.72,.14,.38,'#916654'); b(0,.46,row-.17,1.72,.45,.12,'#6e4c54'); b(-.63,0,row,.13,.44,.13); b(.63,0,row,.13,.44,.13); }
            if(i===5) { b(0,.65,.2,1.27,.45,.69,'#8e7587'); b(0,1.13,.2,.11,1.23,.11,'#c5a3a9'); b(0,1.88,.2,.8,.105,.1,'#c5a3a9'); }
            break;
    }
}

function tileDetail(scene, x,z,mx,mz,biome) {
    const b=(ox,y,oz,w,h,d,t)=>box(scene,mx+ox,y,mz+oz,w,h,d,color(t));
    const key=(x*31+z*47)%19;
    switch(biome.floor) {
        case 'tiles': b(0,.004,0,2.98,.009,.018,'#a9b9b4'); b(0,.004,0,.018,.009,2.98,'#a9b9b4'); break;
        case 'rail': if(key%3===0) for(const a of [-.59,.59]) b(a,.014,0,.079,.021,2.94,'#b27e63'); break;
        case 'channel': if(key%4===0) b(0,.004,0,.91,.009,2.94,'#506f62'); break;
        case 'carpet': if(x%2===0) { b(0,.007,0,1.34,.009,2.99,'#784856'); b(.64,.012,0,.045,.006,2.99,'#b78b72'); } break;
        case 'snow': if(key%2===0) b(-.61,.004,.57,.84,.009,1.26,'#9bb5c5'); break;
        case 'earth': if(key%3===0) b(-.63,.006,.57,.56,.01,.29,'#6f6454'); break;
        case 'runway': if(z%2===0&&x%3===0) b(0,.012,0,.16,.015,2.09,'#cab795'); break;
        case 'planks': for(const off of [-.99,0,.99]) b(0,.004,off,2.95,.008,.029,'#947b67'); break;
        case 'mosaic': if(key%2===0) { b(0,.008,0,.62,.01,.62,'#9d768a'); b(0,.014,0,.26,.006,.22,'#c28a84'); } break;
        default: if(key%4===0) b(0,.01,0,1.19,.03,.07,'#927c75');
    }
}

function controlStation(scene, point, biome, trim) {
    const {x,z}=point;
    const b=(a,y,c,w,h,d,t,angle=0)=>box(scene,x+a,y,z+c,w,h,d,typeof t==='string'?color(t):t,angle);
    const glow='#ffab7f';
    const lamp=(a,y,c)=>b(a,y,c,.25,.10,.25,glow);
    switch(biome) {
        case 'hospital':
            for(const side of [-.77,.77]) for(const leg of [-.31,.31]) b(side,0,leg,.08,.79,.08,'#92a2a1');
            b(0,.77,0,1.8,.11,.86,'#b5bfad');
            b(.23,.88,-.18,.59,.41,.12,'#607c7d'); b(.23,.95,-.106,.45,.27,.02,'#a3cab6');
            lamp(-.51,.9,.16); break;
        case 'foundry':
            b(0,0,0,1.73,.39,1.2,'#593a36'); b(0,.39,.11,1.44,.49,.84,'#85533f');
            b(-.43,.75,.13,.10,.72,.10,'#c58565',.3); b(-.43,1.45,.13,.24,.11,.20,glow);
            for(const dx of [.1,.41]) b(dx,.87,.17,.18,.13,.16,'#d2a17c');
            break;
        case 'sewer':
            b(0,0,.28,.37,1.44,.31,'#687c63'); b(0,.64,0,.14,.69,.13,'#a4906c'); b(0,.9,0,.69,.12,.14,'#a4906c');
            b(-.34,.71,0,.11,.49,.13,'#a4906c'); b(.34,.71,0,.11,.49,.13,'#a4906c');
            b(0,1.20,0,.69,.12,.14,'#a4906c'); lamp(0,1.46,.28); break;
        case 'hotel':
            b(0,0,0,2.73,.91,.79,'#8b614e'); b(0,.92,0,2.91,.12,.99,'#b18b70');
            b(-1.04,1.04,.08,.07,.47,.07,'#bc9a71');
            spire(scene,x-1.04,1.40,z+.08,.42,.36,color('#e7b288'));
            lamp(.58,1.04,.16); break;
        case 'frost':
            for(const dx of [-.76,.76]) b(dx,0,0,.16,2.68,.21,'#7a8997');
            b(0,2.62,0,1.82,.23,.27,'#8c9caa');
            spire(scene,x,1.3,z,.82,.84,color('#bab0a2')); b(0,2.02,0,.12,.60,.11,'#9ba5aa');
            lamp(0,1.24,0); break;
        case 'forest':
            for(let i=0;i<8;i++){const a=i*Math.PI/4;b(Math.cos(a)*.64,0,Math.sin(a)*.64,.29,.21,.29,'#796855',a);}
            b(0,.08,0,1,.14,.18,'#795040',.58); b(0,.21,0,1,.14,.18,'#6b4639',-.58);
            spire(scene,x,.34,z,.64,1.03,color('#f87d51'),.09);
            spire(scene,x+.16,.39,z,.31,.59,color('#ffc787'),-.09);
            break;
        case 'airfield':
            b(0,0,0,1.38,.36,.87,'#6f686e'); b(0,.36,0,.79,.44,.61,'#8d827f');
            b(0,.81,-.16,.73,.27,.30,'#637b83'); b(0,.98,-.25,.14,1.23,.12,'#988078');
            b(0,1.65,-.25,.68,.07,.11,'#b09b8a'); lamp(.31,.90,.15); break;
        case 'harbor':
            for(const side of [-.72,.72]) b(side,0,0,.24,1.29,.24,'#8b6450');
            b(0,.84,0,1.67,.18,.63,'#a2785d');
            b(0,1.05,0,.38,.47,.37,'#f0bd81'); spire(scene,x,1.46,z,.56,.31,color('#946153')); break;
        case 'cave':
            for(const dx of [-.42,0,.43]) spire(scene,x+dx,0,z+dx*.6,.54,1.52+Math.abs(dx)*.96,color(dx===0?'#c2a0df':'#896bad'),dx*.36);
            lamp(.22,.28,.48); break;
        case 'cathedral':
            for(const dx of [-.78,.78]) b(dx,0,0,.24,.92,.61,'#82748b');
            b(0,.83,0,2.29,.18,.87,'#a38b9b');
            for(const dx of [-.85,-.63,.64,.85]) { b(dx,1.01,0,.10,.28,.10,'#d6baa7'); lamp(dx,1.29,0); }
            b(0,1.01,-.16,.63,.17,.42,'#8a5c6a'); break;
        default:
            b(0,0,0,1.11,.23,1.85,multiply(trim,.55));
            b(0,.21,0,.87,.66,1.48,trim); b(0,.86,0,1.05,.14,1.64,multiply(trim,1.18));
            b(0,.999,.12,.055,.02,.84,glow,.18);
    }
}

export function buildStation(level) {
    const { grid, rooms, panels, control, core, palette } = level;
    const biome = biomes[level.biome] ?? biomes.tomb;
    const wall = color(palette.wall), trim = color(palette.trim), light = color(palette.light);
    const floor = color(palette.floor);
    const floorColors = [0.91, 1.015, 1.05, 0.94].map(shade => multiply(floor, shade));
    const scene = [];
    for (let z = 0; z < grid.length; z++) for (let x = 0; x < grid[z].length; x++) {
        if (!grid[z][x]) continue;
        const px = x * CELL, pz = z * CELL, mx = px + CELL / 2, mz = pz + CELL / 2;
        const room = rooms.find(g => x >= g.x && x < g.x + g.w && z >= g.z && z < g.z + g.h);
        const feature = level.features.get(`${x},${z}`);
        const open = openToSky(biome, room?.name);
        const key = (x*79+z*103)%17;
        const roof = biome.roof + (level.biome==='cave' ? .31*(key%6) : room ? .45 : 0);
        face(scene,[px,0,pz],[px+CELL,0,pz],[px+CELL,0,pz+CELL],[px,0,pz+CELL],floorColors[(x*7+z*11)%4]);
        if(!open) face(scene,[px,roof,pz],[px+CELL,roof,pz],[px+CELL,roof,pz+CELL],[px,roof,pz+CELL],color(palette.ceiling));
        if (feature?.kind === 'low') {
            const axisZ=feature.axis==='z';
            const surface=level.biome==='forest'?'#635140':level.biome==='cave'?'#705972':palette.trim;
            box(scene,mx,LOW_CLEARANCE,mz,CELL-.01,Math.max(.22,(open?1.62:roof)-LOW_CLEARANCE),CELL-.01,color(surface));
            for(const d of [-1.38,1.38]) box(scene,mx+(axisZ?0:d),LOW_CLEARANCE,mz+(axisZ?d:0),axisZ?2.75:.14,.065,axisZ?.14:2.75,light);
        }
        if (feature?.kind === 'step') {
            const acrossX=feature.axis==='z';
            box(scene,mx,0,mz,acrossX?CELL:STEP_HALF_DEPTH*2,STEP_HEIGHT,acrossX?STEP_HALF_DEPTH*2:CELL,multiply(trim,.67));
            box(scene,mx,STEP_HEIGHT,mz,acrossX?CELL:.24,.013,acrossX?.24:CELL,light);
        }
        for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
            if (grid[z+dz]?.[x+dx]) continue;
            const wx=mx+dx*(CELL/2+.05), wz=mz+dz*(CELL/2+.05);
            const strip=(y,h,t,depth=.10)=>box(scene,wx,y,wz,dx?depth:CELL,h,dx?CELL:depth,t);
            if(open) {
                if(biome.boundary==='trees') {
                    strip(0,.86,wall,.46);
                    tree(scene,wx+dx*.33-dz*.45,wz+dz*.33+dx*.45,key);
                    if(key%2===0) tree(scene,wx+dx*1.9+dz*.86,wz+dz*1.9-dx*.86,key+4);
                } else if(biome.boundary==='fence'||biome.boundary==='coast') {
                    strip(0,.33,multiply(wall,.64),.20);
                    strip(.96,.10,trim,.13);
                    const n=biome.boundary==='fence'?5:3;
                    for(let j=0;j<n;j++){const t=j*CELL/n-CELL/2+.10;box(scene,wx+dz*t,0,wz+dx*t,.095,1.16,.095,wall);}
                    if(biome.boundary==='coast') box(scene,wx+dx*2.1,-.18,wz+dz*2.1,dx?4.0:CELL,.06,dx?CELL:4.0,color('#475267'));
                } else {
                    strip(0,.82,wall,.47); strip(.78,.15,light,.59);
                    if(key%3===0) tree(scene,wx+dx*.72,wz+dz*.72,key,true);
                }
                continue;
            }
            strip(0,roof,wall);
            if(biome.boundary==='tiles'){ strip(0,.88,multiply(trim,.82),.14); strip(1.10,.1,light,.125); }
            else if(biome.boundary==='paneling'){ strip(0,1.05,trim,.21); strip(.97,.08,light,.24); strip(roof-.35,.16,multiply(wall,1.22),.17); }
            else if(biome.boundary==='glass' && key%3!==0){
                strip(1.35,roof*.60,multiply(trim,.66),.19); strip(1.53,roof*.53,key%2?color('#885d82'):color('#6b7297'),.233);
                for(const y of [1.48,2.22,3.06]) strip(y,.075,light,.25);
                box(scene,wx,1.45,wz,.32,roof*.54,.32,multiply(trim,.66));
            } else if(biome.boundary==='crystal'){
                spire(scene,wx-dx*.13,0,wz-dz*.13,.99,roof*.89,multiply(trim,.91),key%2?.32:-.34);
                if(key%3===0) spire(scene,wx-dx*.28,0,wz-dz*.28,.62,1.53,light,.28);
            } else if(biome.boundary==='steel') { strip(0,.44,trim,.13); strip(roof-.64,.25,light,.32); }
            else { for(let h=.44;h<roof;h+=.61) strip(h,.035,multiply(trim,.74),.18); }
        }
        if(!feature && !open && ((x*7+z*3)%4===0||(room&&(x+z)%6===0))) {
            if(biome.boundary==='crystal') spire(scene,mx,roof-.83,mz,.74,.95,trim,.12);
            else box(scene,mx,roof-.23,mz,biome.boundary==='tiles'?2.15:.86,.13,.36,light);
        }
        if(open && key===3) {
            box(scene,mx+.95,0,mz+.95,.09,2.16,.09,trim);
            box(scene,mx+.95,1.91,mz+.95,.26,.30,.26,light);
        }
        tileDetail(scene,x,z,mx,mz,biome);
    }
    rooms.forEach((r,i)=>landmark(scene,(r.x+r.w-1.02)*CELL,(r.z+.6)*CELL,level.biome,trim,i));
    for (const panel of panels) {
        box(scene,panel.x,0,panel.z,.87,.82,.55,multiply(trim,.56));
        box(scene,panel.x,.81,panel.z,1.06,.16,.72,multiply(trim,1.28));
        box(scene,panel.x,.976,panel.z,.74,.017,.44,color('#69c1a6'));
    }
    controlStation(scene,control,level.biome,trim);
    box(scene,core.x,0,core.z,1.85,.045,1.85,color('#634652'));
    return new Float32Array(scene);
}

function figure(out, p) {
    const skin = crewSkins[p.skin];
    const tone = rgb(skin?.suit ?? p.color), sin = Math.sin(p.angle), cos = Math.cos(p.angle);
    const scale = 1 - (p.stance ?? 0) * 0.37;
    const moving = Math.min(1, (p.speed ?? 0) / 4.3);
    const swing = Math.sin(p.stride ?? 0) * moving * (p.running ? 0.87 : 0.52);
    const air = p.grounded ? 0 : 1;
    const bob = p.grounded ? Math.abs(Math.sin(p.stride ?? 0)) * moving * (p.running ? 0.075 : 0.034) : 0;
    const lean = p.running ? -0.16 : -0.045;
    const part = (x, y, z, w, h, d, c, pitch = 0) => box(out, p.x + x * cos + z * sin,
        (p.y ?? 0) + (y + bob) * scale, p.z - x * sin + z * cos, w, h * scale, d, c, p.angle, pitch);
    function limb(x, jointY, jointZ, width, upper, lower, first, bend, upperColor, lowerColor) {
        const kneeY = jointY - Math.cos(first) * upper, kneeZ = jointZ + Math.sin(first) * upper;
        const second = first + bend;
        const endY = kneeY - Math.cos(second) * lower, endZ = kneeZ + Math.sin(second) * lower;
        part(x, (jointY + kneeY) / 2 - upper / 2, (jointZ + kneeZ) / 2, width, upper, width * 1.19, upperColor, -first);
        part(x, (kneeY + endY) / 2 - lower / 2, (kneeZ + endZ) / 2, width * 0.92, lower, width * 1.12, lowerColor, -second);
        return [endY, endZ];
    }
    for (const side of [-1, 1]) {
        const leg = swing * side + air * (side > 0 ? 0.66 : -0.34) + (p.stance ?? 0) * 0.26;
        const [foot, footZ] = limb(0.18 * side, 0.67, -0.01, 0.20, 0.305, 0.27, leg, -0.11 - Math.max(0, -leg) * 0.55 - air * 0.18, tone, dark);
        part(0.18 * side, Math.max(0, foot - 0.08), footZ + 0.05, 0.21, 0.105, 0.31, dark);
        limb(0.39 * side, 1.2, 0.015, 0.155, 0.31, 0.23, -swing * side + air * 0.46,
            (p.running ? 0.64 : 0.17) + air * 0.35, tone, multiply(tone, 0.83));
    }
    part(0, 0.62, 0.025, 0.61, 0.65, 0.46, tone, lean);
    part(0, 0.66, -0.26, 0.42, 0.54, 0.16, dark, lean);
    part(0, 1.26, 0.035, 0.49, 0.44, 0.46, color(skin?.helmet ?? '#bfbca6'), lean * 0.34);
    part(0, 1.38, 0.275, 0.38, 0.23, 0.042, color('#244e55'));
    part(0, 1.47, 0.30, 0.31, 0.04, 0.014, color(skin?.visor ?? '#82c1b6'));
    part(0.18, 1.05, 0.254, 0.12, 0.10, 0.029, color(p.color));
}

function creature(out, p, time, level) {
    const profile = level.monster;
    const skin = monsterSkins[p.skin];
    const c = color(skin?.tone ?? profile.tone), bone = multiply(c, 1.35), ember = color(skin?.eyes ?? profile.eyes);
    const sin = Math.sin(p.angle), cos = Math.cos(p.angle);
    const crouched = featureAt(p, level)?.kind === 'low';
    const scale = crouched ? 0.48 : 1;
    const part = (x, y, z, w, h, d, tone, pitch = 0) => box(out, p.x + x * cos + z * sin, y * scale,
        p.z - x * sin + z * cos, w, h * scale, d, tone, p.angle, pitch);
    const bend = Math.sin(time * 9) * Math.min(0.27, (p.speed ?? 0) * 0.045);
    if (profile.gait === 'crawl') {
        part(0, 0.34, -0.08, 0.9, 0.52, 1.18, c);
        part(0, 0.43, 0.57, 0.51, 0.38, 0.38, bone);
        for (const side of [-1, 1]) for (const offset of [-0.47, 0.02, 0.43]) {
            part(side * (0.53 + Math.abs(bend)), 0.05, offset + side * bend, 0.25, 0.48, 0.22, c, side * bend * 1.8);
        }
        for (const x of [-0.18, 0, 0.18]) part(x, 0.62, 0.77, 0.067, 0.058, 0.033, ember);
        return;
    }
    if (profile.gait === 'float') {
        const base = 0.36 + Math.sin(time * 4) * 0.12;
        part(0, base + 0.45, 0, 0.74, 0.92, 0.67, c);
        part(0, base + 1.24, 0.2, 0.49, 0.42, 0.45, bone);
        for (const x of [-0.31, -0.1, 0.1, 0.31]) part(x, base, -0.05 + x * bend, 0.13, 0.59, 0.19, c, x + bend);
        for (const x of [-0.15, 0.15]) part(x, base + 1.45, 0.43, 0.091, 0.076, 0.035, ember);
        return;
    }
    if (profile.gait === 'stalker') {
        part(0, 0.95, -0.14, 0.7, 0.83, 0.57, c, 0.29);
        part(0, 1.63, 0.29, 0.39, 0.54, 0.48, bone, -0.27);
        for (const side of [-1, 1]) {
            part(side * 0.19, 0.025, -0.16 + bend * side, 0.17, 1.05, 0.25, c, bend * side);
            part(side * 0.47, 0.47, 0.20 - bend * side, 0.14, 1.12, 0.24, c, -0.21 + bend * side);
            part(side * 0.10, 1.93, 0.55, 0.052, 0.09, 0.022, ember);
        }
        return;
    }
    part(-0.23, 0, bend, 0.19, 1.18, 0.26, c);
    part(0.23, 0, -bend, 0.19, 1.18, 0.26, c);
    part(0, 1.06, 0, 0.84, 0.91, 0.43, c);
    part(0, 1.89, 0.13, 0.49, 0.48, 0.52, bone);
    part(-0.56, 0.64, 0.08 + bend, 0.19, 1.22, 0.24, c);
    part(0.56, 0.64, 0.08 - bend, 0.19, 1.22, 0.24, c);
    part(-0.13, 2.14, 0.405, 0.075, 0.062, 0.02, ember);
    part(0.13, 2.14, 0.405, 0.075, 0.062, 0.02, ember);
}

export function renderer(canvas, { preview = false } = {}) {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: true });
    if (!gl) throw new Error('WebGL indisponível. Abra o jogo em um navegador com aceleração gráfica.');
    const load = (kind, source) => {
        const shader = gl.createShader(kind);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, load(gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, load(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0.071, 0.050, 0.070, 1);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const attrs = ['aPoint', 'aColor'].map(n => gl.getAttribLocation(program, n));
    const uniforms = Object.fromEntries(['uEye', 'uForward', 'uRight', 'uUp', 'uAspect', 'uTime', 'uHunt', 'uReduceMotion', 'uFogColor', 'uFogRange'].map(n => [n, gl.getUniformLocation(program, n)]));
    const staticBuffer = gl.createBuffer(), dynamicBuffer = gl.createBuffer();
    let activeLevel = '', stationCount = 0;
    const draw = (buffer, count) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        attrs.forEach((location, i) => {
            gl.enableVertexAttribArray(location);
            gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 24, i * 12);
        });
        gl.drawArrays(gl.TRIANGLES, 0, count / 6);
    };
    return (camera, state, time, level = levels[0]) => {
        if (!preview && activeLevel !== level.id) {
            const station = buildStation(level);
            gl.bindBuffer(gl.ARRAY_BUFFER, staticBuffer);
            gl.bufferData(gl.ARRAY_BUFFER, station, gl.STATIC_DRAW);
            stationCount = station.length;
            activeLevel = level.id;
        }
        const dpr = Math.min(1.65, window.devicePixelRatio || 1);
        const width = Math.round(canvas.clientWidth * dpr), height = Math.round(canvas.clientHeight * dpr);
        if (!width || !height) return;
        if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; gl.viewport(0, 0, width, height); }
        const yaw = camera.angle, pitch = camera.pitch;
        const s = Math.sin(yaw), c = Math.cos(yaw), ps = Math.sin(pitch), pc = Math.cos(pitch);
        const environment = biomes[level.biome] ?? biomes.tomb;
        gl.clearColor(...color(preview ? '#160f19' : environment.sky), 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform3fv(uniforms.uFogColor, color(preview ? '#160f19' : environment.fog));
        gl.uniform1f(uniforms.uFogRange, preview ? 38 : environment.range);
        gl.uniform3f(uniforms.uEye, camera.x, camera.y, camera.z);
        gl.uniform3f(uniforms.uForward, s * pc, ps, c * pc);
        gl.uniform3f(uniforms.uRight, c, 0, -s);
        gl.uniform3f(uniforms.uUp, -s * ps, pc, -c * ps);
        gl.uniform1f(uniforms.uAspect, width / height);
        gl.uniform1f(uniforms.uTime, time);
        gl.uniform1f(uniforms.uReduceMotion, reduceMotion.matches ? 1 : 0);
        gl.uniform1f(uniforms.uHunt, state?.hunt ? 1 : 0);
        if (!preview) draw(staticBuffer, stationCount);
        const objects = [];
        for (const p of state?.world ?? []) figure(objects, p);
        for (const q of state?.bodies ?? []) {
            box(objects, q.x, 0.03, q.z, 0.48, 0.19, 0.91, rgb(q.color), 0.57);
            box(objects, q.x - 0.31, 0.04, q.z - 0.39, 0.33, 0.16, 0.34, color('#bfbba3'), 0.57);
        }
        if (state?.monster) creature(objects, state.monster, time, level);
        if (preview) {
            box(objects, 0, -0.14, 0, 2.5, 0.12, 2.5, color('#4c3445'));
            if (state?.display?.field === 'crew') {
                figure(objects, { x: 0, y: 0, z: 0, angle: state.display.angle, skin: state.display.skin,
                    color: '#ddab82', running: false, grounded: true, speed: 0, stance: 0, stride: 0 });
            } else if (state?.display?.field === 'monster') {
                creature(objects, { x: 0, z: 0, angle: state.display.angle, skin: state.display.skin, speed: 0 }, time, level);
            }
        }
        if (objects.length) {
            gl.bindBuffer(gl.ARRAY_BUFFER, dynamicBuffer);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(objects), gl.DYNAMIC_DRAW);
            draw(dynamicBuffer, objects.length);
        }
    };
}
