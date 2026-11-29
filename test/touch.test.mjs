import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { createTouchControls, stickVector } from '../public/touch.mjs';

test('direcional usa zona morta, intensidade analógica e limite diagonal', () => {
    assert.deepEqual(stickVector(2, 2, 40), { side: 0, forward: 0, x: 0, y: 0 });
    assert.ok(stickVector(0, -23, 40).forward > 0 && stickVector(0, -23, 40).forward < 1);
    const diagonal = stickVector(140, -140, 40);
    assert.ok(Math.abs(Math.hypot(diagonal.side, diagonal.forward) - 1) < 0.000001);
    assert.equal(stickVector(10, 40, 0).side, 0);
});

class Control extends EventTarget {
    style = {};
    classList = { toggle() {} };
    attrs = {};
    getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; }
    setPointerCapture() {}
    setAttribute(name, value) { this.attrs[name] = value; }
    closest() { return this.editable ? this : null; }
}

function emit(node, type, fields = {}) {
    const e = Object.assign(new Event(type, { cancelable: true }), fields);
    node.dispatchEvent(e);
    return e.defaultPrevented;
}

test('segurar Correr não abre menu, preserva os campos e libera o comando ao soltar', async t => {
    const modes = new Map();
    const globals = {
        Element: Control,
        matchMedia: query => {
            if (!modes.has(query)) modes.set(query, Object.assign(new EventTarget(), { matches: query.includes('coarse') }));
            return modes.get(query);
        },
        document: { fullscreenEnabled: false }, screen: {}, window: { getSelection: () => ({ removeAllRanges() {} }) },
    };
    for (const [key, value] of Object.entries(globals)) {
        const previous = Object.getOwnPropertyDescriptor(globalThis, key);
        Object.defineProperty(globalThis, key, { value, configurable: true });
        t.after(() => { if (previous) Object.defineProperty(globalThis, key, previous); else delete globalThis[key]; });
    }
    const game = new Control(), joystick = new Control(), knob = new Control(), run = new Control();
    const touch = createTouchControls({ game, joystick, knob, run, fullscreen: new Control(), rotateHelp: new Control(), canMove: () => true });
    emit(joystick, 'pointerdown', { pointerId: 3, clientX: 50, clientY: 8 });
    assert.equal(touch.axis.forward, 1);
    assert.equal(emit(run, 'pointerdown', { pointerId: 4 }), true);
    assert.equal(touch.sprint, true);
    assert.equal(emit(game, 'contextmenu'), true);
    assert.equal(emit(game, 'selectstart'), true);
    game.editable = true;
    assert.equal(emit(game, 'contextmenu'), false);
    game.editable = false;
    await wait(240);
    emit(run, 'pointerup', { pointerId: 4 });
    assert.equal(touch.sprint, false);
    assert.equal(touch.axis.forward, 1);
    emit(joystick, 'pointercancel', { pointerId: 3 });
    assert.equal(touch.axis.forward, 0);
    emit(run, 'pointerdown', { pointerId: 5 });
    emit(run, 'pointerup', { pointerId: 5 });
    assert.equal(touch.sprint, true);
    const portrait = modes.get('(orientation: portrait)');
    portrait.matches = true;
    emit(portrait, 'change');
    assert.equal(touch.needsRotation, true);
    assert.equal(touch.sprint, false);
});
