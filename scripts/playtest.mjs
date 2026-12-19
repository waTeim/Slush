// Run from the repository root with node scripts/playtest.mjs [rounds per input].
// The driver uses the map's nearest pickup, with no pathfinding or obstacle avoidance.
import { session } from '../test/headless.mjs';
import sim from '../src/play/physics.js';

const count = Number(process.argv[2] ?? 20);
if (!Number.isSafeInteger(count) || count < 1) throw new Error('Expected a positive round count');
const game = session();
function steerToPickup() {
  const [p] = game.round.people;
  const next = sim.nextPickup(game.round, p);
  game.release('KeyA');
  game.release('KeyD');
  if (!next) return;
  const angle = sim.delta(Math.atan2(next.x - p.x, next.z - p.z), p.heading);
  if (Math.abs(angle) > .12) game.press(angle < 0 ? 'KeyA' : 'KeyD');
}
function match(seed, { idle, steer, spend }) {
  game.begin(seed, idle ? [] : ['KeyW']);
  const [me, ...rivals] = game.round.people;
  for (let frame = 0; frame < 9100 && game.screen === 'play'; frame++) {
    if (steer && frame % 3 === 0) steerToPickup();
    if (spend && !me.armed && (me.ultras || me.shields)) {
      game.press('Space');
      game.release('Space');
    }
    if (spend && me.armed && me.shields && !me.dash && !me.air) {
      game.press('ShiftLeft');
      game.release('ShiftLeft');
    }
    game.frame(100 + frame * 1000 / 60);
  }
  if (game.screen !== 'end') throw new Error('Round did not finish');
  const { tags, spray, snowfalls, gifts, collected } = game.round;
  return { points: me.points, storms: game.round.kings, bestRival: Math.max(...rivals.map(p => p.points)), tags, spray,
    snowfalls, lamps: me.lampsTaken, gifts: gifts + collected,
    conversions: (me.ultras + me.ultrasFired) / sim.ULTRAS_PER_LAMP + (me.shields + me.shieldsUsed) / sim.SHIELDS_PER_LAMP,
    fired: me.ultrasFired, shieldedDashes: me.shieldsUsed };
}

const inputs = { Idle: { idle: true }, W: {}, 'Route + save': { steer: true }, 'Route + spend': { steer: true, spend: true } };
const table = {};
for (const [name, input] of Object.entries(inputs)) {
  const results = Array.from({length: count}, (_, i) => match(1783 * (i + 1), input));
  const median = key => {
    const values = results.map(row => row[key]).sort((a, b) => a - b);
    return (values[Math.floor((count - 1) / 2)] + values[Math.floor(count / 2)]) / 2;
  };
  table[name] = {
    wins: results.filter(r => r.points > r.bestRival).length,
    stormRounds: results.filter(r => r.storms > 0).length,
    points: median('points'), bestRival: median('bestRival'),
    lamps: median('lamps'), gifts: median('gifts'), conversions: median('conversions'), fired: median('fired'),
    shieldedDashes: median('shieldedDashes'), directHits: median('tags'), fragments: median('spray'), showers: median('snowfalls')
  };
}
console.log(count + ' rounds per input at 1280x720 and 60 fps. Columns after stormRounds are medians.');
console.table(table);
