// Run the browser scripts together so input, aiming and physics use the real game loop.
// Keep the DOM and painting stubs here, outside the shipped game.
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';

const source = name => readFileSync(new URL('../src/play/' + name + '.js', import.meta.url), 'utf8');
const startSession = compileFunction(`
  'use strict';
  const window = {}, Image = class {}, devicePixelRatio = 1;
  let innerWidth = 1280, innerHeight = 720;
  const matchMedia = () => ({ matches: false }), requestAnimationFrame = noop;
  const events = new Map();
  const addEventListener = (event, fn) => events.set(event, fn);

  ${source('physics')}
  ${source('render')}
  terrain = noop;
  drawScene = () => paint('world', arena.width);
  flakes = () => paint('snow', snow.width);
  drawMap = noop;
  ${source('game')}
  hud = noop;
  muted = true;

  return {
    get round() { return g; },
    get screen() { return state; },
    get clock() { return clock; },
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
    resize(width, height) {
      innerWidth = width;
      innerHeight = height;
      events.get('resize')();
    }
  };
`, ['document', 'Math', 'noop', 'paint']);

const noop = () => {};
export function session(paint = noop) {
  const elements = new Map();
  const element = () => ({
    addEventListener: noop, getContext: () => ({ setTransform: noop }),
    dataset: {}, classList: { toggle: noop }, firstElementChild: { style: {} },
    focus: noop, blur: noop
  });
  return startSession({
    createElement: element, addEventListener: noop, activeElement: element(), querySelector: element,
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    }
  }, Object.create(Math), noop, paint);
}
