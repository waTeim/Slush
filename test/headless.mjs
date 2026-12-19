// Run the browser scripts together so input, aiming and physics use the real game loop.
// Keep the DOM and painting stubs here, outside the shipped game.
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';

const source = name => readFileSync(new URL('../src/play/' + name + '.js', import.meta.url), 'utf8');
const startSession = compileFunction(`
  'use strict';
  const window = { AudioContext, ...device }, Image = class {}, devicePixelRatio = 1;
  let innerWidth = 1280, innerHeight = 720;
  const matchMedia = query => ({ matches: !!device && query.includes('coarse') }), requestAnimationFrame = noop;
  const events = new Map();
  const addEventListener = (event, fn) => events.set(event, fn);

  ${source('physics')}
  ${source('render')}
  terrain = noop;
  drawScene = () => paint('world', arena.width);
  flakes = () => paint('snow', snow.width);
  drawMap = noop;
  ${source('announcer')}
  ${source('voice')}
  ${source('tilt')}
  ${source('swipe')}
  ${source('game')}
  hud = () => { crownHud(localBody(g)); callHud(); };
  muted = !AudioContext;

  return {
    get round() { return g; },
    get screen() { return state; },
    get clock() { return clock; },
    get controls() { return control(); },
    element: id => document.getElementById(id),
    framing() {
      const p = g.people[0];
      camera(g);
      const crown = pose(p.x, p.y + headY(p) + scaleOf(p), p.z);
      return { diameter: 2 * radius(p) * cam.k, crown: crown.y, back: cam.back, far: cam.far };
    },
    frame: animate,
    begin(seed, held = []) {
      Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      clock = 0;
      begin(false);
      for (const key of held) this.press(key);
    },
    press(code, repeat = false) { events.get('keydown')({ code, repeat, preventDefault: noop }); },
    release(code) { events.get('keyup')({ code }); },
    click(id) { document.getElementById(id).onclick(); },
    tapDash() { document.getElementById('dash').onpointerdown({ preventDefault: noop }); },
    rightClick() { arena.onpointerdown({ button: 2, pointerType: 'mouse', preventDefault: noop }); },
    point(x, y) {
      arena.onpointermove({ pointerType: 'mouse', movementY: 1, clientX: x, clientY: y });
    },
    touch(type, x, y, id = 1) {
      arena.setPointerCapture = noop;
      arena['on' + type]({ type, pointerType: 'touch', pointerId: id, button: 0, clientX: x, clientY: y });
    },
    pullStickBack() {
      stick.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 });
      stick.setPointerCapture = noop;
      stick.onpointerdown({ pointerId: 1, clientX: 50, clientY: 96 });
    },
    resize(width, height) {
      innerWidth = width;
      innerHeight = height;
      events.get('resize')();
    }
  };
`, ['document', 'Math', 'noop', 'paint', 'AudioContext', 'device']);

const noop = () => {};
export function session(paint = noop, AudioContext, device) {
  const elements = new Map();
  const element = () => ({
    addEventListener: noop, getContext: () => ({ setTransform: noop }),
    dataset: {}, style: { setProperty: noop }, classList: { add: noop, toggle: noop }, firstElementChild: { style: {} },
    focus: noop, blur: noop, setAttribute: noop, after: noop, parentElement: { before: noop }
  });
  return startSession({
    createElement: element, addEventListener: noop, activeElement: element(), querySelector: element,
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    }
  }, Object.create(Math), noop, paint, AudioContext, device);
}
