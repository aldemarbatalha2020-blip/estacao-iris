// Positions are fractions of the safe play area and therefore survive rotation and resolution changes.
export const HUD_KEY = 'iris.hud.v1';
export const HUD_DEFAULTS = Object.freeze({
    joystick: Object.freeze({ x: .12, y: .73, size: 100, opacity: 100 }),
    run: Object.freeze({ x: .70, y: .79, size: 100, opacity: 100 }),
    crouch: Object.freeze({ x: .81, y: .79, size: 100, opacity: 100 }),
    jump: Object.freeze({ x: .92, y: .79, size: 100, opacity: 100 }),
    interact: Object.freeze({ x: .87, y: .60, size: 100, opacity: 100 })
});
const labels = { joystick: 'Direcional', run: 'Correr', crouch: 'Agachar', jump: 'Pular', interact: 'Interagir' };
const dimensions = { joystick: [102, 102], run: [62, 50], crouch: [70, 50], jump: [62, 50], interact: [116, 46] };
const bound = (n, min, max) => Math.min(max, Math.max(min, n));
const number = (value, fallback, min, max) => Number.isFinite(value) ? bound(value, min, max) : fallback;

export function normalizeLayout(layout) {
    return Object.fromEntries(Object.entries(HUD_DEFAULTS).map(([id, base]) => {
        const item = layout?.[id];
        return [id, {
            x: number(item?.x, base.x, 0, 1),
            y: number(item?.y, base.y, 0, 1),
            size: number(item?.size, base.size, 85, 145),
            opacity: number(item?.opacity, base.opacity, 35, 100)
        }];
    }));
}

export function createHudLayout({ game, dialog, safe, stage, size, opacity, onSaved }) {
    const byId = id => document.getElementById(id);
    const cloneDefaults = () => normalizeLayout(null);
    const ids = Object.keys(HUD_DEFAULTS);
    const ghost = new Map();
    let saved = null, draft = null, selected = 'joystick', drag = null;
    try {
        const parsed = JSON.parse(localStorage.getItem(HUD_KEY));
        if (parsed && typeof parsed === 'object') saved = normalizeLayout(parsed);
    } catch { /* layout padrão em navegadores que bloqueiem o armazenamento */ }

    function dimensionsFor(id, item, width, height) {
        const factor = Math.min(1, height / 360, width / 560) * item.size / 100;
        return dimensions[id].map(initial => Math.max(44, initial * factor));
    }

    function place(target, id, item, bounds, width, height, originX, originY, scale = 1) {
        const [w, h] = dimensionsFor(id, item, width, height).map(d => d * scale);
        const x = bounds.left - originX + bound(item.x * bounds.width, w / 2, Math.max(w / 2, bounds.width - w / 2));
        const y = bounds.top - originY + bound(item.y * bounds.height, h / 2, Math.max(h / 2, bounds.height - h / 2));
        target.style.setProperty('--hud-x', x + 'px');
        target.style.setProperty('--hud-y', y + 'px');
        target.style.setProperty('--hud-w', w + 'px');
        target.style.setProperty('--hud-h', h + 'px');
        target.style.setProperty('--hud-alpha', item.opacity / 100);
    }

    function apply() {
        const bounds = safe.getBoundingClientRect();
        const { clientWidth: w, clientHeight: h } = game;
        for (const id of ids) {
            const el = byId(id);
            el.toggleAttribute('data-hud-custom', Boolean(saved));
            if (saved && bounds.width && bounds.height) place(el, id, saved[id], bounds, w, h, 0, 0);
        }
    }

    function paint() {
        if (!dialog.open) return;
        const layout = draft ?? HUD_DEFAULTS;
        const bounds = stage.getBoundingClientRect();
        const w = game.clientWidth, h = game.clientHeight;
        if (!(bounds.width && bounds.height && w && h)) return;
        const scale = Math.min(bounds.width / w, bounds.height / h);
        const paper = { width: w * scale, height: h * scale,
            left: bounds.left + (bounds.width - w * scale) / 2,
            top: bounds.top + (bounds.height - h * scale) / 2 };
        for (const id of ids) {
            const el = ghost.get(id);
            el.setAttribute('aria-pressed', String(id === selected));
            place(el, id, layout[id], paper, w, h, bounds.left, bounds.top, scale);
        }
        size.value = layout[selected].size;
        opacity.value = layout[selected].opacity;
        byId('hud-size-value').textContent = size.value + '%';
        byId('hud-opacity-value').textContent = opacity.value + '%';
        byId('hud-selection').textContent = labels[selected];
        return paper;
    }

    function point(e, paper) {
        return { x: (e.clientX - paper.left) / paper.width, y: (e.clientY - paper.top) / paper.height };
    }
    for (const id of ids) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'hud-editor-control';
        el.textContent = labels[id];
        if (id === 'joystick') el.classList.add('hud-editor-stick');
        stage.append(el);
        ghost.set(id, el);
        el.addEventListener('click', () => { selected = id; paint(); });
        el.addEventListener('pointerdown', e => {
            if (drag || e.button !== 0) return;
            selected = id;
            const paper = paint();
            if (!paper) return;
            el.focus({ preventScroll: true });
            el.setPointerCapture(e.pointerId);
            drag = { id: e.pointerId, at: point(e, paper), start: { ...(draft ?? HUD_DEFAULTS)[id] } };
        });
        el.addEventListener('pointermove', e => {
            if (e.pointerId !== drag?.id) return;
            const paper = paint();
            if (!paper) return;
            const next = point(e, paper);
            if (Math.abs(next.x - drag.at.x) + Math.abs(next.y - drag.at.y) < .008) return;
            draft ??= cloneDefaults();
            draft[id].x = bound(drag.start.x + next.x - drag.at.x, 0, 1);
            draft[id].y = bound(drag.start.y + next.y - drag.at.y, 0, 1);
            paint();
        });
        for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
            el.addEventListener(event, e => { if (e.pointerId === drag?.id) drag = null; });
        }
        el.addEventListener('keydown', e => {
            const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
            if (!move) return;
            e.preventDefault();
            draft ??= cloneDefaults();
            const step = e.shiftKey ? .06 : .02;
            draft[id].x = bound(draft[id].x + move[0] * step, 0, 1);
            draft[id].y = bound(draft[id].y + move[1] * step, 0, 1);
            selected = id;
            paint();
        });
    }

    for (const [field, input] of [['size', size], ['opacity', opacity]]) {
        input.addEventListener('input', () => {
            draft ??= cloneDefaults();
            draft[selected][field] = Number(input.value);
            paint();
        });
    }
    for (const opener of document.querySelectorAll('[data-open-hud-editor]')) {
        opener.addEventListener('click', () => {
            if (dialog.open) return;
            draft = saved ? normalizeLayout(saved) : null;
            selected = 'joystick';
            dialog.showModal();
            paint();
        });
    }
    byId('hud-left-hand').addEventListener('click', () => {
        draft = cloneDefaults();
        for (const item of Object.values(draft)) item.x = 1 - item.x;
        paint();
    });
    byId('hud-reset').addEventListener('click', () => { draft = null; paint(); });
    byId('hud-cancel').addEventListener('click', () => dialog.close());
    byId('hud-save').addEventListener('click', () => {
        saved = draft ? normalizeLayout(draft) : null;
        let persistent = true;
        try {
            if (saved) localStorage.setItem(HUD_KEY, JSON.stringify(saved));
            else localStorage.removeItem(HUD_KEY);
        } catch { persistent = false; }
        apply();
        dialog.close();
        onSaved(persistent ? 'HUD salvo neste aparelho.' : 'HUD aplicado nesta sessão. O aparelho não permitiu salvar.');
    });
    dialog.addEventListener('close', () => { drag = null; });
    const rotation = matchMedia('(orientation: portrait)');
    rotation.addEventListener('change', () => { if (rotation.matches && dialog.open) dialog.close(); });
    const observer = new ResizeObserver(() => { apply(); paint(); });
    observer.observe(game);
    observer.observe(safe);
    apply();
}
