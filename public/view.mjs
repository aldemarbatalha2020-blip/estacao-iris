import { grid, rooms, CELL, control, panels, core } from './station.mjs';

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
void main() {
  vec2 lamp = mod(vPoint.xz, 3.0)-vec2(1.5);
  float bloom = 1.0-clamp(length(lamp)*0.18,0.0,0.48);
  vec2 grain = floor((vPoint.xz+vPoint.yy*0.77)*23.0);
  float grit = fract(sin(dot(grain,vec2(47.43, 29.17)))*173.7);
  float flicker = 1.0 - step(0.96,sin(uTime*1.63 + floor(vPoint.x/6.0)))*0.24;
  float intensity = (bloom*0.74+0.26)*flicker;
  float fog = clamp((vDistance-8.0)/31.0,0.0,0.93);
  vec3 color = vColor*intensity*(0.93+grit*0.13);
  color = mix(color,vec3(color.r*1.17,color.g*0.61,color.b*0.53),uHunt*0.41);
  gl_FragColor = vec4(mix(color,vec3(0.078,0.10,0.09),fog),1.0);
}`;

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const color = hex => rgb(hex);
const multiply = (c, s) => c.map(v => v * s);
const floorColors = [color('#806948'), color('#907455'), color('#897151'), color('#77644a')];
const wall = color('#c0a371');
const wallBase = color('#665137');
const trim = color('#8d7449');
const dark = color('#293435');
const light = color('#fff1bb');

function face(out, a, b, c, d, tone) {
    for (const p of [a, b, c, a, c, d]) out.push(...p, ...tone);
}

function box(out, x, y, z, width, height, depth, tone, angle = 0) {
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const v = (a, b, c) => [x + a * cos + c * sin, y + b, z - a * sin + c * cos];
    const w = width / 2, d = depth / 2;
    const vertices = [v(-w, 0, -d), v(w, 0, -d), v(w, 0, d), v(-w, 0, d),
        v(-w, height, -d), v(w, height, -d), v(w, height, d), v(-w, height, d)];
    for (const [indices, shade] of [[[0, 1, 5, 4], 0.83], [[1, 2, 6, 5], 0.92], [[2, 3, 7, 6], 0.89],
        [[3, 0, 4, 7], 0.77], [[4, 5, 6, 7], 1.12], [[0, 1, 2, 3], 0.63]]) {
        face(out, ...indices.map(i => vertices[i]), multiply(tone, shade));
    }
}

function buildStation() {
    const scene = [];
    for (let z = 0; z < grid.length; z++) for (let x = 0; x < grid[z].length; x++) {
        if (!grid[z][x]) continue;
        const px = x * CELL, pz = z * CELL, mx = px + CELL / 2, mz = pz + CELL / 2;
        face(scene, [px, 0, pz], [px + CELL, 0, pz], [px + CELL, 0, pz + CELL], [px, 0, pz + CELL], floorColors[(x * 7 + z * 11) % 4]);
        face(scene, [px, 3.24, pz], [px + CELL, 3.24, pz], [px + CELL, 3.24, pz + CELL], [px, 3.24, pz + CELL], color('#766451'));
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
        if ((x * 7 + z * 3) % 4 === 0 || (r && (x + z) % 6 === 0)) {
            box(scene, mx, 3.09, mz, 1.57, 0.15, 0.49, dark);
            box(scene, mx, 3.053, mz, 1.36, 0.06, 0.36, (x + z) % 8 ? light : color('#aa8860'));
        }
        if ((x + z) % 4 === 0) box(scene, mx, 0.012, mz, 0.92, 0.01, 0.07, color('#887c54'));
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
    const tone = rgb(p.color), sin = Math.sin(p.angle), cos = Math.cos(p.angle);
    const part = (x, y, z, w, h, d, c) => box(out, p.x + x * cos + z * sin, y, p.z - x * sin + z * cos, w, h, d, c, p.angle);
    part(-0.18, 0.04, 0, 0.23, 0.56, 0.34, dark);
    part(0.18, 0.04, 0, 0.23, 0.56, 0.34, dark);
    part(0, 0.58, 0, 0.63, 0.69, 0.46, tone);
    part(-0.38, 0.52, 0.01, 0.16, 0.64, 0.23, tone);
    part(0.38, 0.52, 0.01, 0.16, 0.64, 0.23, tone);
    part(0, 0.63, -0.28, 0.4, 0.58, 0.15, dark);
    part(0, 1.28, 0.01, 0.49, 0.43, 0.46, color('#bfbca6'));
    part(0, 1.39, 0.25, 0.38, 0.22, 0.045, color('#244e55'));
    part(0, 1.48, 0.28, 0.31, 0.04, 0.014, color('#82c1b6'));
}

function creature(out, p, time) {
    const c = color('#292329'), bone = color('#4c3234'), ember = color('#f06949');
    const sin = Math.sin(p.angle), cos = Math.cos(p.angle);
    const part = (x, y, z, w, h, d, tone) => box(out, p.x + x * cos + z * sin, y, p.z - x * sin + z * cos, w, h, d, tone, p.angle);
    const bend = Math.sin(time * 9) * 0.18;
    part(-0.23, 0, bend, 0.19, 1.18, 0.26, c);
    part(0.23, 0, -bend, 0.19, 1.18, 0.26, c);
    part(0, 1.06, 0, 0.84, 0.91, 0.43, c);
    part(0, 1.89, 0.13, 0.49, 0.48, 0.52, bone);
    part(-0.56, 0.64, 0.08 + bend, 0.19, 1.22, 0.24, c);
    part(0.56, 0.64, 0.08 - bend, 0.19, 1.22, 0.24, c);
    part(-0.13, 2.14, 0.405, 0.075, 0.062, 0.02, ember);
    part(0.13, 2.14, 0.405, 0.075, 0.062, 0.02, ember);
}

export function renderer(canvas) {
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
    gl.clearColor(0.075, 0.09, 0.078, 1);
    const attrs = ['aPoint', 'aColor'].map(n => gl.getAttribLocation(program, n));
    const uniforms = Object.fromEntries(['uEye', 'uForward', 'uRight', 'uUp', 'uAspect', 'uTime', 'uHunt'].map(n => [n, gl.getUniformLocation(program, n)]));
    const station = buildStation();
    const staticBuffer = gl.createBuffer(), dynamicBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, staticBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, station, gl.STATIC_DRAW);
    const draw = (buffer, count) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        attrs.forEach((location, i) => {
            gl.enableVertexAttribArray(location);
            gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 24, i * 12);
        });
        gl.drawArrays(gl.TRIANGLES, 0, count / 6);
    };
    return (camera, state, time) => {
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
        gl.uniform1f(uniforms.uHunt, state?.hunt ? 1 : 0);
        draw(staticBuffer, station.length);
        const objects = [];
        for (const p of state?.world ?? []) figure(objects, p);
        for (const q of state?.bodies ?? []) {
            box(objects, q.x, 0.03, q.z, 0.48, 0.19, 0.91, rgb(q.color), 0.57);
            box(objects, q.x - 0.31, 0.04, q.z - 0.39, 0.33, 0.16, 0.34, color('#bfbba3'), 0.57);
        }
        if (state?.monster) creature(objects, state.monster, time);
        if (objects.length) {
            gl.bindBuffer(gl.ARRAY_BUFFER, dynamicBuffer);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(objects), gl.DYNAMIC_DRAW);
            draw(dynamicBuffer, objects.length);
        }
    };
}
