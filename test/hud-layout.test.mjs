import test from 'node:test';
import assert from 'node:assert/strict';
import { HUD_DEFAULTS, normalizeLayout } from '../public/hud-layout.mjs';

test('HUD restaura controles ausentes e limita valores fora da tela', () => {
    const layout = normalizeLayout({ joystick: { x: 3, y: -1, opacity: 5, size: 300 }, jump: { size: '50', opacity: 88 } });
    assert.deepEqual(layout.joystick, { x: 1, y: 0, size: 145, opacity: 35 });
    assert.deepEqual(layout.crouch, HUD_DEFAULTS.crouch);
    assert.equal(layout.jump.size, 100);
    assert.equal(layout.jump.opacity, 88);
    layout.crouch.x = 0;
    assert.equal(HUD_DEFAULTS.crouch.x, .81);
    assert.deepEqual(normalizeLayout(null), HUD_DEFAULTS);
});
