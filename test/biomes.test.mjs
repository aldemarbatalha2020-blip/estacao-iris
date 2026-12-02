import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { levels } from '../public/levels.mjs';
import { biomes, openToSky } from '../public/biomes.mjs';
import { buildStation, VERTEX_STRIDE, graphicsPresets } from '../public/view.mjs';

test('os onze mapas têm geometrias, identidades e cenários únicos', () => {
    const meshes = [];
    for (const level of levels) {
        assert.ok(biomes[level.biome], level.name);
        const mesh = buildStation(level);
        assert.ok(mesh.length > 10000 && mesh.length % (3 * VERTEX_STRIDE) === 0, level.name);
        assert.ok(mesh.every(Number.isFinite), level.name);
        meshes.push(createHash('sha256').update(Buffer.from(mesh.buffer)).digest('hex'));
    }
    assert.equal(new Set(meshes).size, 11);
    assert.equal(new Set(levels.map(l => l.biome)).size, 11);
    assert.ok(openToSky(biomes.forest, 'Clareira'));
    assert.ok(!openToSky(biomes.forest, 'Cabana'));
    assert.ok(openToSky(biomes.airfield, 'Pista'));
    assert.ok(!openToSky(biomes.hospital, 'Enfermaria'));
});

test('perfis econômicos reduzem resolução e detalhe geométrico',()=>{
    assert.ok(graphicsPresets.economy.scale < graphicsPresets.balanced.scale);
    assert.ok(graphicsPresets.economy.segments < graphicsPresets.high.segments);
    assert.ok(graphicsPresets.high.effects > graphicsPresets.economy.effects);
});
