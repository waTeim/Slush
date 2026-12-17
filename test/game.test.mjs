import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { session } from './headless.mjs';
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

test('resizing a frozen round repaints both canvases without advancing play', () => {
  const paints = [];
  const game = session((layer, width) => paints.push([layer, width]));
  game.begin(42);
  game.frame(100);
  game.frame(150);
  game.round.people[0].points = 123;
  function check(screen) {
    const before = [game.round.time, game.clock, game.round.people[0].points];
    paints.length = 0;
    for (const width of [720, 540]) {
      game.resize(width, 600);
      assert.deepEqual(paints.splice(0), [['world', width], ['snow', width]]);
      assert.equal(game.screen, screen);
      assert.deepEqual([game.round.time, game.clock, game.round.people[0].points], before);
    }
  }
  game.press('Escape');
  check('paused');
  game.press('Escape');
  game.press('Tab');
  check('map');
  game.press('Tab');
  game.round.time = sim.DURATION;
  game.frame(200);
  check('end');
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

test('Space and the Ultra button switch once, pause safely and reset each round', () => {
  const game = session();
  game.begin(127, ['KeyW', 'Space']);
  const p = game.round.people[0];
  assert.equal(p.armed, false);
  p.ultras = 2;
  game.press('Space', true);
  game.frame(100);
  game.frame(150);
  assert.equal(p.ultras, 2);
  assert.ok(game.round.balls.some(s => s.owner === p && !s.power));
  game.release('Space');
  game.press('Space');
  game.press('Space', true);
  assert.equal(p.armed, true);
  game.press('Escape');
  game.click('reserve');
  game.press('Space');
  game.frame(200);
  assert.equal(p.armed, true);
  assert.equal(p.ultras, 2);
  game.press('Escape');
  game.click('reserve');
  assert.equal(p.armed, false);
  game.click('reserve');
  for (let t = 250; t <= 750; t += 50) game.frame(t);
  assert.equal(p.ultrasFired, 1);
  game.click('reserve');
  for (let t = 800; t <= 1500; t += 50) game.frame(t);
  assert.equal(p.ultras, 1);
  assert.equal(p.ultrasFired, 1);
  game.begin(128);
  assert.equal(game.round.people[0].ultras, 0);
  assert.equal(game.round.people[0].armed, false);
});

test('a lamp buys three seconds of consecutive Blizzard shots, with normal fire on depletion', () => {
  const game = session();
  game.begin(42);
  const { people: [p], world } = game.round;
  p.lamps = sim.lampCapacity(p);
  const gift = world.find(o => o.k === 9);
  gift.x = p.x;
  gift.z = p.z;
  game.frame(100);
  game.frame(120);
  assert.equal(p.ultras, 9);
  assert.equal(p.lamps, 0);
  assert.equal(p.armed, false);
  const launches = [];
  game.round.sound = kind => {
    if (kind === 'ultra' || kind === 'toss') launches.push(kind);
  };
  game.press('Space');
  for (let t = 170; t <= 3120; t += 50) game.frame(t);
  assert.deepEqual(launches, Array(9).fill('ultra'));
  assert.equal(p.ultras, 0);
  assert.equal(p.armed, false);
  for (let t = 3170; t <= 3520; t += 50) game.frame(t);
  assert.equal(launches[9], 'toss');
});
