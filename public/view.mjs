import { biomes, openToSky } from './biomes.mjs';
import { CELL, LOW_CLEARANCE, STEP_HEIGHT, STEP_HALF_DEPTH, featureAt } from './station.mjs';
import { levels } from './levels.mjs';
import { crewSkins, monsterSkins } from './wardrobe.mjs';

export const VERTEX_STRIDE = 10;
export const graphicsPresets = Object.freeze({
    economy: Object.freeze({ scale: .77, dpr: 1, effects: .32, segments: 6 }),
    balanced: Object.freeze({ scale: 1, dpr: 1.45, effects: .72, segments: 8 }),
    high: Object.freeze({ scale: 1, dpr: 2, effects: 1, segments: 10 })
});
const vertex = `
attribute vec3 aPoint;
attribute vec3 aColor;
attribute vec3 aNormal;
attribute float aMaterial;
uniform mediump vec3 uEye;
uniform mediump vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uAspect;
varying mediump vec3 vPoint;
varying mediump vec3 vColor;
varying mediump vec3 vNormal;
varying mediump float vMaterial;
void main() {
  vec3 local = aPoint - uEye;
  float depth = dot(local,uForward);
  gl_Position = vec4(dot(local,uRight)/(0.64*uAspect),dot(local,uUp)/0.64,depth*1.0016-0.1401,depth);
  vPoint = aPoint;
  vColor = aColor;
  vNormal = aNormal;
  vMaterial = aMaterial;
}`;
const fragment = `
precision mediump float;
varying mediump vec3 vPoint;
varying mediump vec3 vColor;
varying mediump vec3 vNormal;
varying mediump float vMaterial;
uniform mediump vec3 uEye;
uniform mediump vec3 uForward;
uniform float uTime;
uniform float uHunt;
uniform float uReduceMotion;
uniform vec3 uFogColor;
uniform float uFogRange;
uniform float uEffects;
uniform float uPreview;
uniform float uBlackout;
void main() {
  if(vMaterial>4.5){gl_FragColor=vec4(.025,.018,.038,vColor.r);return;}
  vec3 ray = vPoint-uEye;
  float dist = length(ray);
  vec3 sight = ray/max(.01,dist);
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 key = normalize(vec3(-.37,.86,.29));
  vec3 fill = normalize(vec3(.61,.32,-.72));
  float up = .5+n.y*.5;
  float primary = max(0.0,dot(n,key));
  float edge = pow(1.0-max(0.0,dot(n,-sight)),2.5);
  float cone = smoothstep(.78,.98,dot(sight,uForward)) / (1.0+dist*dist*.024);
  vec3 tonal = mix(vec3(.74,.76,.94),vec3(1.,.94,.82),primary*.68+.32*up);
  vec2 scales = vPoint.xz + vPoint.yy*vec2(.66,.87);
  vec2 grain = mod(floor(scales*17.0),vec2(67.0));
  float grit = fract(dot(grain,vec2(22.173,.618))+fract(grain.x*grain.y*.077));
  float layer = .79+grit*.20+.08*sin(scales.x*5.4)*sin(scales.y*6.1);
  float materials = mix(1.,layer,step(vMaterial,.7)*uEffects);
  float flicker = 1.0-.10*(1.0-uReduceMotion)*smoothstep(.96,1.0,sin(uTime*1.4+floor(vPoint.x/5.)));
  float lamp = .61+.34*primary+.19*cone+.09*max(dot(n,fill),0.0);
  vec3 c=vColor*tonal*lamp*materials*flicker;
  float spec=pow(max(dot(reflect(-key,n),-sight),0.0),17.)*uEffects;
  if (vMaterial>1.5 && vMaterial<2.5) c+=vec3(.34,.47,.61)*(spec*.55+edge*.13);
  if (vMaterial>2.5 && vMaterial<3.5) c=mix(c,vColor*1.14,.78);
  if (vMaterial>3.5) c+=vColor*(edge*.29+spec*.10)*uEffects;
  if (uPreview>.5) c+=vColor*.14+vec3(.06,.038,.057)*edge;
  c*=1.0-uBlackout*(.63-cone*.35);
  c=mix(c,vec3(c.r*1.18,c.g*.67,c.b*.69),uHunt*.38);
  float fog=1.0-exp(-pow(max(dist-5.,0.)/mix(uFogRange,uFogRange*.78,uHunt),1.5));
  gl_FragColor=vec4(mix(c,mix(uFogColor,vec3(.125,.046,.059),uHunt*.55),min(.94,fog)),1.);
}`;

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const color = hex => rgb(hex);
const multiply = (c, s) => c.map(v => v * s);
const dark = color('#293435');

const unit = (v) => {
    const n = Math.hypot(...v) || 1;
    return v.map(x=>x/n);
};
function normal(a,b,c) {
    const x=b[0]-a[0], y=b[1]-a[1], z=b[2]-a[2];
    const u=c[0]-a[0], v=c[1]-a[1], w=c[2]-a[2];
    return unit([y*w-z*v,z*u-x*w,x*v-y*u]);
}
function triangle(out,a,b,c,tone,material=0,normals=null) {
    const ns=normals??Array(3).fill(normal(a,b,c));
    for (const [i,p] of [a,b,c].entries()) out.push(...p,...tone,...ns[i],material);
}
function face(out,a,b,c,d,tone,material=0) {
    triangle(out,a,b,c,tone,material);
    triangle(out,a,c,d,tone,material);
}
function box(out, x, y, z, width, height, depth, tone, angle = 0, pitch = 0, material = 0) {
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
        face(out,...indices.map(i=>vertices[i]),multiply(tone,.29+.73*shade),material);
    }
}

// A pyramid with a narrow summit makes foliage, crystal and carved ornaments visibly distinct.
function spire(scene, x, y, z, width, height, tone, drift = 0) {
    const w = width * .5, a = [x-w,y,z-w], b = [x+w,y,z-w], c = [x+w,y,z+w], d = [x-w,y,z+w];
    const tip = [x+drift,y+height,z];
    for (const [i,j,k] of [[a,b,.79],[b,c,.94],[c,d,1.09],[d,a,.88]]) {
        triangle(scene,i,j,tip,multiply(tone,k));
    }
}

function tree(scene,x,z,seed,snow=false) {
    const height=3.65+(seed%5)*.53, twist=(seed%7)*.39;
    const bark=color('#4c392f');
    const crown=color(snow?'#748e9d':'#3a5145');
    const tips=color(snow?'#b7c9cc':'#516751');
    const trunk = (dx,dz,h,w,tilt=0)=>sculpt(scene,x+dx,0,z+dz,w,h,w,bark,twist,tilt,0,'horn',6);
    trunk(0,0,height,.47);
    for(let i=0;i<4;i++){
        const y=height*(.37+i*.16), spread=height*(.45-i*.068), h=height*.45;
        const points=Array.from({length:8},(_,k)=>{
            const a=k*Math.PI/4+twist+i*.78;
            const rad=spread*(k%2?1:.78);
            return [x+Math.cos(a)*rad, y+Math.sin(k*3.93+seed)*.10, z+Math.sin(a)*rad];
        });
        for(let k=0;k<8;k++) {
            const l=(k+1)%8, a=points[k],b=points[l], ap=[(a[0]+x)/2,y+h*.64,(a[2]+z)/2],bp=[(b[0]+x)/2,y+h*.64,(b[2]+z)/2];
            face(scene,a,b,bp,ap,multiply(crown,.81+(k%3)*.10));
            triangle(scene,ap,bp,[x+Math.cos(i+twist)*.22,y+h,z],multiply(tips,.77+(k%3)*.11));
        }
    }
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
            const strip=(y,h,t,depth=.10,mat=0)=>box(scene,wx,y,wz,dx?depth:CELL,h,dx?CELL:depth,t,0,0,mat);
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
            } else if(biome.boundary==='steel') { strip(0,.44,trim,.13,2); strip(roof-.64,.25,light,.32,3); }
            else {
                let row=0;
                for(let h=.44;h<roof;h+=.61){
                    strip(h,.026,multiply(trim,.68),.16);
                    const off = [row%2?-.9:0,row%2?.9:1.36]; row++;
                    for(const m of off) box(scene,wx+dz*m,h-.403,wz+dx*m,dx?.14:.034,.402,dx?.034:.14,multiply(trim,.72));
                }
            }
        }
        if(!feature && !open && ((x*7+z*3)%4===0||(room&&(x+z)%6===0))) {
            if(biome.boundary==='crystal') spire(scene,mx,roof-.83,mz,.74,.95,trim,.12);
            else box(scene,mx,roof-.23,mz,biome.boundary==='tiles'?2.15:.86,.13,.36,light,0,0,3);
        }
        if(open && key===3) {
            box(scene,mx+.95,0,mz+.95,.09,2.16,.09,trim);
            box(scene,mx+.95,1.91,mz+.95,.26,.30,.26,light,0,0,3);
        }
        tileDetail(scene,x,z,mx,mz,biome);
    }
    rooms.forEach((r,i)=>landmark(scene,(r.x+r.w-1.02)*CELL,(r.z+.6)*CELL,level.biome,trim,i));
    for (const panel of panels) {
        box(scene,panel.x,0,panel.z,.87,.82,.55,multiply(trim,.56));
        box(scene,panel.x,.81,panel.z,1.06,.16,.72,multiply(trim,1.28));
        box(scene,panel.x,.976,panel.z,.74,.017,.44,color('#69c1a6'),0,0,3);
    }
    controlStation(scene,control,level.biome,trim);
    box(scene,core.x,0,core.z,1.85,.045,1.85,color('#634652'));
    return new Float32Array(scene);
}

const profiles = Object.freeze({
    rounded: [[0,.07],[.11,.63],[.32,.96],[.66,1],[.88,.76],[1,.07]],
    armor: [[0,.58],[.12,.74],[.37,.85],[.77,1],[.93,.81],[1,.43]],
    visor: [[0,.08],[.16,.64],[.42,.99],[.67,.92],[.87,.65],[1,.11]],
    boot: [[0,.55],[.16,.91],[.52,1],[.81,.82],[1,.43]],
    claw: [[0,.07],[.31,.36],[.79,1],[1,.61]],
    horn: [[0,1],[.42,.68],[.72,.34],[1,.025]]
});

function sculpt(out,x,y,z,w,h,d,tone,yaw,pitch,material,mode,segments) {
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const transform=(a,b,c)=>[a*cy+(c*cp+b*sp)*sy,b*cp-c*sp,-a*sy+(c*cp+b*sp)*cy];
    const use=profiles[mode]??profiles.rounded;
    const rings=use.map(([r,mag],j)=>{
        const before=use[Math.max(j-1,0)],after=use[Math.min(j+1,use.length-1)];
        const slope=(after[1]-before[1])/(after[0]-before[0]);
        return Array.from({length:segments+1},(_,i)=>{
            const angle=(i%segments)/segments*Math.PI*2,sa=Math.sin(angle),ca=Math.cos(angle);
            const p=transform(sa*w*.5*mag,(r-.5)*h,ca*d*.5*mag);
            const n=unit(transform(sa/w,-slope*.5/h,ca/d));
            return {p:[x+p[0],y+h*.5+p[1],z+p[2]],n};
        });
    });
    for(let j=0;j<rings.length-1;j++) for(let i=0;i<segments;i++){
        const a=rings[j][i],b=rings[j][i+1],c=rings[j+1][i+1],d=rings[j+1][i];
        triangle(out,a.p,b.p,c.p,tone,material,[a.n,b.n,c.n]);
        triangle(out,a.p,c.p,d.p,tone,material,[a.n,c.n,d.n]);
    }
    for(const j of [0,rings.length-1]){
        const ring=rings[j];
        const ctr=ring.slice(0,segments).reduce((a,q)=>a.map((v,i)=>v+q.p[i]/segments),[0,0,0]);
        for(let i=0;i<segments;i++) {
            const a=ring[i],b=ring[i+1];
            if(j===0) triangle(out,ctr,b.p,a.p,tone,material);
            else triangle(out,ctr,a.p,b.p,tone,material);
        }
    }
}

function figure(out,p,segments=8) {
    const skin=crewSkins[p.skin], tone=rgb(skin?.suit??p.color??'#51696c');
    const helm=color(skin?.helmet??'#b1bfc0'), glow=color(skin?.visor??'#9bbaf0');
    const padding=color('#313746'), hardware=color('#646e78'), rubber=color('#272832'), insignia=color(p.color??'#dfb47b');
    const yaw=p.angle??0,sin=Math.sin(yaw),cos=Math.cos(yaw);
    const stance=p.stance??0,scale=1-stance*.35, moving=Math.min(1,(p.speed??0)/4.6);
    const cycle=p.stride??0;
    const swing=Math.sin(cycle)*moving*(p.running?.84:.53), air=p.grounded?0:1;
    const bob=p.grounded?Math.abs(Math.sin(cycle))*moving*(p.running?.053:.028):0;
    const lean=p.running?-.23:-.07;
    const part=(x,y,z,w,h,d,c,pitch=0,mat=1,mode='rounded')=>sculpt(out,p.x+x*cos+z*sin,
        (p.y??0)+(y+bob)*scale,p.z-x*sin+z*cos,w,h*scale,d,c,yaw,pitch,mat,mode,segments);
    function limb(x,y,z,width,upper,lower,angle,bend,uc,lc,arm=false) {
        const a=angle,b=angle+bend;
        const my=y-Math.cos(a)*upper,mz=z+Math.sin(a)*upper;
        const ey=my-Math.cos(b)*lower,ez=mz+Math.sin(b)*lower;
        part(x,(y+my)/2-upper*.60,(z+mz)/2,width,upper*1.19,width*1.14,uc,-a);
        part(x,(my+ey)/2-lower*.61,(mz+ez)/2,width*.89,lower*1.21,width*1.10,lc,-b,arm?1:2,'armor');
        part(x,my-width*.46,mz+.044,width*1.03,width*.94,width*.73,arm?hardware:padding,-b*.3,2);
        return [ey,ez];
    }
    for(const side of [-1,1]){
        const leg=swing*side+air*(side>0?.60:-.25)+stance*.32;
        const [fy,fz]=limb(.157*side,.69,-.02,.208,.31,.268,leg,-.14-Math.max(0,-leg)*.59-air*.14,tone,padding);
        part(.157*side,Math.max(.02,fy-.076),fz+.057,.215,.123,.32,rubber,0,2,'boot');
        part(.157*side,Math.max(.008,fy-.095),fz+.059,.222,.035,.33,hardware,0,2,'boot');
        const ax=.303*side, armSwing=-swing*side+air*.38+lean*.27;
        part(ax,1.113,.014,.224,.244,.254,multiply(tone,1.33),lean,2,'armor');
        const [ay,az]=limb(.338*side,1.212,.004,.167,.269,.219,armSwing, (p.running?.61:.26)+air*.23,tone,padding,true);
        part(.338*side,ay-.062,az,.14,.14,.135,rubber,armSwing,1);
    }
    part(0,.59,-.018,.416,.26,.322,padding,lean,1);
    part(0,.73,.014,.531,.598,.393,tone,lean,1,'armor');
    part(0,.96,.148,.440,.269,.122,multiply(tone,1.36),lean,2,'armor');
    part(0,.783,.169,.487,.078,.14,rubber,lean,2,'armor');
    for(const x of [-.177,.177]){
        part(x,.994,.119,.066,.333,.252,padding,lean,1);
        part(x,1.094,.228,.065,.076,.038,hardware,lean,2);
    }
    part(.105,1.079,.253,.11,.058,.027,insignia,lean,3);
    part(0,.847,-.221,.356,.452,.205,padding,lean,2,'armor');
    for(const side of [-1,1]) part(.128*side,.906,-.298,.105,.222,.115,hardware,lean,2,'armor');
    part(0,1.238,.019,.238,.119,.254,rubber,lean,1,'armor');
    part(0,1.281,.029,.375,.417,.356,helm,lean*.34,2);
    part(0,1.38,.172,.337,.216,.142,padding,lean*.34,2,'visor');
    part(0,1.421,.222,.262,.106,.070,color('#526d79'),lean*.35,2,'visor');
    part(0,1.485,.237,.230,.024,.047,glow,lean*.35,3,'visor');
    for(const side of [-1,1]) {
        part(.170*side,1.393,.024,.075,.157,.163,hardware,lean,2);
        part(.116*side,1.348,.188,.085,.10,.075,rubber,lean,1);
    }
}

function creature(out,p,time,level,segments=8) {
    const anatomy=level.monster, skin=monsterSkins[p.skin];
    const meat=color(skin?.tone??anatomy.tone), bone=multiply(meat,1.48), socket=multiply(meat,.43), ember=color(skin?.eyes??anatomy.eyes);
    const yaw=p.angle??0,si=Math.sin(yaw),co=Math.cos(yaw);
    const scale=featureAt(p,level)?.kind==='low'?.48:1, speed=p.speed??0;
    const sway=Math.sin(time*(5+speed*.67))*Math.min(.32,speed*.063);
    const part=(x,y,z,w,h,d,c,pitch=0,mat=4,mode='rounded')=>sculpt(out,p.x+x*co+z*si,y*scale,p.z-x*si+z*co,w,h*scale,d,c,yaw,pitch,mat,mode,segments);
    function skull(y,z,size,three=false) {
        part(0,y,z,size*.87,size,size*.85,bone,-.11);
        part(0,y-.043,z+size*.27,size*.64,size*.42,size*.52,meat,-.11,4,'armor');
        const eyes=three?[-.26,0,.26]:[-.20,.20];
        for(const xx of eyes){
            part(xx*size,y+size*.53,z+size*.406,size*.26,size*.21,size*.16,socket,-.10);
            part(xx*size,y+size*.58,z+size*.483,size*.14,size*.11,size*.09,ember,-.10,3);
        }
        for(const xx of [-.25,-.12,0,.12,.25]) part(xx*size,y+size*.075,z+size*.525,size*.075,size*.19,size*.12,bone,0,4,'horn');
        if(!three) for(const xx of [-.32,.32]) part(xx*size,y+size*.72,z-.04,size*.28,size*.77,size*.33,bone,-.81,4,'horn');
    }
    if(anatomy.gait==='crawl'){
        part(0,.34,-.18,.85,.49,1.23,meat);
        for(const side of [-1,1]) for(const offset of [-.56,-.02,.46]){
            part(side*.63,.115,offset+side*sway,.25,.53,.48,bone,.54+side*sway);
            part(side*.68,-.014,offset+.29,.17,.36,.21,meat,-.48+side*sway,4,'claw');
        }
        skull(.452,.60,.47,true);
        return;
    }
    if(anatomy.gait==='float'){
        const lift=.42+Math.sin(time*3.3)*.115;
        part(0,lift+.26,0,.71,1.03,.62,meat,-.16);
        for(const xx of [-.29,-.12,.12,.29]) part(xx,lift-.19,xx*.9,.17,.93,.21,meat,xx+sway,4,'claw');
        skull(lift+1.20,.226,.49);
        return;
    }
    const stalk=anatomy.gait==='stalker', bodyY=stalk?.89:.98, skullY=stalk?1.59:1.80, tilt=stalk?-.34:-.12;
    part(0,.81,-.053,stalk?.51:.65,.46,.45,meat,tilt,4,'armor');
    part(0,bodyY,.015,stalk?.64:.80,.84,.49,meat,tilt,4,'armor');
    for(let k=0;k<4;k++) for(const d of [-1,1]){
        part(d*(.122+k*.03),bodyY+.25+k*.102,.262-k*.01,.14,.084,.091,bone,.11);
    }
    for(const side of [-1,1]) {
        const swing=sway*side, shoulder=stalk?.40:.49;
        part(side*.182,.40,-.01+swing*.53,.186,.65,.23,meat,-swing*.9);
        part(side*.182,-.005,.05+swing*.88,.144,.54,.177,bone,swing*.5);
        part(side*shoulder,.93,.05-swing*.56,.182,.77,.227,meat,swing*.93);
        part(side*(shoulder+.064),.53,.187-swing*.73,.151,.66,.162,bone,-.23+swing*.65);
        for(const i of [-1,0,1]) part(side*(shoulder+.064)+i*.032,.376,.244-swing*.74,.038,.19,.051,bone,-.3,4,'claw');
    }
    skull(skullY,stalk?.25:.12,stalk?.45:.53);
}

function contactShadow(out,p,width=.52,depth=.34,opacity=.50){
    const segments=12, y=.024, lift=Math.max(0,p.y??0);
    const ring=(i,r)=>[p.x+Math.cos((i%segments)*Math.PI*2/segments)*width*r,y,p.z+Math.sin((i%segments)*Math.PI*2/segments)*depth*r];
    const center=[p.x,y,p.z], strength=opacity/(1+lift*1.8);
    const put=(a,alpha)=>out.push(...a,alpha,0,0,0,1,0,5);
    for(let i=0;i<segments;i++){
        const a=ring(i,.58),b=ring(i+1,.58),c=ring(i+1,1),d=ring(i,1);
        put(center,strength);put(a,strength*.56);put(b,strength*.56);
        put(a,strength*.56);put(c,0);put(b,strength*.56);
        put(a,strength*.56);put(d,0);put(c,0);
    }
}

export function renderer(canvas, { preview = false, getGraphics = () => 'balanced' } = {}) {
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
    const attrs = ['aPoint', 'aColor','aNormal','aMaterial'].map(n => gl.getAttribLocation(program, n));
    const uniforms = Object.fromEntries(['uEye', 'uForward', 'uRight', 'uUp', 'uAspect', 'uTime', 'uHunt', 'uReduceMotion', 'uFogColor', 'uFogRange', 'uEffects','uPreview','uBlackout'].map(n => [n, gl.getUniformLocation(program, n)]));
    const staticBuffer = gl.createBuffer(), dynamicBuffer = gl.createBuffer(), shadowBuffer=gl.createBuffer();
    let activeLevel = '', stationCount = 0, actorCount = 0, shadowCount=0, actorFrame = -1, lastScene = '';
    const draw = (buffer, count) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        attrs.forEach((location, i) => {
            gl.enableVertexAttribArray(location);
            gl.vertexAttribPointer(location, i===3?1:3, gl.FLOAT, false, VERTEX_STRIDE*4, i * 12);
        });
        gl.drawArrays(gl.TRIANGLES, 0, count / VERTEX_STRIDE);
    };
    return (camera, state, time, level = levels[0]) => {
        if (!preview && activeLevel !== level.id) {
            const station = buildStation(level);
            gl.bindBuffer(gl.ARRAY_BUFFER, staticBuffer);
            gl.bufferData(gl.ARRAY_BUFFER, station, gl.STATIC_DRAW);
            stationCount = station.length;
            activeLevel = level.id;
        }
        const mode=getGraphics();
        const gfx=preview?graphicsPresets.high:graphicsPresets[mode]??graphicsPresets.balanced;
        const dpr=Math.min(gfx.dpr,window.devicePixelRatio||1)*gfx.scale;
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
        gl.uniform1f(uniforms.uEffects,gfx.effects);
        gl.uniform1f(uniforms.uPreview,preview?1:0);
        gl.uniform1f(uniforms.uBlackout,state?.blackout&&state?.you?.role==='crew'?1:0);
        if (!preview) draw(staticBuffer, stationCount);
        const sceneId=`${level.id}:${state?.phase??''}:${state?.world?.length??0}:${state?.bodies?.length??0}:${state?.monster?.skin??''}:${state?.display?.skin??''}:${mode}`;
        const actorRate=preview?36:mode==='economy'?18:27;
        const sample=Math.floor(time*actorRate);
        if(sample!==actorFrame||lastScene!==sceneId){
            lastScene=sceneId;
            actorFrame=sample;
            const objects=[], shadows=[];
            const near=(p)=>Math.hypot(p.x-camera.x,p.z-camera.z) < 9;
            for(const p of state?.world??[]){
                figure(objects,p,near(p)?gfx.segments:5);
                if(mode!=='economy'&&near(p)) contactShadow(shadows,p);
            }
            for(const q of state?.bodies??[]) {
                sculpt(objects,q.x,.02,q.z,.46,.19,.92,rgb(q.color),.57,0,1,'armor',6);
                sculpt(objects,q.x-.31,.02,q.z-.39,.32,.21,.36,color('#bfbba3'),.57,0,2,'rounded',6);
            }
            if(state?.monster){
                creature(objects,state.monster,time,level,near(state.monster)?gfx.segments:5);
                if(mode!=='economy'&&near(state.monster)) contactShadow(shadows,state.monster,.76,.65,.58);
            }
            if(preview){
                box(objects,0,-.14,0,2.5,.12,2.5,color('#4c3445'));
                if(state?.display?.field==='crew') {
                    figure(objects,{x:0,y:0,z:0,angle:state.display.angle,skin:state.display.skin,
                        color:'#ddab82',running:false,grounded:true,speed:0,stance:0,stride:0},gfx.segments);
                } else if(state?.display?.field==='monster') {
                    creature(objects,{x:0,z:0,angle:state.display.angle,skin:state.display.skin,speed:0},time,level,gfx.segments);
                }
            }
            shadowCount=shadows.length;
            if(shadowCount){
                gl.bindBuffer(gl.ARRAY_BUFFER,shadowBuffer);
                gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(shadows),gl.DYNAMIC_DRAW);
            }
            actorCount=objects.length;
            if(actorCount){
                gl.bindBuffer(gl.ARRAY_BUFFER,dynamicBuffer);
                gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(objects),gl.DYNAMIC_DRAW);
            }
        }
        if(shadowCount){
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
            gl.depthMask(false);
            draw(shadowBuffer,shadowCount);
            gl.depthMask(true);
            gl.disable(gl.BLEND);
        }
        if(actorCount) draw(dynamicBuffer,actorCount);
    };
}
