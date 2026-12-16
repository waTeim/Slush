import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { bundle } from '../scripts/build.mjs';
import sim from '../src/play/physics.js';

test('the offline page embeds the same scripts and artwork as the development page', () => {
  const page = bundle();
  const read = path => readFileSync(new URL('../' + path, import.meta.url));
  const dev = read('index.html').toString();
  assert.doesNotMatch(page, /<(?:script|img|link)\b[^>]*\b(?:src|href)="(?!data:)/);
  for (const [, path] of dev.matchAll(/src="(src\/play\/[^"]+\.png)"/g)) {
    assert.ok(page.includes(read(path).toString('base64')), path);
  }
  for (const [, path] of dev.matchAll(/<script src="([^"]+)"/g)) {
    const code = read(path).toString();
    new Script(code, { filename: path });
    assert.ok(page.includes(code), path);
  }
  assert.ok(page.includes(read('src/play/game.css').toString()));
  for (const [, code] of page.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    new Script(code, { filename: 'Slush-EXE.html' });
  }
});

test('growing makes acceleration and steering slower, especially on ice', () => {
  const game = sim.newRound();
  const player = game.people[0];
  const initialTurn = sim.turnRate(player, false);
  const initialSpeed = sim.accelerate(0, player.mass, 1 / 90);
  sim.grow(game, player, 3);
  assert.ok(sim.turnRate(player, false) < initialTurn);
  assert.ok(sim.turnRate(player, true) < sim.turnRate(player, false));
  assert.ok(sim.accelerate(0, player.mass, 1 / 90) < initialSpeed);
});

test('a timed round completes with finite positions and sleigh passes', t => {
  let seed = 42;
  t.mock.method(Math, 'random', () => (seed = seed * 16807 % 2147483647) / 2147483647);
  const game = sim.newRound();
  const input = { x: 0, z: 1, turn: 0, brake: false };
  for (let tick = 0; tick < sim.DURATION * 90; tick++) {
    sim.step(game, 1 / 90, input);
    if (tick % 90 === 0) {
      for (const player of game.people) {
        assert.ok([player.x, player.y, player.z, player.mass].every(Number.isFinite));
      }
    }
  }
  assert.ok(Math.abs(game.time - sim.DURATION) < 1e-7);
  assert.ok(game.number > 0);
});
