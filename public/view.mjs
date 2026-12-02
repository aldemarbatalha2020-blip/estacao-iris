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
void main() {
  vec2 lamp = mod(vPoint.xz, 3.0)-vec2(1.5);
  float bloom = 1.0-clamp(length(lamp)*0.18,0.0,0.48);
  vec2 grain = floor((vPoint.xz+vPoint.yy*0.77)*23.0);
  float grit = fract(sin(dot(grain,vec2(47.43, 29.17)))*173.7);
  float flicker = 1.0 - (1.0-uReduceMotion)*step(0.96,sin(uTime*1.63 + floor(vPoint.x/6.0)))*0.20;
  float intensity = (bloom*0.74+0.26)*flicker;
  float fog = clamp((vDistance-8.0)/mix(30.0,24.0,uHunt),0.0,0.91);
  vec3 color = vColor*intensity*(0.93+grit*0.13);
  color = mix(color,vec3(color.r*1.17,color.g*0.61,color.b*0.53),uHunt*0.41);
  gl_FragColor = vec4(mix(color,mix(vec3(0.071,0.050,0.070),vec3(0.125,0.046,0.059),uHunt),fog),1.0);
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

function landmark(scene, x, z, motif, accent) {
    switch (motif) {
        case 'shelves':
            for (const y of [0.2, 0.94, 1.65]) box(scene, x, y, z, 1.84, 0.17, 0.62, accent);
            for (const dx of [-0.84, 0.84]) box(scene, x + dx, 0, z, 0.13, 2, 0.51, dark);
            break;
        case 'ducts':
        case 'pipes':
            for (const dx of [-0.47, 0.38]) {
                box(scene, x + dx, 0, z, 0.31, 2.64, 0.32, accent);
                box(scene, x + dx, 1.58, z, 0.49, 0.22, 0.45, dark);
            }
            box(scene, x, 2.63, z, 1.4, 0.3, 0.35, accent);
            break;
        case 'frames':
            box(scene, x, 0, z, 1.8, 2.29, 0.2, accent);
            box(scene, x, 0.25, z + 0.11, 1.46, 1.81, 0.045, color('#8ba1ab'));
            box(scene, x - 0.37, 0.25, z + 0.15, 0.07, 1.8, 0.04, color('#c6d6d3'));
            break;
        case 'planters':
            box(scene, x, 0, z, 1.78, 0.45, 0.78, accent);
            for (const dx of [-0.51, 0, 0.52]) {
                box(scene, x + dx, 0.45, z, 0.31, 1.1 + dx * 0.4, 0.28, color('#618756'), dx);
            }
            break;
        case 'columns':
            for (const dx of [-0.53, 0.53]) box(scene, x + dx, 0, z, 0.58, 2.9 - dx, 0.72, accent, dx * 0.64);
            break;
        case 'antenna':
            box(scene, x, 0, z, 0.12, 2.62, 0.18, accent);
            for (const y of [0.55, 1.16, 1.87, 2.29]) box(scene, x, y, z, 1.85 - y * 0.26, 0.12, 0.49, accent);
            break;
        case 'crates':
            box(scene, x, 0, z, 1.55, 0.78, 0.9, accent);
            box(scene, x - 0.36, 0.78, z, 0.68, 0.52, 0.72, multiply(accent, 1.18));
            break;
    }
}

function buildStation(level) {
    const { grid, rooms, panels, control, core, palette } = level;
    const wall = color(palette.wall), trim = color(palette.trim), light = color(palette.light);
    const wallBase = multiply(trim, 0.76);
    const floor = color(palette.floor);
    const floorColors = [0.91, 1.015, 1.05, 0.94].map(shade => multiply(floor, shade));
    const scene = [];
    for (let z = 0; z < grid.length; z++) for (let x = 0; x < grid[z].length; x++) {
        if (!grid[z][x]) continue;
        const px = x * CELL, pz = z * CELL, mx = px + CELL / 2, mz = pz + CELL / 2;
        face(scene, [px, 0, pz], [px + CELL, 0, pz], [px + CELL, 0, pz + CELL], [px, 0, pz + CELL], floorColors[(x * 7 + z * 11) % 4]);
        const feature = level.features.get(`${x},${z}`);
        const ceiling = feature?.kind === 'low' ? LOW_CLEARANCE : 3.24;
        face(scene, [px, ceiling, pz], [px + CELL, ceiling, pz], [px + CELL, ceiling, pz + CELL], [px, ceiling, pz + CELL], color(palette.ceiling));
        if (feature?.kind === 'low') {
            const axisZ = feature.axis === 'z';
            box(scene, mx, LOW_CLEARANCE, mz, axisZ ? CELL - 0.01 : CELL, 3.24 - LOW_CLEARANCE, axisZ ? CELL : CELL - 0.01, trim);
            for (const dz of [-1.38, 1.38]) box(scene, mx + (axisZ ? 0 : dz), LOW_CLEARANCE, mz + (axisZ ? dz : 0),
                axisZ ? 2.75 : 0.14, 0.07, axisZ ? 0.14 : 2.75, color('#e4b56b'));
        }
        if (feature?.kind === 'step') {
            const acrossX = feature.axis === 'z';
            box(scene, mx, 0, mz, acrossX ? CELL : STEP_HALF_DEPTH * 2, STEP_HEIGHT, acrossX ? STEP_HALF_DEPTH * 2 : CELL, dark);
            box(scene, mx, STEP_HEIGHT, mz, acrossX ? CELL : 0.29, 0.016, acrossX ? 0.29 : CELL, color('#e4b56b'));
        }
        const r = rooms.find(g => x >= g.x && x < g.x + g.w && z >= g.z && z < g.z + g.h);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (grid[z + dz]?.[x + dx]) continue;
            const wx = mx + dx * (CELL / 2 + 0.05), wz = mz + dz * (CELL / 2 + 0.05);
            const w = dx ? 0.1 : CELL, d = dx ? CELL : 0.1;
            box(scene, wx, 0, wz, w, 3.24, d, wall);
            const insetX = wx - dx * 0.065, insetZ = wz - dz * 0.065;
            box(scene, insetX, 0, insetZ, dx ? 0.085 : CELL, 0.43, dx ? CELL : 0.085, wallBase);
            box(scene, insetX, 2.76, insetZ, dx ? 0.077 : CELL, 0.075, dx ? CELL : 0.077, r ? rgb(r.tone) : trim);
            if ((x * 13 + z * 19 + dx) % 5 === 0) {
                box(scene, insetX, 0.45, insetZ, dx ? 0.09 : 0.22, 2.3, dx ? 0.22 : 0.09, trim);
            }
        }
        if (!feature && ((x * 7 + z * 3) % 4 === 0 || (r && (x + z) % 6 === 0))) {
            box(scene, mx, 3.09, mz, 1.57, 0.15, 0.49, dark);
            box(scene, mx, 3.053, mz, 1.36, 0.06, 0.36, (x + z) % 8 ? light : color('#aa8860'));
        }
        if ((x + z) % 4 === 0) box(scene, mx, 0.012, mz, 0.92, 0.01, 0.07, color('#887c54'));
    }
    if (level.motif !== 'station') for (const r of rooms) {
        landmark(scene, (r.x + r.w - 1.1) * CELL, (r.z + 0.47) * CELL, level.motif, trim);
    }
    for (const panel of panels) {
        box(scene, panel.x, 0, panel.z, 0.87, 0.82, 0.55, dark);
        box(scene, panel.x, 0.81, panel.z, 1.06, 0.16, 0.72, color('#a2a398'));
        box(scene, panel.x, 0.976, panel.z, 0.74, 0.017, 0.44, color('#69c1a6'));
    }
    box(scene, control.x, 0, control.z, 1.8, 0.77, 1.7, color('#534c3b'));
    box(scene, control.x, 0.77, control.z, 2.08, 0.16, 1.98, color('#9c8b5b'));
    box(scene, control.x, 0.93, control.z, 0.45, 0.09, 0.45, color('#ed8b66'));
    box(scene, core.x, 0, core.z, 1.85, 0.045, 1.85, color('#372c29'));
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
    const uniforms = Object.fromEntries(['uEye', 'uForward', 'uRight', 'uUp', 'uAspect', 'uTime', 'uHunt', 'uReduceMotion'].map(n => [n, gl.getUniformLocation(program, n)]));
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
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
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
