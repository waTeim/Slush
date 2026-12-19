import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { session } from './headless.mjs';
import { bundle } from '../scripts/build.mjs';
import sim from '../src/play/physics.js';

test('release defaults and hosted asset versions match the chart', () => {
  const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const version = source('chart/Chart.yaml').match(/^appVersion:\s*"([^"]+)"/m)[1];
  for (const [path, pattern] of [
    ['Makefile', /^TAG\s+\?=\s+(\S+)/m],
    ['local.mk.example', /^TAG\s*=\s*(\S+)/m],
    ['Dockerfile', /^ARG VERSION=(\S+)/m],
    ['server/main.go', /^var version = "([^"]+)"/m],
    ['k8s/deployment.yaml', /image: slush:(\S+)/],
    ['scripts/render.sh', /image: slush:([^|]+)/],
  ]) {
    assert.equal(source(path).match(pattern)?.[1], version, path);
  }
  const hosted = source('src/index.html');
  for (const [, asset, tag] of hosted.matchAll(/(?:src|href)="(\/play\/[^"?]+\.(?:js|css))(?:\?v=([^"]+))?"/g)) {
    assert.equal(tag, version, asset);
  }
});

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

test('K and the crown cast once, respect pause and clear on restart', () => {
  for (const trigger of [game => game.press('KeyK'), game => game.click('crown')]) {
    const game = session();
    game.begin(4);
    const g = game.round, p = g.people[0];
    g.people.length = 3;
    g.stars = [];
    g.world = [];
    g.next = Infinity;
    for (const q of g.people) Object.assign(q, { x: 0, z: 0, y: 0, mass: 5, cool: Infinity });
    game.frame(100);
    game.frame(150);
    Object.assign(p, { lamps: 3, ultras: 1, shields: 1 });
    game.press('KeyK', true);
    game.press('Escape');
    trigger(game);
    assert.equal(g.storm, null);
    assert.equal(p.lamps, 3);
    game.press('Escape');
    trigger(game);
    assert.equal(g.kings, 1);
    assert.equal(g.call.kind, 'king');
    assert.equal(p.lamps + p.ultras + p.shields, 0);
    game.frame(200); // The first frame after resume sets the clock origin.
    game.frame(250);
    assert.equal(g.storm.dropped, 1);
    game.press('Escape');
    const paused = g.time;
    game.frame(5000);
    assert.equal(g.time, paused);
    game.begin(5);
    assert.equal(game.round.storm, null);
    assert.equal(game.round.kings, 0);
    assert.equal(game.round.people[0].kingGifts, 0);
  }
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
  for (let t = 250; t <= 500; t += 50) game.frame(t);
  assert.equal(p.ultrasFired, 1);
  game.click('reserve');
  for (let t = 550; t <= 1500; t += 50) game.frame(t);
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
  assert.equal(p.ultras, 15);
  assert.equal(p.lamps, 0);
  assert.equal(p.armed, false);
  const launches = [];
  game.round.sound = kind => {
    if (kind === 'ultra' || kind === 'toss') launches.push(kind);
  };
  game.press('Space');
  for (let t = 170; t <= 3120; t += 50) game.frame(t);
  assert.deepEqual(launches, Array(15).fill('ultra'));
  assert.equal(p.ultras, 0);
  assert.equal(p.armed, false);
  for (let t = 3170; t <= 3520; t += 50) game.frame(t);
  assert.equal(launches[15], 'toss');
});

test('keyboard, mouse and touch can reverse without turning the camera around', () => {
  for (const drive of [
    game => game.press('KeyS'), game => game.press('ArrowDown'),
    game => game.point(640, 660), game => game.pullStickBack()
  ]) {
    const game = session();
    game.begin(125);
    const g = game.round, p = g.people[0];
    g.people.length = 1;
    g.world = [];
    g.stars = [];
    const start = p.z;
    drive(game);
    for (let t = 100; t <= 1100; t += 50) game.frame(t);
    assert.ok(p.reversing && p.z < start - 3 && p.vz < 0);
    assert.equal(p.speed, sim.REVERSE_SPEED);
    assert.equal(g.yaw, 0);
    assert.equal(p.heading, 0);
    assert.ok(g.tracks.length && p.mass > .24);
  }
});

test('Ultra works with shields alone on keyboard, mouse and touch', () => {
  for (const [toggle, dash] of [
    [game => game.press('Space'), game => game.press('ShiftLeft')],
    [game => game.click('reserve'), game => game.rightClick()],
    [game => game.click('reserve'), game => game.tapDash()]
  ]) {
    const game = session();
    game.begin(42);
    const g = game.round, p = g.people[0];
    const gift = g.world.find(o => o.k === 9 && o.power === 'turbo');
    gift.x = p.x;
    gift.z = p.z;
    p.lamps = sim.lampCapacity(p);
    game.frame(100);
    game.frame(120);
    assert.equal(p.shields, sim.SHIELDS_PER_LAMP);
    assert.equal(p.ultras, 0);
    assert.equal(p.armed, false);
    toggle(game);
    dash(game);
    game.frame(150);
    assert.equal(p.shieldsUsed, 1);
    assert.equal(p.shields, sim.SHIELDS_PER_LAMP - 1);
    assert.ok(p.shielded);
    game.press('Escape');
    game.frame(350);
    assert.ok(p.shielded);
    game.press('Escape');
    toggle(game);
    dash(game);
    game.frame(400);
    assert.ok(!p.armed && p.shielded);
    assert.equal(p.shieldsUsed, 1);
    for (let t = 450; t <= 800; t += 50) game.frame(t);
    assert.ok(!p.shielded && p.dash > 0);
    game.begin(43);
    assert.equal(game.round.people[0].shields, 0);
    assert.equal(game.round.people[0].shieldsUsed, 0);
  }
});

test('a full giant grows in the world and on screen with each extra head', () => {
  const game = session();
  game.begin(41);
  const g = game.round, p = g.people[0];
  g.world = []; g.stars = [];
  const views = [[1280, 720], [390, 844], [844, 390]];
  const previous = new Map();
  for (const q of g.people) {
    q.mass = 5;
    if (q.i) Object.assign(q, { x: 60, z: 20 * q.i - 70 });
  }
  for (const q of g.people.slice(1)) {
    Object.assign(q, { x: p.x, z: p.z, y: p.y });
    sim.step(g, 1 / 90, { x: 0, z: 0 });
    assert.equal(p.crew.length, q.i + 1);
    assert.ok(Math.abs(sim.scaleOf(p) - (3.85 + .8 * (q.i - 1))) < 1e-8);
    for (const [width, height] of views) {
      game.resize(width, height);
      const { diameter, crown } = game.framing();
      assert.ok(diameter > (previous.get(width) || 0));
      assert.ok(diameter < width / 2 && crown > 0);
      previous.set(width, diameter);
    }
  }
  // Even at the closest zoom a high leap should keep the upper row in frame.
  for (let i = 0; i < 5; i++) game.press('Equal');
  p.y += 12;
  for (const [width, height] of views) {
    game.resize(width, height);
    assert.ok(game.framing().crown > 0);
  }
});

test('a merge survives pause and clears on a new round', () => {
  const game = session();
  game.begin(41);
  const g = game.round, [p, q] = g.people;
  g.people.length = 2;
  g.world = [];
  Object.assign(q, { x: p.x, z: p.z, tx: 40, tz: p.z, wait: 4 });
  game.press('KeyA');
  game.frame(100);
  game.frame(150);
  assert.ok(p.crew?.[1] === q && q.host === p);
  assert.equal(p.vote, -1);
  // The initial collision turns the body partway toward the bot's goal.
  assert.ok(q.vote > 0 && q.vote <= 1);
  const heading = p.heading;
  game.press('Escape');
  const frozen = [g.time, p.x, p.z, p.crashesLeft];
  game.frame(350);
  assert.deepEqual([g.time, p.x, p.z, p.crashesLeft], frozen);
  game.press('Escape');
  game.press('KeyD');
  game.frame(400);
  game.frame(450);
  assert.ok(p.crew?.[1] === q && p.vote === 1 && p.heading > heading);
  game.begin(42);
  assert.ok(game.round.people.every(skater =>
    !skater.crew && !skater.host && !skater.grace && !skater.merges));
});

test('all three Dash controls launch a giant leap and spend only one armed shield', () => {
  for (const dash of [game => game.press('ShiftLeft'), game => game.rightClick(), game => game.tapDash()]) {
    const game = session();
    game.begin(47);
    const g = game.round, [p, q] = g.people;
    g.people.length = 2;
    g.world = [];
    Object.assign(q, { x: p.x, z: p.z, tx: 0, tz: 60, wait: 4 });
    p.shields = 2;
    game.frame(100);
    game.frame(150);
    assert.ok(p.crew?.[1] === q);
    game.press('Space');
    dash(game);
    game.frame(200);
    assert.ok(p.leaping && p.air && q.air && p.shielded && q.shielded);
    assert.equal(p.jumps, 1);
    assert.equal(q.jumps, 1);
    dash(game);
    for (let t = 250; t <= 650; t += 50) game.frame(t);
    assert.ok(p.leaping && !p.shielded && !q.shielded);
    assert.equal(p.shields, 1);
    assert.equal(p.shieldsUsed, 1);
  }
});

test('fusion, Wrecking Ball and King of Christmas play through the game mixer', () => {
  const voices = [], thunder = [];
  const param = () => ({ setValueAtTime() {}, setTargetAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect(dest) { this.output = dest; } });
  class Audio {
    state = 'running';
    currentTime = 0;
    sampleRate = 48000;
    destination = node();
    createDynamicsCompressor() {
      return { ...node(), threshold: {}, ratio: {}, knee: {}, attack: {}, release: {} };
    }
    createGain() { return { ...node(), gain: param() }; }
    createBuffer(channels, n, rate) {
      const pcm = new Float32Array(n);
      return { getChannelData: () => pcm, sampleRate: rate };
    }
    createBufferSource() {
      const output = this.destination;
      return {
        ...node(), playbackRate: { value: 1 },
        stop() { this.stopped = true; },
        start() {
          if (!this.onended) return; // Noise for impacts and throws
          assert.equal(this.output.output.gain.value, 1);
          assert.equal(this.output.output.output.output, output);
          if (this.output.gain.value === .85) thunder.push(this);
          else {
            assert.equal(this.output.gain.value, 1);
            voices.push(this);
          }
        },
      };
    }
    createBiquadFilter() { return { ...node(), frequency: param(), Q: {} }; }
    createOscillator() { return { ...node(), frequency: param(), start() {}, stop() {} }; }
  }
  const game = session(undefined, Audio);
  game.begin(41, ['KeyW']);
  assert.equal(voices.length, 1);
  voices[0].onended();
  const g = game.round, [p, q] = g.people;
  g.world = [];
  Object.assign(q, { x: p.x, z: p.z, tx: 40, tz: p.z, wait: 4 });
  game.frame(100);
  game.frame(150);
  assert.equal(g.call.kind, 'merge2');
  assert.equal(voices.length, 2);
  voices[1].onended();
  for (let t = 200; t <= 1700 && g.call.kind !== 'giant'; t += 50) game.frame(t);
  assert.equal(g.call.kind, 'giant');
  assert.equal(voices.length, 3);
  const shout = voices.at(-1);
  game.frame(1800);
  assert.equal(voices.at(-1), shout);
  const third = g.people.find(r => r !== p && !r.host && !r.crew);
  Object.assign(third, { x: p.x, y: p.y, z: p.z, grace: 0 });
  game.frame(1850);
  assert.ok(p.crew.length >= 3);
  Object.assign(p, { lamps: sim.lampCapacity(p), ultras: 1, shields: 1 });
  game.press('KeyK');
  assert.equal(g.call.kind, 'king');
  assert.equal(voices.length, 4);
  assert.notEqual(voices.at(-1).buffer, shout.buffer);
  for (let t = 1900; t <= 2900; t += 50) game.frame(t);
  assert.equal(g.storm.strikes, 1);
  assert.equal(voices.length, 4);
  assert.equal(thunder.length, 1);
  const clip = thunder[0].buffer, pcm = clip.getChannelData(0);
  assert.ok(pcm.every(x => Number.isFinite(x) && Math.abs(x) <= 1));
  const rms = (start, end) => {
    const samples = pcm.slice(start * clip.sampleRate, end * clip.sampleRate);
    return Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
  };
  assert.ok(rms(0, .08) > .15, 'sharp initial crack');
  assert.ok(rms(1.2, 1.8) > .03, 'rumble lasts into the next bolt');
  assert.ok(rms(2.35, 2.4) < .01, 'tail fades to silence');
  game.press('Escape');
  assert.ok(thunder[0].stopped);
  game.click('voiceTest');
  assert.equal(voices.length, 5);
  assert.equal(voices.at(-1).buffer, shout.buffer);
  voices.at(-1).onended();
  game.press('Escape');
  for (let t = 2950; t <= 10000; t += 50) game.frame(t);
  assert.equal(g.storm, null);
  assert.equal(thunder.length, 6);
  assert.ok(thunder.every(source => source.buffer === clip));
  assert.ok(thunder.at(-1).playbackRate.value < thunder[0].playbackRate.value);
  assert.ok(new Set(thunder.map(source => source.playbackRate.value)).size > 1);
  game.press('KeyM');
  assert.ok(thunder.at(-1).stopped);
  g.sound('lightning', 0);
  assert.equal(thunder.length, 6);
});
