// Inner monologue built from the agent's own life: needs, people they love and
// lost, their ideals, their faction, and what their people have discovered.
// Nothing here refers to any real-world history.
import { ADULT_AGE } from './constants.js';
import { random } from './rng.js';
import { DOMAINS } from './knowledge.js';

const P = (arr) => arr[Math.floor(random() * arr.length)];

const PROGRESS = [
  'There must be an easier way to do this.', 'What if we tried it the other way round?', 'The others laugh, but my idea will work.',
  'Everything we know was once unknown.', 'I keep turning the problem over like a pebble.', 'Tomorrow could be so different from today.',
];
const TRADITION = [
  'We did well enough before all these new ideas.', 'The elders knew what they were doing.', 'Not every new thing is a good thing.',
  'Our customs are the roots that hold us up.', 'Why change what works?',
];
const FAITH = [
  'Something watches over us. I can feel it.', 'The sea breathes. It must be alive.', 'Every star could be one of the dead, looking down.',
  'I left a gift at the old stone. Just in case.', 'There is a reason for everything, even if we cannot see it.',
];
const REASON = [
  'Why does the sun always rise on the same side?', 'The tide comes and goes. There must be a cause.', 'If I drop two stones, which lands first?',
  'I want to understand how things work, not just that they do.', 'Every question has an answer somewhere.',
];
const WANDER = [
  'What lies beyond the horizon?', 'I keep looking at the sea and wondering.', 'I want to walk until the land ends, then keep going.',
  'Somewhere out there is a place no one has seen.', 'The far islands look like sleeping giants.',
];
const STAY = ['This land gives us everything.', 'Why would anyone want to leave?', 'Home is here.'];
const COMMUNITY = ['We survive together, or not at all.', 'I should help the others.', 'Everyone matters, even the smallest child.'];
const SELF = ['One day they will all know my name.', 'I could do this better on my own.', 'I worked hardest. I deserve the most.'];
const CRUEL = ['The weak slow us down.', 'If they will not give it, we will take it.', 'Fear keeps people in line.'];
const KIND = ['Who is hungry today? I can spare something.', 'A kind word costs nothing.', 'I hope the sick ones are resting.'];

const ROLE_LINES = {
  forager: ['The red berries are the sweetest.', 'My basket is heavy today. Good.', 'Those bushes are nearly picked clean.'],
  hunter: ['Quiet... the beast is close.', 'A good hunt feeds everyone.', 'The tracks lead into the trees.'],
  fisher: ['The fish are gathering near the rocks.', 'Patience. The sea gives if you wait.'],
  farmer: ['Rain will be good for the crops.', 'The soil is rich here.', 'Harvest soon. I can almost taste it.'],
  laborer: ['One more load and I can rest.', 'This stone will be someone\'s home.', 'My arms ache, but the pile grows.'],
  builder: ['One more beam and it will stand.', 'A strong home keeps a family safe.', 'I can see it finished in my mind.'],
  scholar: ['If I could just understand why...', 'Every answer brings two new questions.', 'I think I am close to something.'],
  maker: ['A good tool is half the work.', 'Shape, test, shape again.', 'This one is my finest yet.'],
  healer: ['This root eases fevers. I must remember it.', 'No one dies today, not if I can help it.'],
  explorer: ['New land! I must tell the others.', 'The map in my head grows every day.', 'Further. Just a little further.'],
  voyager: ['From up there, our whole world fits behind my thumb.', 'I dream of other skies.'],
};

export function thinkThought(a, sim) {
  const n = a.needs;
  const opts = [];
  const add = (w, text) => { if (text && w > 0) opts.push([w, text]); };
  const name = (id) => sim.agentById.get(id)?.name;

  if (n.food < 0.35) add(5, P(['My stomach growls.', 'I need to eat soon.', 'So hungry I can barely think.']));
  if (n.water < 0.35) add(5, P(['My throat is dry.', 'Water. I need water.']));
  if (n.warmth < 0.4) add(5, P(['The cold bites at my fingers.', 'I cannot stop shivering.', sim.fx.unlock.has('campfire') ? 'I need to get near a fire.' : 'If only the warmth of the sun could be kept...']));
  if (n.energy < 0.3) add(3, P(['I am so tired.', 'My eyes keep closing.']));
  if (n.social < 0.3) add(3, P(['I feel lonely.', 'I wish someone would talk to me.']));
  if (a.health < 0.5) add(4, P(['I do not feel well.', 'Everything aches.', 'Is this the end for me?']));
  if (a.sick > 0) add(4, 'This fever will not break.');
  if (n.food > 0.85 && n.warmth > 0.8) add(1, P(['A full belly and warmth. Life is good.', 'Today was a good day.']));

  if (a.partnerId) {
    const p = name(a.partnerId);
    if (p) add(2, P([`I feel at home whenever ${p} is near.`, `${p} made me laugh today.`, `I should bring ${p} something nice.`]));
  } else if (a.age >= ADULT_AGE && a.age < 40) add(2, P(['I wonder if I will ever find someone.', 'I want a family of my own.']));
  if (a.children.length) {
    const kid = sim.agentById.get(a.children[a.children.length - 1]);
    if (kid && kid.age < ADULT_AGE) add(2, P([`Little ${kid.name} is growing so fast.`, `${kid.name} asked me why the sky is blue. I did not know.`, `I hope ${kid.name} has an easier life than mine.`]));
  }
  if (a.pregnant > 0) add(4, P(['The baby kicked today!', 'Soon there will be a new life with us.']));
  if (a.griefFor && sim.time < a.griefUntil) add(5, P([`I still think of ${a.griefFor}...`, `${a.griefFor} should be here to see this.`, `Why did ${a.griefFor} have to go?`]));
  const fids = Object.keys(a.friends);
  if (fids.length) { const f = name(+P(fids)); if (f) add(1, P([`${f} is a good friend.`, `I should visit ${f} later.`])); }
  if (a.age < ADULT_AGE) add(4, P(['When I grow up I want to be just like the others.', 'Chase me!', 'Why is the sea salty?', 'I found a shiny stone!', 'Tell me a story!']));
  if (a.age > a.lifespan * 0.8) add(3, P(['My bones are old, but my memories are young.', 'I have seen so much change.', 'I am ready, whenever the end comes.']));

  const id = a.ideals, g = a.genes;
  if (id.progress > 0.2) add(id.progress * 3, P(PROGRESS));
  if (id.progress < -0.2) add(-id.progress * 3, P(TRADITION));
  if (id.faith > 0.2) add(id.faith * 2.5, P(FAITH));
  if (id.faith < -0.2) add(-id.faith * 2.5, P(REASON));
  if (id.wander > 0.2) add(id.wander * 2.5, P(WANDER));
  if (id.wander < -0.3) add(-id.wander * 1.5, P(STAY));
  if (id.community > 0.3) add(id.community * 1.5, P(COMMUNITY));
  if (id.community < -0.3) add(-id.community * 1.5, P(SELF));
  if (g.aggression > 0.6 && g.empathy < 0.45) add(1.5, P(CRUEL));
  if (g.empathy > 0.6) add(1.2, P(KIND));

  // faction life
  const f = sim.factions.of(a);
  if (f) {
    if (a.leads === f.id) add(3, P([`They listen when I speak. ${f.members} now walk with me.`, `“${P(f.creed.tenets)}” I must make them understand.`, 'Leading is heavier than I imagined.']));
    else {
      const l = sim.agentById.get(f.leaderId);
      add(2.5 * a.loyalty, P([`“${P(f.creed.tenets)}” ${l ? l.name + ' is right.' : ''}`, `The ${f.name} are my people.`, l ? `I would follow ${l.name} anywhere.` : 'We carry on.']));
      if (a.loyalty < 0.25) add(2, `I am not sure the ${f.name} are right any more.`);
    }
  } else {
    const strong = sim.factions.active().sort((x, y) => y.members - x.members)[0];
    if (strong && strong.members > 3) add(1.2, P([`Everyone talks about the ${strong.name}.`, `${strong.leaderName} speaks well, but should I trust them?`, `The ${strong.name} frighten me a little.`]));
  }
  const home = sim.settlementOf(a);
  if (home && home.raidedAt && sim.time - home.raidedAt < 3600 * 4) add(4, P(['They came and took our food. We will remember.', 'I barely slept, listening for raiders.']));

  if (home) {
    const wars = sim.society.warsOf(home.id);
    if (wars.length) {
      const foe = sim.settlementById.get(sim.society.enemyOf(wars[0], home.id));
      add(3, P([`Will this war with ${foe?.name || 'them'} ever end?`, `They say ${foe?.name || 'the enemy'} will come at night.`, a.role === 'warrior' ? 'My spear arm is ready.' : 'I hope my family is spared.']));
    }
    if (home.activeFestival) add(4, P([`The ${home.activeFestival}! Music everywhere.`, 'Dancing until my legs ache.', 'Everyone looks so happy tonight.']));
    if ((home.pollution || 0) > 0.35) add(2.5, P(['The air tastes of smoke.', 'The works never sleep, and neither does my cough.', 'I remember when the sky here was blue.']));
    if (home.policy?.food === 'hoard' && a.factionId !== home.hoardFaction) add(3.5, P(['They eat while we go hungry.', 'The stores are locked to people like me.']));
    if (home.policy?.food === 'ration') add(1.5, 'An equal share for everyone. Small, but fair.');
    if (home.tributeTo) add(2, P(['Half of what we make goes to our conquerors.', 'One day we will be free again.']));
  }
  ROLE_LINES.warrior ||= ['Shield up, eyes open.', 'I train so others need not fight.'];
  ROLE_LINES.miner ||= ['The deeper we dig, the warmer it gets.', 'Something glitters in this rock.'];
  ROLE_LINES.herder ||= ['The little one was born this morning.', 'They know my voice now.'];
  const rl = ROLE_LINES[a.role];
  if (rl) add(2, P(rl));
  if (a.lifeGoal) add(1.5, `My dream: ${a.lifeGoal.text.toLowerCase()}.`);

  // a maverick's head is always somewhere further on
  if (a.maverick) {
    const K = sim.knowledge.levels, far = [];
    for (const [d, D] of Object.entries(DOMAINS)) { const L = K[d] + 1 + Math.floor(random() * 3); if (D.levels[L]) far.push(D.levels[L].gloss); }
    if (far.length) add(6, P([`I dream of ${P(far)}. They will say it is impossible.`, `Imagine it: ${P(far)}. I can almost see how.`, `If only I had the tools, I would start on ${P(far)} tonight.`]));
    add(3, P(['They laugh now. They will not laugh later.', 'Sleep is a waste of a good idea.', 'Ten failures just means ten things that do not work.', 'Why ask permission from people who cannot see?', 'Everything they call impossible is only unfinished.', 'I need more hands, more time, more everything.']));
  }

  // what their people have figured out
  const last = sim.knowledge.discoveries[sim.knowledge.discoveries.length - 1];
  if (last && sim.time - last.t < 3600 * 6) add(2.5, P([`${last.name}! Who could have imagined ${last.gloss}?`, `Since ${last.by || 'someone'} worked out ${last.gloss}, everything feels different.`]));
  if (a.interest && a.age >= ADULT_AGE) add(1.2, P([`I cannot stop wondering about ${DOMAINS[a.interest].label.toLowerCase()}.`, `There is more to learn about ${DOMAINS[a.interest].label.toLowerCase()}, I am sure of it.`]));
  if (sim.space.colonies > 0) add(1, P(['Somewhere out there, our cousins look up at a different sky.', 'I wonder what the colonists are doing tonight.']));

  let tot = 0;
  for (const o of opts) tot += o[0];
  let r = random() * tot;
  for (const o of opts) { r -= o[0]; if (r <= 0) return o[1]; }
  return opts.length ? opts[0][1] : '...';
}
