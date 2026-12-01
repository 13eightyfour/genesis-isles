// Run one species headless:  node tools/species-run.js <species> [days] [seed]
import { Simulation } from '../js/sim/sim.js';
import { DAY } from '../js/sim/constants.js';
import { DOMAIN_IDS } from '../js/sim/knowledge.js';
import { SPECIES } from '../js/sim/species.js';

const id = process.argv[2], days = +(process.argv[3] || 60), seed = +(process.argv[4] || 777);
const sim = Simulation.newGame(seed, {});
const old = sim.species;
sim.species = { id, ...SPECIES[id], ...JSON.parse(process.env.OVR || '{}') };
for (const a of sim.agents) a.lifespan *= sim.species.life / old.life;
const t0 = Date.now();
while (sim.day < days && !sim.extinct) { sim.step(2); sim.events.length = 0; }
const lv = DOMAIN_IDS.map((d) => d.slice(0, 2) + sim.knowledge.levels[d]).join(' ');
const disc = sim.knowledge.discoveries.slice(0, 6).map((d) => d.domain || d.d || '').join(',');
console.log(`${id.padEnd(9)} d${sim.day} pop ${String(sim.agents.length).padStart(3)} peak ${sim.stats.peak} known ${sim.knowledge.known} [${lv}] setl ${sim.settlements.length} fac ${sim.factions.active().length} wars ${sim.society?.wars?.length ?? '-'} ${sim.extinct ? 'EXTINCT' : ''} deaths ${JSON.stringify(sim.stats.causes)} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
