// Run the simulation without graphics to check pacing:
//   node tools/headless.js [days] [seed] [dt] [wanderers:0|1]
import { Simulation } from '../js/sim/sim.js';
import { DAY } from '../js/sim/constants.js';
import { DOMAIN_IDS } from '../js/sim/knowledge.js';

const days = +(process.argv[2] || 60), seed = +(process.argv[3] || 12345), dt = +(process.argv[4] || 4);
const sim = Simulation.newGame(seed, { wanderers: process.argv[5] === '1' });
const t0 = Date.now();
let lastLog = 0, lastDay = -1;
const every = Math.max(1, Math.floor(days / 40));
while (sim.day < days && !sim.extinct) {
  sim.step(dt);
  sim.events.length = 0;
  if (sim.day !== lastDay && sim.day % every === 0) {
    lastDay = sim.day;
    const s = sim.settlements[0];
    const lv = DOMAIN_IDS.map((d) => d.slice(0, 2) + sim.knowledge.levels[d]).join(' ');
    console.log(`d${sim.day} y${sim.year} pop ${sim.agents.length} tier ${sim.era} known ${sim.knowledge.known} kp/d ${sim.kpRate.toFixed(0)} [${lv}] food ${s.stock.food.toFixed(0)} wood ${s.stock.wood.toFixed(0)} st ${s.stock.stone.toFixed(0)} bld ${sim.buildings.filter((b) => b.built).length}/${sim.buildings.length} setl ${sim.settlements.length} fac ${sim.factions.active().map((f) => f.members + f.creed.stance[0]).join(',')} space ${sim.space.population}`);
  }
  for (; lastLog < sim.chronicle.length; lastLog++) {
    const c = sim.chronicle[lastLog];
    if (['era', 'milestone', 'space', 'faction', 'conflict', 'war', 'moral', 'festival'].includes(c.type) || /🪦|🏛️|🔥 .* pyre|🌊 .* adrift|🦅|🌳 .* beneath|🪨/.test(c.text) || (c.type === 'explore' && /settlers/.test(c.text))) console.log(`   [d${Math.floor(c.t / DAY)}] ${c.text}`);
  }
}
console.log('deaths', sim.stats.causes, 'births', sim.stats.births, 'maxGen', sim.stats.maxGeneration, 'raids', sim.stats.raids, 'schisms', sim.stats.schisms);
console.log('elapsed', ((Date.now() - t0) / 1000).toFixed(1) + 's');
console.log('save size', (JSON.stringify(sim.serialize()).length / 1024).toFixed(0) + 'KB');
