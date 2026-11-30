// Society between and within settlements: war and peace, alliances, conquest
// and tribute; the choices rulers make (some of them questionable); and the
// festivals each people invents for itself.
//
// Nothing is scripted. Every decision is weighed from the ideals and
// temperament of whoever holds power — a faction's creed and its leader, or,
// where no faction rules, the shared mood of the settlement's adults — and
// from what is happening to them: hunger, losses, smoke, grudges.
import { DAY, ADULT_AGE } from './constants.js';
import { random as R, clamp, hypot } from './rng.js';
import { dist } from './factions.js';

const AXES = ['progress', 'community', 'faith', 'wander'];
const pairKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

const FEAST_KINDS = {
  harvest: { names: ['Feast', 'Harvest', 'Gathering'], icon: '🌾', what: 'the fields gave plenty' },
  lights: { names: ['Night of Lights', 'Lantern Night', 'Vigil'], icon: '🏮', what: 'the unseen are honoured' },
  remembrance: { names: ['Remembrance', 'Day of Ashes', 'Quiet Day'], icon: '🕯️', what: 'the lost are remembered' },
  founding: { names: ['Founding Day', 'First Fire', 'Hearth Day'], icon: '🔥', what: 'the settlement was born' },
  victory: { names: ['Victory Games', 'Day of Banners', 'Triumph'], icon: '🎺', what: 'an enemy was beaten' },
  peace: { names: ['Peace Day', 'Day of Open Hands', 'Truce Feast'], icon: '🕊️', what: 'a war was ended' },
  stars: { names: ['Star-watch', 'Sky Night', 'Long Look'], icon: '✨', what: 'the sky is watched' },
  wonder: { names: ['Day of Wonder', 'Bright Day', 'Insight Fair'], icon: '💡', what: 'a great discovery was made' },
};

export class Society {
  constructor(sim, data) {
    this.sim = sim;
    this.wars = data?.wars || [];             // {id, a, b, started, ended, losses:{}, battles, cause, wins:{}}
    this.alliances = data?.alliances || [];   // {a, b, since}
    this.treaties = data?.treaties || {};     // pairKey -> peace until
    this.nextId = data?.nextId || 1;
    this.timers = { rel: R() * 600, pol: R() * 600, fest: R() * 300 };
  }
  serialize() { return { wars: this.wars.slice(-60), alliances: this.alliances, treaties: this.treaties, nextId: this.nextId }; }

  // ------------------------------------------------------------ helpers
  members(s) { return this.sim.members.get(s.id) || []; }
  adults(s) { return this.members(s).filter((a) => a.isAdult && !a.visitor); }

  // who decides for a settlement, and what they are like
  character(s) {
    const sim = this.sim;
    const f = sim.factions.get(s.factionId);
    if (f && f.alive) {
      const l = sim.agentById.get(f.leaderId);
      return { ideals: f.creed.ideals, stance: f.creed.stance, aggression: l ? l.genes.aggression : 0.5, empathy: l ? l.genes.empathy : 0.5, who: `the ${f.name}`, faction: f, leader: l };
    }
    const ad = this.adults(s);
    const n = Math.max(1, ad.length);
    const ideals = { progress: 0, community: 0, faith: 0, wander: 0 };
    let ag = 0, em = 0;
    for (const a of ad) { for (const k of AXES) ideals[k] += a.ideals[k] / n; ag += a.genes.aggression / n; em += a.genes.empathy / n; }
    const temper = em - ag + ideals.community * 0.25;
    const stance = temper > 0.08 ? 'benevolent' : temper < -0.08 ? 'predatory' : 'neutral';
    return { ideals, stance, aggression: ag || 0.5, empathy: em || 0.5, who: `the council of ${s.name}`, faction: null, leader: null };
  }
  warlike(c) { return ({ predatory: 1, zealous: 0.75, neutral: 0.3, benevolent: 0.06 }[c.stance] ?? 0.3) * (0.5 + c.aggression); }

  activeWars() { return this.wars.filter((w) => !w.ended); }
  warBetween(a, b) { return this.wars.find((w) => !w.ended && ((w.a === a && w.b === b) || (w.a === b && w.b === a))); }
  warsOf(sid) { return this.wars.filter((w) => !w.ended && (w.a === sid || w.b === sid)); }
  allied(a, b) { return this.alliances.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a)); }
  enemyOf(w, sid) { return w.a === sid ? w.b : w.a; }

  update(dt) {
    const t = this.timers;
    t.rel -= dt; t.pol -= dt; t.fest -= dt;
    if (t.rel <= 0) { t.rel = DAY * 0.2; this.relations(); }
    if (t.pol <= 0) { t.pol = DAY * 0.25; for (const s of this.sim.settlements.slice()) this.policies(s); }
    if (t.fest <= 0) { t.fest = 120; for (const s of this.sim.settlements) this.festivals(s); }
  }

  // ------------------------------------------------------------ war & peace
  relations() {
    const sim = this.sim;
    const ss = sim.settlements;
    // grudges grow between large neighbours competing for the same land
    for (let i = 0; i < ss.length; i++) for (let j = i + 1; j < ss.length; j++) {
      const a = ss[i], b = ss[j];
      const d = hypot(a.x - b.x, a.y - b.y);
      if (d < 26 && this.members(a).length > 25 && this.members(b).length > 25) sim.factions.addTension(a.id, b.id, 0.04);
    }
    // ongoing wars
    for (const w of this.activeWars()) {
      const A = sim.settlementById.get(w.a), B = sim.settlementById.get(w.b);
      if (!A || !B || !this.members(A).length || !this.members(B).length) { this.endWar(w, 'faded away'); continue; }
      if (sim.time >= (w.nextBattle || 0)) this.battle(w, A, B);
    }
    // new wars and alliances
    for (let i = 0; i < ss.length; i++) for (let j = i + 1; j < ss.length; j++) {
      const a = ss[i], b = ss[j];
      if (this.warBetween(a.id, b.id)) continue;
      if (a.landmass !== b.landmass && sim.sailLevel < 1) continue;
      const ma = this.members(a).length, mb = this.members(b).length;
      if (ma < 6 || mb < 6) continue;
      const ca = this.character(a), cb = this.character(b);
      if (ca.faction && cb.faction && ca.faction === cb.faction) {
        if (!this.allied(a.id, b.id)) this.ally(a, b, `both follow the ${ca.faction.name}`);
        continue;
      }
      const tension = sim.factions.getTension(a.id, b.id);
      const gap = dist(ca.ideals, cb.ideals);
      const peaceUntil = this.treaties[pairKey(a.id, b.id)] || 0;
      const allied = this.allied(a.id, b.id);
      const hawk = Math.max(this.warlike(ca), this.warlike(cb));
      if (!allied && sim.time > peaceUntil) {
        const p = clamp((tension - 1.2) * 0.12 + gap * 0.06, 0, 0.35) * hawk * sim.fx.conflict;
        if (R() < p) {
          const attacker = this.warlike(ca) * ma >= this.warlike(cb) * mb ? a : b;
          const cause = tension > 2.5 ? 'old grudges boiled over' : gap > 1 ? 'their beliefs could not be reconciled' : 'both hungered for the same land';
          this.declare(attacker, attacker === a ? b : a, cause);
          continue;
        }
      }
      if (!allied && tension < 0.4 && gap < 0.55 && ca.stance !== 'predatory' && cb.stance !== 'predatory' && R() < 0.06) this.ally(a, b, 'they share the same hopes');
    }
    // alliances fray when beliefs drift apart
    this.alliances = this.alliances.filter((x) => {
      const a = sim.settlementById.get(x.a), b = sim.settlementById.get(x.b);
      if (!a || !b) return false;
      if (dist(this.character(a).ideals, this.character(b).ideals) > 1.1 && R() < 0.1) { sim.log(`💔 The alliance between ${a.name} and ${b.name} fell apart.`, 'war'); return false; }
      return true;
    });
  }

  ally(a, b, why) {
    this.alliances.push({ a: a.id, b: b.id, since: this.sim.time });
    this.sim.log(`🤝 ${a.name} and ${b.name} swore an alliance — ${why}.`, 'war');
  }

  declare(att, def, cause) {
    const sim = this.sim;
    const w = { id: this.nextId++, a: att.id, b: def.id, started: sim.time, losses: { [att.id]: 0, [def.id]: 0 }, wins: { [att.id]: 0, [def.id]: 0 }, battles: 0, cause, nextBattle: sim.time + DAY * (0.3 + R() * 0.4), streak: 0, lastWinner: 0 };
    this.wars.push(w);
    const ca = this.character(att);
    sim.log(`⚔️ War! ${ca.who === `the council of ${att.name}` ? att.name : ca.who + ' of ' + att.name} declared war on ${def.name}: ${cause}.`, 'war');
    for (const a of [...this.members(att), ...this.members(def)]) a.addThought(sim, `War with ${a.settlementId === att.id ? def.name : att.name}. I am afraid.`);
    // allies answer the call
    for (const al of this.alliances) {
      const other = al.a === def.id ? al.b : al.b === def.id ? al.a : 0;
      if (!other || other === att.id || this.warBetween(other, att.id)) continue;
      const os = sim.settlementById.get(other);
      if (os) {
        this.wars.push({ id: this.nextId++, a: att.id, b: other, started: sim.time, losses: { [att.id]: 0, [other]: 0 }, wins: { [att.id]: 0, [other]: 0 }, battles: 0, cause: `${os.name} stood by its ally ${def.name}`, nextBattle: sim.time + DAY * (0.3 + R() * 0.3), streak: 0, lastWinner: 0 });
        sim.log(`🛡️ ${os.name} joined the war to defend its ally ${def.name}.`, 'war');
      }
    }
    sim.events.push({ type: 'war', a: att.id, b: def.id });
  }

  weaponTier() { const t = this.sim.lv('tools'); return t >= 5 ? 3 : t >= 3 ? 2 : t >= 1 ? 1 : 0; }

  fighters(s, n) {
    return this.adults(s).filter((a) => a.age < 55 && !a.leads && a.health > 0.4)
      .sort((x, y) => ((y.role === 'warrior') - (x.role === 'warrior')) || (y.genes.aggression + y.genes.strength) - (x.genes.aggression + x.genes.strength))
      .slice(0, n);
  }

  battle(w, A, B) {
    const sim = this.sim;
    w.nextBattle = sim.time + DAY * (1.0 + R() * 1.2);
    const att = R() < 0.6 ? A : B, def = att === A ? B : A;
    const nA = Math.min(10, 2 + Math.ceil(this.adults(att).length * 0.12)), nD = Math.min(10, 2 + Math.ceil(this.adults(def).length * 0.12));
    const fa = this.fighters(att, nA), fd = this.fighters(def, nD);
    if (!fa.length || !fd.length) return;
    // allies send help
    for (const al of this.alliances) {
      const helper = al.a === def.id ? al.b : al.b === def.id ? al.a : 0;
      const hs = helper && sim.settlementById.get(helper);
      if (hs && hs.id !== att.id) fd.push(...this.fighters(hs, 2));
    }
    // where they meet: on the defender's land, toward the attacker
    const w0 = sim.world;
    const mx = def.x + (att.x - def.x) * 0.3, my = def.y + (att.y - def.y) * 0.3;
    const fi = w0.findNearest(mx, my, 12, (k) => w0.land[k] === def.landmass && !w0.building[k]);
    const fx = fi >= 0 ? (fi % w0.size) + 0.5 : def.x + 2.5, fy = fi >= 0 ? Math.floor(fi / w0.size) + 0.5 : def.y + 2.5;
    const power = (list, home) => list.reduce((t, a) => t + a.genes.strength * 0.6 + a.genes.aggression * 0.5 + this.weaponTier() * 0.25 + (a.role === 'warrior' ? 0.3 + a.skill('fight') * 0.4 : 0) + R() * 0.5, 0) * (home ? 1.15 : 1);
    const pa = power(fa, false), pd = power(fd, true);
    const attWins = pa > pd;
    const winners = attWins ? fa : fd, losers = attWins ? fd : fa;
    const lossFrac = 0.2 + R() * 0.3, winLoss = 0.05 + R() * 0.12;
    const doom = (list, frac) => {
      let killed = 0;
      for (const a of list) if (R() < frac) { a.doomed = R() < 0.45 ? 'killed' : 'wounded'; if (a.doomed === 'killed') killed++; }
      return killed;
    };
    const lk = doom(losers, lossFrac), wk = doom(winners, winLoss);
    const sail = att.landmass !== def.landmass;
    const send = (list, side) => {
      list.forEach((a, k) => {
        const ang = (k / list.length) * Math.PI - Math.PI / 2 + (side > 0 ? 0 : Math.PI);
        a.action = { type: 'skirmish', tx: fx + Math.cos(ang) * 0.9 * side, ty: fy + Math.sin(ang) * 0.9, time: 70 + R() * 30, phase: 'move', elapsed: 0, urgent: true, sail: sail || a.settlementId !== def.id, label: `Fighting in the battle near ${def.name}`, icon: '⚔️', foeX: fx, foeY: fy };
        a.say('⚔️', 60);
      });
    };
    send(fa, 1); send(fd, -1);
    w.battles++;
    const winnerS = attWins ? att : def, loserS = attWins ? def : att;
    w.wins[winnerS.id] = (w.wins[winnerS.id] || 0) + 1;
    w.losses[loserS.id] = (w.losses[loserS.id] || 0) + lk;
    w.losses[winnerS.id] = (w.losses[winnerS.id] || 0) + wk;
    w.streak = w.lastWinner === winnerS.id ? w.streak + 1 : 1;
    w.lastWinner = winnerS.id;
    const place = sim.lang.named(`field${Math.round(fx)}-${Math.round(fy)}`, 2, 2);
    if (lk + wk > 0 || w.battles <= 1) sim.log(`🗡️ Battle of ${place}: ${winnerS.name} ${attWins ? 'overran' : 'held off'} ${loserS.name}. ${lk + wk ? `${lk + wk} will not come home.` : 'By luck, no one fell.'}`, 'war');
    // plunder
    if (attWins) for (const k of ['food', 'goods', 'ore']) { const take = def.stock[k] * 0.25; def.stock[k] -= take; att.stock[k] = (att.stock[k] || 0) + take; }
    sim.factions.addTension(A.id, B.id, 0.4);
    // conquest, or peace
    const popW = this.members(winnerS).length, popL = this.members(loserS).length;
    const cW = this.character(winnerS);
    if (w.streak >= 2 && popL < popW * 0.7 && (cW.stance === 'predatory' || cW.stance === 'zealous' || cW.aggression > 0.55) && R() < 0.6) return this.conquer(w, winnerS, loserS);
    const weary = (w.losses[w.a] + w.losses[w.b]) / Math.max(1, this.members(A).length + this.members(B).length);
    const ca = this.character(A), cb = this.character(B);
    const doves = (ca.empathy + cb.empathy) / 2 - (ca.aggression + cb.aggression) / 2;
    if (R() < clamp(0.05 + weary * 2.5 + doves * 0.6 + w.battles * 0.03, 0, 0.8)) this.endWar(w, 'peace', winnerS);
  }

  conquer(w, win, lose) {
    const sim = this.sim;
    const cW = this.character(win);
    w.ended = sim.time; w.outcome = `${win.name} conquered ${lose.name}`;
    lose.tributeTo = win.id;
    if (cW.faction) lose.factionId = cW.faction.id;
    sim.log(`🏴 ${win.name} conquered ${lose.name}. ${cW.faction ? `The ${cW.faction.name} now rule there, and` : 'From now on'} ${lose.name} must pay tribute.`, 'war');
    for (const a of this.members(lose)) { a.addThought(sim, `We are ruled by ${win.name} now.`); a.ideals.community = clamp(a.ideals.community - 0.05, -1, 1); }
    // some refuse to live under the conqueror
    const proud = this.adults(lose).filter((a) => dist(a.ideals, cW.ideals) > 1.0).slice(0, 8);
    if (proud.length >= 4) this.exile(lose, proud, `refused to bow to ${win.name}`);
    this.treaties[pairKey(win.id, lose.id)] = sim.time + DAY * 12;
    sim.events.push({ type: 'conquest', a: win.id, b: lose.id });
  }

  endWar(w, how, victor) {
    const sim = this.sim;
    w.ended = sim.time; w.outcome = how;
    const A = sim.settlementById.get(w.a), B = sim.settlementById.get(w.b);
    if (how === 'peace' && A && B) {
      this.treaties[pairKey(A.id, B.id)] = sim.time + DAY * (8 + R() * 8);
      sim.log(`🕊️ ${A.name} and ${B.name} made peace after ${w.battles} battle${w.battles === 1 ? '' : 's'}${victor ? `, ${victor.name} having the upper hand` : ''}.`, 'war');
      sim.factions.addTension(A.id, B.id, -1.5);
      for (const s of [A, B]) this.inventFestival(s, 'peace');
      if (victor) this.inventFestival(victor, 'victory');
    }
  }

  // send people away to start again elsewhere (or join someone kinder)
  exile(s, people, why) {
    const sim = this.sim;
    if (!people.length) return;
    const kind = sim.settlements.filter((o) => o !== s && this.character(o).stance === 'benevolent' && !this.warBetween(o.id, s.id))
      .sort((a, b) => hypot(a.x - s.x, a.y - s.y) - hypot(b.x - s.x, b.y - s.y))[0];
    let dest = kind, founded = false;
    if (!dest || R() < 0.4) {
      const spot = sim.findSettlementSite(s, undefined);
      if (spot >= 0 && sim.settlements.length < 14) { dest = sim.addSettlement(spot % sim.world.size, Math.floor(spot / sim.world.size)); founded = true; }
    }
    if (!dest) return;
    const group = new Set(people);
    for (const a of people) for (const cid of a.children) { const c = sim.agentById.get(cid); if (c && c.isChild && c.settlementId === s.id) group.add(c); }
    for (const a of group) if (a.factionId && sim.factions.get(a.factionId) === sim.factions.get(s.factionId)) a.factionId = 0;
    sim.relocate(group, s, dest, founded ? `Banished — building ${dest.name}` : `Banished — seeking shelter in ${dest.name}`);
    for (const a of group) a.addThought(sim, `They drove us out of ${s.name}.`);
    sim.log(`🚷 ${group.size} people were driven out of ${s.name} — they ${why}. ${founded ? `They founded ${dest.name}.` : `${dest.name} took them in.`}`, 'moral');
    sim.factions.addTension(s.id, dest.id, 0.6);
    sim.computeMembership();
  }

  // ------------------------------------------------------------ choices
  setPolicy(s, key, value, text) {
    s.policy ||= {};
    if (s.policy[key] === value) return false;
    s.policy[key] = value;
    s.policySince ||= {};
    s.policySince[key] = this.sim.time;
    if (text) this.sim.log(text, 'moral');
    return true;
  }

  policies(s) {
    const sim = this.sim;
    const mem = this.members(s);
    const pop = mem.length;
    if (pop < 6) return;
    const c = this.character(s);
    const fpc = s.stock.food / pop;
    const P = (s.policy ||= {});
    const who = c.who.charAt(0).toUpperCase() + c.who.slice(1);
    // hunger: share equally, or keep the stores for one's own
    if (fpc < 1) {
      if ((c.stance === 'predatory' || c.ideals.community < -0.3) && c.faction) this.setPolicy(s, 'food', 'hoard', `🔒 ${who} seized the stores of ${s.name}. While food is short, only their own may eat from them.`);
      else if (c.stance === 'benevolent' || c.ideals.community > 0.25) this.setPolicy(s, 'food', 'ration', `⚖️ ${who} began rationing in ${s.name}: every mouth gets an equal share.`);
    } else if (fpc > 3 && P.food) this.setPolicy(s, 'food', null, `🍞 The stores of ${s.name} are open to all again.`);
    if (P.food === 'hoard') s.hoardFaction = c.faction ? c.faction.id : 0;
    // dissent: some rulers drive out those who disagree
    if (c.faction && (c.stance === 'zealous' || c.stance === 'predatory') && sim.time - (s.lastExile || -1e9) > DAY * 3) {
      const dissent = this.adults(s).filter((a) => a.factionId !== c.faction.id && dist(a.ideals, c.faction.creed.ideals) > 1.15);
      if (dissent.length >= 3 && R() < 0.25 * (c.stance === 'zealous' ? 1.4 : 1)) {
        s.lastExile = sim.time;
        this.exile(s, dissent.slice(0, 6), c.stance === 'zealous' ? `would not accept the creed of the ${c.faction.name}` : `spoke against the ${c.faction.name}`);
      }
    }
    // war: some force everyone able to fight
    const atWar = this.warsOf(s.id).length > 0;
    if (atWar && c.aggression > 0.55 && c.empathy < 0.55) {
      if (this.setPolicy(s, 'conscript', true, `📯 ${who} forced every able adult of ${s.name} to bear arms.`)) for (const a of this.adults(s)) if (a.genes.empathy > 0.55) a.needs.purpose -= 0.2;
    } else if (!atWar && P.conscript) this.setPolicy(s, 'conscript', false, null);
    // smoke: keep the works running, or let the land breathe
    if ((s.pollution || 0) > 0.3) {
      if (c.ideals.progress > 0.25 || c.ideals.community < -0.2) this.setPolicy(s, 'industry', 'expand', `🏭 ${who} declared that the works of ${s.name} must never stop, whatever the smoke.`);
      else if (c.ideals.community > 0.25 || c.ideals.progress < -0.2 || c.stance === 'benevolent') this.setPolicy(s, 'industry', 'restrict', `🌱 ${who} slowed the works of ${s.name} to let the land breathe.`);
    }
    // forests: fell them, or plant them
    const wood = s.stock.wood / pop;
    if (wood < 0.5 && c.ideals.progress > 0.2) this.setPolicy(s, 'forest', 'clear', `🪓 ${who} ordered the old woods around ${s.name} felled for timber.`);
    else if (c.ideals.progress < -0.15 || (c.stance === 'benevolent' && c.ideals.community > 0.2)) this.setPolicy(s, 'forest', 'plant', `🌳 ${who} began planting groves around ${s.name} for the grandchildren.`);
    // loyalty bought with stories
    if (c.faction && (c.stance === 'zealous' || c.ideals.community < -0.3) && sim.time - (s.lastPropaganda || -1e9) > DAY * 4) {
      const fol = mem.filter((a) => a.factionId === c.faction.id);
      const loyal = fol.reduce((t, a) => t + a.loyalty, 0) / Math.max(1, fol.length);
      if (fol.length >= 4 && loyal < 0.45) {
        s.lastPropaganda = sim.time;
        for (const a of fol) a.loyalty = Math.min(1, a.loyalty + 0.2);
        for (const a of mem) if (a.factionId !== c.faction.id) for (const k of AXES) a.ideals[k] += (c.faction.creed.ideals[k] - a.ideals[k]) * 0.05;
        sim.log(`📢 The ${c.faction.name} filled ${s.name} with stories of their own greatness. Doubters fell quiet.`, 'moral');
      }
    }
    // tribute flows to conquerors
    if (s.tributeTo) {
      const lord = sim.settlementById.get(s.tributeTo);
      if (!lord || (sim.factions.get(lord.factionId)?.id !== s.factionId && R() < 0.15)) {
        if (lord) sim.log(`✊ ${s.name} threw off the rule of ${lord.name} and stopped paying tribute.`, 'war');
        s.tributeTo = 0;
      } else for (const k of ['food', 'goods', 'ore']) { const t = s.stock[k] * 0.06; s.stock[k] -= t; lord.stock[k] = (lord.stock[k] || 0) + t; }
    }
  }

  // ------------------------------------------------------------ festivals
  inventFestival(s, kind) {
    const sim = this.sim;
    if (!sim.lv('society') || this.members(s).length < 8) return;
    s.festivals ||= [];
    if (s.festivals.length >= 4 || s.festivals.some((f) => f.kind === kind)) return;
    const K = FEAST_KINDS[kind];
    const word = sim.lang.named(`feast-${s.id}-${kind}`, 2, 2);
    const base = K.names[Math.floor(R() * K.names.length)];
    const f = { kind, name: `${base} of ${word}`, season: sim.season, tod: 0.62 + R() * 0.12, created: sim.time, held: 0, icon: K.icon };
    s.festivals.push(f);
    sim.log(`${K.icon} ${s.name} will now hold the ${f.name} every year, in the season when ${K.what}.`, 'festival');
  }

  festivals(s) {
    const sim = this.sim;
    if (!sim.lv('society')) return;
    const pop = this.members(s).length;
    // new traditions arise from what people live through
    if (pop >= 8) {
      const perCap = s.stock.food / pop;
      if (sim.season === 2 && perCap > 6) this.inventFestival(s, 'harvest');
      if (this.character(s).ideals.faith > 0.3 && R() < 0.01) this.inventFestival(s, 'lights');
      if (sim.lv('sky') >= 1 && R() < 0.004) this.inventFestival(s, 'stars');
      if (sim.time - s.founded > DAY * 40 && R() < 0.003) this.inventFestival(s, 'founding');
      const lastDisc = sim.knowledge.discoveries[sim.knowledge.discoveries.length - 1];
      if (lastDisc && sim.time - lastDisc.t < 600 && R() < 0.05) this.inventFestival(s, 'wonder');
      if ((sim.stats.deaths || 0) > 20 && R() < 0.003) this.inventFestival(s, 'remembrance');
    }
    // is one happening now?
    const now = (s.festivals || []).find((f) => f.season === sim.season && sim.tod >= f.tod && sim.tod < f.tod + 0.12);
    if (now && !this.warsOf(s.id).length) {
      if (s.activeFestival !== now.name) {
        s.activeFestival = now.name;
        now.held++;
        if (now.held === 1 || now.held % 10 === 0) sim.log(`${now.icon} ${s.name} celebrated the ${now.name}${now.held > 1 ? ` for the ${now.held}th time` : ' for the first time'}.`, 'festival');
      }
    } else s.activeFestival = null;
  }
  festivalOf(s) { return s.activeFestival ? (s.festivals || []).find((f) => f.name === s.activeFestival) : null; }
}

export { ADULT_AGE };
