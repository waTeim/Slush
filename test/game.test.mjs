import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { session } from './headless.mjs';
import { bundle } from '../scripts/build.mjs';
import sim from '../src/play/physics.js';

test('release defaults, page labels and hosted asset versions match the chart', () => {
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
  const label = 'V' + version;
  for (const page of [hosted, source('index.html')]) {
    assert.ok(page.match(/<title>([^<]+)<\/title>/)[1].includes(label));
    assert.ok(page.includes('<div class="kicker"><i></i> ' + label + ' <b>'));
  }
  assert.ok(hosted.match(/property="og:title" content="([^"]+)"/)[1].includes(label));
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

test('automatic crown counts down on the match clock, respects pause and resets on restart', () => {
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
  assert.equal(game.element('crown').hidden, false);
  assert.equal(game.element('kingStatus').textContent, 'Storm in 10.0 s');
  Object.assign(p, { lamps: 3, ultras: 1, shields: 1 });
  game.press('KeyK');
  assert.equal(g.storm, null);
  game.press('Escape');
  game.frame(20000);
  assert.equal(g.storm, null);
  game.press('Escape');
  for (let t = 20000; t <= 29950; t += 50) game.frame(t);
  assert.equal(game.element('kingStatus').textContent, 'Storm in 0.1 s');
  assert.equal(g.storm, null);
  game.frame(30000);
  assert.equal(g.kings, 1);
  assert.equal(g.call.kind, 'king');
  assert.deepEqual([p.lamps, p.ultras, p.shields], [3, 1, 1]);
  assert.equal(g.storm.dropped, 1);
  assert.match(game.element('kingStatus').textContent, /0\/6 strikes/);
  game.press('Escape');
  const paused = g.time;
  game.frame(50000);
  assert.equal(g.time, paused);
  game.begin(5);
  assert.equal(game.element('crown').hidden, true);
  assert.equal(game.round.storm, null);
  assert.equal(game.round.kings, 0);
  assert.equal(game.round.people[0].kingAt, null);
});

test('a distant bot giant announces its storm without crediting the solo player', () => {
  const game = session();
  game.begin(42);
  const g = game.round;
  g.people.length = 4;
  g.world = [];
  g.stars = [];
  g.next = Infinity;
  for (const p of g.people) {
    const x = p.i ? 65 : -80;
    Object.assign(p, { x, z: -80, y: sim.elevation(x, -80), tx: x, tz: 85, wait: 50, cool: Infinity });
  }
  for (let t = 100; t <= 10100; t += 50) game.frame(t);
  assert.equal(game.element('crown').hidden, true);
  assert.equal(g.storm, null);
  game.frame(10150);
  assert.equal(g.storm.caster, 1);
  assert.equal(game.element('crown').hidden, false);
  assert.equal(game.element('callJP').textContent, '聖夜の王…');
  for (let t = 10200; t <= 18200; t += 50) game.frame(t);
  assert.equal(game.element('crown').hidden, true);
  g.time = sim.DURATION - 1 / 90;
  game.frame(18250);
  assert.equal(game.screen, 'end');
  assert.match(game.element('description').innerHTML, /Storms you cast 0 of 1/);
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

test('the wider chase view leaves room ahead at full size and still supports manual zoom', () => {
  const game = session();
  game.begin(41);
  const g = game.round, p = g.people[0];
  assert.ok(Math.abs(game.framing().back - 26.26) < 1e-6);
  p.mass = 5;
  p.speed = sim.CRUISE;
  sim.follow(g, 1);
  for (const [width, height] of [[1280, 720], [390, 844], [844, 390]]) {
    game.resize(width, height);
    assert.ok(game.framing().crown > height / 2);
  }
  const normal = game.framing().diameter;
  game.press('Equal');
  assert.ok(game.framing().diameter > normal);
  game.press('Minus');
  game.press('Minus');
  assert.ok(game.framing().diameter < normal);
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
      const { diameter, crown, back, far } = game.framing();
      assert.ok(diameter > (previous.get(width) || 0));
      assert.ok(diameter < width * .36 && crown > height * .2);
      assert.ok(far - back >= 97, 'terrain must reach the farthest scenery');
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
  const voices = [], thunder = [], bells = [];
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
          if (this.output.output.output === output) {
            assert.equal(this.output.gain.value, 1);
            bells.push(this);
            return;
          }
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
  p.kingAt = g.time + 1 / 90;
  game.frame(1875);
  assert.equal(g.call.kind, 'king');
  assert.equal(game.element('callJP').textContent, '聖夜の王…');
  assert.equal(game.element('callEN').textContent, 'The King of the Holy Night…');
  assert.equal(voices.length, 4);
  assert.notEqual(voices.at(-1).buffer, shout.buffer);
  assert.equal(bells.length, 1);
  const rms = (buffer, start, end) => {
    const samples = buffer.getChannelData(0).slice(start * buffer.sampleRate, end * buffer.sampleRate);
    return Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
  };
  const swell = bells[0].buffer;
  assert.ok(swell.getChannelData(0).every(x => Number.isFinite(x) && Math.abs(x) <= 1));
  assert.ok(rms(swell, 0, .6) > .005);
  assert.ok(rms(swell, 1, 1.5) > 1.5 * rms(swell, 0, .6));
  assert.ok(rms(swell, 2.1, 2.5) > 2 * rms(swell, 1, 1.5));
  assert.ok(rms(swell, 2.9, 3) < .001);
  for (let t = 1900; t <= 2900; t += 50) game.frame(t);
  assert.equal(g.storm.strikes, 1);
  assert.equal(game.element('callJP').textContent, '聖夜の王…');
  for (let t = 2950; t <= 3200; t += 50) game.frame(t);
  assert.equal(game.element('callJP').textContent, '降臨！');
  assert.equal(game.element('callEN').textContent, 'Descends!');
  assert.equal(voices.length, 4);
  assert.equal(thunder.length, 1);
  const clip = thunder[0].buffer, pcm = clip.getChannelData(0);
  assert.ok(pcm.every(x => Number.isFinite(x) && Math.abs(x) <= 1));
  assert.ok(rms(clip, 0, .08) > .15, 'sharp initial crack');
  assert.ok(rms(clip, 1.2, 1.8) > .03, 'rumble lasts into the next bolt');
  assert.ok(rms(clip, 2.35, 2.4) < .01, 'tail fades to silence');
  game.press('Escape');
  assert.ok(thunder[0].stopped);
  assert.ok(bells[0].stopped);
  game.click('voiceTest');
  assert.equal(voices.length, 5);
  assert.equal(voices.at(-1).buffer, shout.buffer);
  voices.at(-1).onended();
  game.press('Escape');
  for (let t = 3250; t <= 10000; t += 50) game.frame(t);
  assert.equal(g.storm, null);
  assert.equal(thunder.length, 6);
  assert.ok(thunder.every(source => source.buffer === clip));
  assert.ok(thunder.at(-1).playbackRate.value < thunder[0].playbackRate.value);
  assert.ok(new Set(thunder.map(source => source.playbackRate.value)).size > 1);
  assert.equal(bells.length, 1);
  g.sound('king');
  assert.equal(bells[1].buffer, swell);
  game.press('KeyM');
  assert.ok(bells[1].stopped);
  assert.ok(thunder.at(-1).stopped);
  g.sound('king');
  assert.equal(bells.length, 2);
  g.sound('lightning', 0);
  assert.equal(thunder.length, 6);
});

// Simulate only the phone APIs. Permission, filtering, the round clock and
// actual movement use the same scripts as the hosted and offline games.
function phone(overrides = {}) {
  let now = 100;
  const listeners = new Set();
  const screen = { orientation: { angle: 0 } };
  const game = session(undefined, undefined, {
    screen, isSecureContext: true, DeviceOrientationEvent: {},
    performance: { now: () => now },
    addEventListener(type, fn) { assert.equal(type, 'deviceorientation'); listeners.add(fn); },
    removeEventListener(type, fn) { assert.equal(type, 'deviceorientation'); listeners.delete(fn); },
    ...overrides
  });
  const sample = (beta, gamma) => listeners.forEach(fn => fn({ beta, gamma }));
  function advance(ms) {
    const end = now + ms;
    while (now < end) {
      now = Math.min(end, now + 20);
      game.frame(now);
    }
  }
  return { game, listeners, screen, sample, advance };
}

test('pinching adjusts follow distance, respects both zoom limits and survives pauses and new rounds', () => {
  const {game} = phone();
  game.click('useSwipe');
  game.click('roam');
  const start = game.framing().back;
  const checkZoom = expected => assert.ok(Math.abs(start / game.framing().back - expected) < 1e-6);
  game.touch('pointerdown', 100, 300);
  game.touch('pointerdown', 160, 380, 2); // 100 px diagonal
  game.touch('pointermove', 161, 381, 2);
  checkZoom(1);
  game.touch('pointermove', 148, 364, 2);
  checkZoom(.8);
  game.touch('pointermove', 112, 316, 2);
  checkZoom(.69);
  game.touch('pointermove', 220, 460, 2);
  checkZoom(1.4);
  game.touch('pointermove', 145, 360);
  checkZoom(1.25);
  game.touch('pointerup', 145, 360);
  game.touch('pointermove', 100, 630, 2);
  game.touch('pointerup', 100, 630, 2);
  assert.equal(game.controls.turn, 0);
  assert.equal(game.controls.brake, false);
  assert.equal(game.controls.z, 0);
  game.click('break');
  game.click('continue');
  checkZoom(1.25);
  game.click('break');
  game.click('home');
  game.click('start');
  checkZoom(1.25);
});

test('pinching preserves Swipe cruise and ignores leftover touches and cancelled gestures', () => {
  const {game} = phone();
  game.click('useSwipe');
  game.click('roam');
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    game.touch('pointerdown', 70, 500);
    game.touch('pointerup', 70, 440);
    game.touch('pointerdown', 100, 300);
    game.touch('pointermove', 115, 300);
    game.touch('pointerdown', 215, 300, 2);
    game.touch('pointermove', 225, 300, 2);
    const back = game.framing().back;
    game.touch('pointerdown', 150, 400, 3);
    game.touch('pointermove', 150, 500, 3);
    game.touch('pointerup', 150, 500, 3);
    game.touch(end, 225, 300, 2);
    game.touch('pointermove', 125, 480);
    game.touch('pointerup', 125, 480);
    assert.equal(game.framing().back, back);
    assert.equal(game.controls.turn, 0);
    assert.equal(game.controls.z, 1);
    assert.equal(game.controls.brake, false);
    game.touch('pointerdown', 40, 410);
    game.touch('pointerup', 40, 410);
    assert.equal(game.controls.z, 0);
  }
});

test('pinch works alongside Tilt and Stick and resets touch tracking on rotation', () => {
  for (const mode of ['Tilt', 'Stick']) {
    const {game, sample, advance} = phone();
    game.click('use' + mode);
    game.click('roam');
    sample(32, 0);
    advance(260);
    if (mode === 'Tilt') {
      sample(18, 22);
      advance(250);
      assert.ok(game.controls.turn > .4);
    } else game.pullStickBack();
    const previous = game.controls;
    game.touch('pointerdown', 60, 410, 4);
    assert.deepEqual(game.controls, previous);
    game.touch('pointerdown', 240, 410, 5);
    const back = game.framing().back;
    game.touch('pointermove', 110, 410, 4);
    assert.ok(game.framing().back > back);
    assert.deepEqual(game.controls, previous);
    game.resize(844, 390);
    const rotated = game.framing().back;
    game.touch('pointermove', 40, 410, 4);
    game.touch('pointerup', 40, 410, 4);
    game.touch('pointerup', 240, 410, 5);
    assert.equal(game.framing().back, rotated);
    game.touch('pointerdown', 300, 210);
    game.touch('pointerdown', 420, 210, 2);
    game.touch('pointermove', 510, 210, 2);
    assert.ok(game.framing().back < rotated);
  }
});

test('pinching a seven-headed giant changes framing while keeping the hats in view', () => {
  const {game} = phone();
  game.click('useSwipe');
  game.click('roam');
  game.resize(390, 844);
  const g = game.round, p = g.people[0];
  g.world = []; g.stars = [];
  for (const q of g.people) Object.assign(q, {x: p.x, y: p.y, z: p.z, mass: 5});
  sim.step(g, 1 / 90, { x: 0, z: 0 });
  assert.equal(p.crew.length, 7);
  const normal = game.framing().diameter;
  game.touch('pointerdown', 100, 320);
  game.touch('pointerdown', 220, 320, 2);
  game.touch('pointermove', 170, 320, 2);
  assert.ok(game.framing().diameter < normal);
  game.touch('pointermove', 330, 320, 2);
  assert.ok(game.framing().diameter > normal);
  p.y += 12;
  assert.ok(game.framing().crown > 0);
});

test('Auto picks Swipe for an upright or downward-facing phone and checks again on resume', () => {
  for (const [angle, beta, gamma] of [[0, 85, 0], [90, 0, -87], [270, 0, 75], [0, 135, 12], [0, 179, 0]]) {
    const {game, screen, listeners, sample, advance} = phone();
    screen.orientation.angle = angle;
    assert.equal(game.element('useAuto').ariaPressed, 'true');
    game.click('start');
    sample(beta, gamma);
    advance(260);
    assert.equal(game.screen, 'play');
    assert.equal(game.element('swipeCue').hidden, false);
    assert.equal(game.element('stick').hidden, true);
    assert.equal(game.element('recenter').hidden, true);
    assert.equal(listeners.size, 0);
    assert.equal(game.controls.brake, false);
    assert.equal(game.controls.z, 0);
    game.click('break');
    game.click('continue');
    sample(20, 0);
    advance(260);
    assert.equal(game.element('recenter').hidden, false);
    assert.equal(listeners.size, 1);
    // A normal steering input must never switch modes on its own.
    sample(beta, gamma);
    advance(400);
    assert.equal(game.element('swipeCue').hidden, true);
    game.click('recenter');
    advance(260);
    assert.equal(game.element('swipeCue').hidden, false);
    assert.equal(listeners.size, 0);
  }
});

test('Swipe skips permission, cruises after a flick, brakes to zero and reverses only on hold', () => {
  let prompts = 0;
  const {game, advance, listeners} = phone({DeviceOrientationEvent: {
    requestPermission() { prompts++; return 'granted'; }
  }});
  game.click('useSwipe');
  game.click('roam');
  assert.equal(prompts, 0);
  assert.equal(listeners.size, 0);
  assert.equal(game.screen, 'play');
  const g = game.round, p = g.people[0];
  g.world = []; g.stars = []; g.people.length = 1; g.next = Infinity;
  // Both events land before the first frame. Start far from the centre.
  game.touch('pointerdown', 70, 550);
  game.touch('pointerup', 72, 480);
  advance(700);
  assert.ok(p.speed > 10 && p.heading === 0);
  game.touch('pointerdown', 850, 250);
  game.touch('pointerup', 850, 263);
  advance(1200);
  assert.equal(p.speed, 0);
  assert.ok(!p.reversing && !game.controls.brake);
  game.touch('pointerdown', 130, 450);
  game.touch('pointermove', 130, 506);
  advance(500);
  assert.ok(p.reversing && p.vz < 0);
  game.touch('pointerup', 130, 506);
  advance(1000);
  assert.ok(!game.controls.brake && !p.reversing && p.speed === 0);
});

test('Tilt can be selected explicitly even with an upright grip', () => {
  const {game, listeners, sample, advance} = phone();
  game.click('useTilt');
  game.click('roam');
  sample(85, 0);
  advance(260);
  assert.equal(listeners.size, 1);
  assert.equal(game.element('swipeCue').hidden, true);
  assert.equal(game.element('recenter').hidden, false);
  sample(71, 0);
  advance(200);
  assert.ok(game.controls.z > 0);
});

test('Swipe supports brief and sustained turns, tap to coast and a second thumb on the action buttons', () => {
  const {game, advance} = phone({DeviceOrientationEvent: undefined});
  game.click('useSwipe');
  game.click('start');
  const g = game.round, p = g.people[0];
  g.world = []; g.stars = []; g.people.length = 1; g.next = Infinity;
  game.touch('pointerdown', 50, 300);
  game.touch('pointerup', 130, 302);
  advance(300);
  assert.ok(p.heading > .25 && p.heading < .6);
  const heading = p.heading;
  advance(220);
  assert.ok(p.speed > 0 && p.heading === heading);
  game.touch('pointerdown', 90, 490);
  game.touch('pointermove', 92, 488);
  game.touch('pointerup', 92, 488);
  const speed = p.speed;
  advance(140);
  assert.ok(p.speed < speed && !game.controls.brake);
  game.touch('pointerdown', 900, 450);
  game.touch('pointermove', 835, 450);
  game.touch('pointerdown', 60, 200, 2);
  game.touch('pointerup', 180, 200, 2);
  assert.equal(game.controls.turn, -1);
  p.shields = 1;
  game.click('reserve');
  game.tapDash();
  advance(500);
  assert.equal(p.shieldsUsed, 1);
  assert.ok(p.heading < heading - .75);
  game.touch('pointerup', 835, 450);
  assert.equal(game.controls.turn, 0);
  assert.ok(Math.hypot(game.controls.x, game.controls.z) > 0);
});

test('Swipe clears on interrupted touches, resize, keyboard takeover and leaving play', () => {
  const {game, advance} = phone();
  game.click('useSwipe');
  game.click('roam');
  for (const interrupt of [
    () => game.touch('pointercancel', 0, 0),
    () => game.touch('lostpointercapture', 0, 0),
    () => game.resize(844, 390),
    () => { game.press('KeyW'); game.release('KeyW'); },
    () => { game.click('openMap'); game.click('continue'); },
    () => { game.click('break'); game.click('continue'); }
  ]) {
    game.touch('pointerdown', 100, 220);
    game.touch('pointermove', 170, 218);
    assert.equal(game.controls.turn, 1);
    interrupt();
    game.touch('pointerup', 170, 218);
    advance(40);
    assert.equal(game.controls.turn, 0);
    assert.equal(game.controls.z, 0);
    assert.equal(game.controls.brake, false);
  }
});

test('Tilt asks on Play, holds the clock, calibrates, coasts, turns and reverses', async () => {
  let answer;
  const {game, listeners, advance, sample} = phone({
    DeviceOrientationEvent: { requestPermission: () => new Promise(resolve => { answer = resolve; }) }
  });
  assert.equal(answer, undefined);
  game.click('useTilt');
  assert.equal(game.element('useTilt').ariaPressed, 'true');
  game.click('start');
  assert.equal(typeof answer, 'function');
  advance(4000);
  assert.equal(game.screen, 'setup');
  assert.equal(game.round.time, 0);
  assert.equal(listeners.size, 0);
  answer('granted');
  await Promise.resolve();
  assert.equal(listeners.size, 1);
  sample(34, 2);
  advance(260);
  assert.equal(game.screen, 'play');
  assert.ok(game.round.time < .1);
  assert.equal(game.element('stick').hidden, true);
  const g = game.round, p = g.people[0];
  g.world = []; g.stars = []; g.people.length = 1; g.next = Infinity;
  sample(36, 4);
  advance(160);
  assert.equal(p.speed, 0);
  assert.equal(p.heading, 0);
  sample(12, 2);
  advance(500);
  assert.ok(p.speed > 4);
  sample(12, 32);
  advance(20);
  assert.ok(game.controls.turn > 0 && game.controls.turn < .5);
  advance(300);
  assert.equal(game.controls.turn, 1);
  assert.ok(p.heading > 0);
  sample(34, 2);
  advance(350);
  const speed = p.speed;
  advance(100);
  assert.ok(p.speed < speed);
  assert.equal(game.controls.brake, false);
  sample(56, 2);
  advance(750);
  assert.ok(p.reversing);
  game.click('recenter');
  advance(300);
  assert.equal(game.controls.brake, false);
  assert.equal(game.controls.turn, 0);
  assert.equal(game.controls.z, 0);
  game.click('break');
  assert.equal(listeners.size, 0);
  const paused = g.time;
  game.click('continue');
  assert.equal(listeners.size, 1);
  advance(600);
  assert.equal(g.time, paused);
  sample(23, 0);
  advance(250);
  assert.equal(game.screen, 'play');
  assert.equal(game.controls.z, 0);
  game.click('openMap');
  assert.equal(listeners.size, 0);
  game.click('home');
  assert.equal(game.screen, 'title');
});

test('Tilt responds to small corrections and releases a hard turn promptly', () => {
  const {game, sample, advance} = phone();
  game.click('useTilt');
  game.click('roam');
  sample(35, 0);
  advance(260);
  for (const sign of [1, -1]) {
    sample(35, sign * 2);
    advance(200);
    assert.equal(game.controls.turn, 0);
    assert.equal(game.controls.z, 0);
    sample(35, sign * 6);
    advance(60);
    assert.ok(sign * game.controls.turn > .12);
    advance(240);
    assert.ok(Math.abs(game.controls.turn - sign * .25) < .01);
    sample(35, sign * 15);
    advance(300);
    assert.equal(game.controls.turn, sign);
    assert.equal(game.controls.brake, false);
    sample(35, sign * 40);
    advance(300);
    sample(35, 0);
    advance(80);
    assert.equal(game.controls.turn, 0);
    assert.equal(game.controls.brake, false);
  }
});

test('Tilt follows the visible screen and finds neutral again after rotation', () => {
  const {game, screen, sample, advance} = phone();
  game.click('roam');
  sample(0, 0);
  advance(260);
  assert.ok(game.round.free);
  // Each row tips the right and top edges down in the current orientation.
  for (const [angle, beta, gamma] of [[0,-15,20],[90,20,15],[180,15,-20],[270,-20,-15]]) {
    screen.orientation.angle = angle;
    sample(0, 0);
    advance(600);
    assert.equal(game.controls.turn, 0);
    assert.equal(game.controls.z, 0);
    sample(beta, gamma);
    advance(300);
    assert.ok(game.controls.turn > .5, 'turn right at ' + angle);
    assert.ok(Math.hypot(game.controls.x, game.controls.z) > 0);
    assert.equal(game.controls.brake, false);
    sample(-beta, -gamma);
    advance(300);
    assert.ok(game.controls.turn < -.5, 'turn left at ' + angle);
    assert.equal(game.controls.brake, true);
  }
  game.click('break');
  game.click('useStick');
  game.click('continue');
  assert.equal(game.element('stick').hidden, false);
  game.pullStickBack();
  assert.ok(game.controls.brake);
});

test('Tilt separates hard turns from braking at a raised grip and keeps the ice penalty', () => {
  const {game, sample, advance} = phone();
  game.click('roam');
  sample(45, 0);
  advance(260);
  const g = game.round, p = g.people[0];
  g.world = []; g.stars = []; g.people.length = 1; g.next = Infinity;
  sample(45, 28);
  advance(400);
  assert.equal(game.controls.turn, 1);
  assert.equal(game.controls.brake, false);
  assert.ok(p.speed > 0);
  // Run identical steering through the actual game loop on snow and lake ice.
  function turnAt(x, z, mass) {
    Object.assign(p, { x, z, mass, speed: 0, heading: 0, reversing: false, air: false });
    advance(200);
    return p.heading;
  }
  const light = turnAt(0, 0, .25), heavy = turnAt(0, 0, 5);
  const ice = turnAt(69, -54, 5);
  assert.ok(p.ice && light > heavy && heavy > ice && ice > 0);
  // Add two full-size co-drivers at the same spot, both looking straight ahead.
  for (const q of sim.newRound().people.slice(1, 3)) {
    Object.assign(q, { x: 69, z: -54, tx: 69, tz: 0, wait: 5, mass: 5 });
    g.people.push(q);
  }
  const giant = turnAt(69, -54, 5);
  assert.equal(p.crew.length, 3);
  assert.ok(p.ice && p.speed > 0 && giant > 0 && giant < ice);
  assert.equal(p.vote, 1);
  assert.ok(p.ballCharge > 0);
});

test('Tilt handles legacy landscape angles and lost sensor input', () => {
  const {game, sample, advance, listeners} = phone({screen: {}, orientation: -90});
  game.click('start');
  sample(0, 34);
  advance(260);
  sample(-18, 16);
  advance(180);
  assert.ok(game.controls.turn > .5);
  advance(2600);
  assert.equal(listeners.size, 0);
  assert.equal(game.controls.turn, 0);
  assert.equal(game.element('stick').hidden, false);
});

test('Stick always works on denial, missing sensors, bad readings or cancelled setup', async () => {
  for (const options of [
    {isSecureContext: false}, {DeviceOrientationEvent: undefined},
    {DeviceOrientationEvent: {requestPermission: async () => 'denied'}},
    {DeviceOrientationEvent: {requestPermission() { throw Error('blocked'); }}}, {}
  ]) {
    const {game, listeners, sample, advance} = phone(options);
    game.click('start');
    await Promise.resolve();
    sample(null, 0); sample(15, NaN); sample(0, 94);
    advance(2600);
    assert.equal(game.screen, 'play');
    assert.equal(listeners.size, 0);
    assert.equal(game.element('stick').hidden, false);
    game.pullStickBack();
    assert.ok(game.controls.brake);
  }
  let resolvePermission;
  const {game, listeners, advance} = phone({
    DeviceOrientationEvent: {requestPermission: () => new Promise(resolve => { resolvePermission = resolve; })}
  });
  game.click('useStick');
  game.click('roam');
  assert.equal(resolvePermission, undefined);
  game.click('break');
  game.click('useTilt');
  game.click('continue');
  assert.equal(game.screen, 'setup');
  game.click('continue'); // Use stick before the permission response arrives.
  resolvePermission('granted');
  await Promise.resolve();
  advance(100);
  assert.equal(listeners.size, 0);
  assert.equal(game.screen, 'play');
  assert.ok(game.round.free);
  assert.equal(game.element('stick').hidden, false);
});
