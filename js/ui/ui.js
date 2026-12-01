// DOM interface: top bar, civilisation panel, inspector, chronicle, modal views
// and the floating bubbles above people's heads.
import { DAY, SEASONS, ADULT_AGE } from '../sim/constants.js';
import { GENES, GENE_LABELS, IDEALS, IDEAL_LABELS, NEEDS } from '../sim/agent.js';
import { DOMAINS, DOMAIN_IDS, discoveryCost, unmetReq, HOME_STYLES } from '../sim/knowledge.js';
import { BIOME_NAMES, RES } from '../sim/world.js';
import { BUILDINGS } from '../sim/buildings.js';
import { ROLE_COLORS } from '../render/entities.js';
import { CRADLE_WORLDS, cradleWorld } from '../sim/cradle.js';
import { SPECIES, speciesFor, speciesTraits } from '../sim/species.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n) => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(0) + 'k' : n >= 1000 ? (n / 1e3).toFixed(1) + 'k' : Math.floor(n).toString();
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const NEED_ICONS = { food: '🍖', water: '💧', energy: '⚡', warmth: '🔥', social: '💬', purpose: '⭐' };
const RES_NAMES = ['', 'Tree', 'Pine', 'Palm', 'Berry bush', 'Rock', 'Ore vein'];

export function dateString(sim) {
  const t = sim.tod * 24;
  const hh = String(Math.floor(t)).padStart(2, '0'), mm = String(Math.floor((t % 1) * 60)).padStart(2, '0');
  return { year: sim.year + 1, season: SEASONS[sim.season], day: sim.day + 1, clock: `${hh}:${mm}` };
}

export class UI {
  constructor(app) {
    this.app = app;
    this.sel = null;          // {type, id|tile|star}
    this.chronFilter = 'all';
    this.bubblesOn = true;
    this.panelT = 0;
    this.lastChron = -1;
    this.bubblePool = [];
    this.labelPool = [];
    this.toasts = [];
    this.seenChron = 0;
    this.build();
  }
  get sim() { return this.app.sim; }
  get r() { return this.app.renderer; }

  build() {
    document.body.insertAdjacentHTML('beforeend', `
    <div id="topbar" class="panel">
      <div class="civ"><div id="civName"></div><div id="ageName"></div></div>
      <div class="date"><span id="dYear"></span><span id="dSeason"></span><span id="dDay"></span><span id="dClock"></span></div>
      <div class="stats"><span title="Population" id="sPop"></span><span title="Settlements" id="sSet"></span><span title="Factions" id="sFac"></span><span title="Off-world" id="sSpace"></span></div>
      <div class="pace" title="The world runs on its own. One day passes every 10 real minutes, even while this page is closed.">⏳ 1 day = 10 min</div>
    </div>
    <div id="left" class="panel side">
      <h3>Civilisation <span class="sub" id="setSel"></span></h3>
      <div id="stock" class="stock"></div>
      <h4>Insight <span class="sub" id="kpRate"></span></h4>
      <div id="domains"></div>
      <h4>Settlements</h4>
      <div id="settlements" class="list"></div>
    </div>
    <div id="right" class="panel side hidden"><button class="close" id="closeInspect">✕</button><div id="inspect"></div></div>
    <div id="chronicle" class="panel">
      <div class="tabs" id="chronTabs">${['all', 'tech', 'faction', 'society', 'life', 'conflict', 'nature', 'explore'].map((t) => `<button data-f="${t}">${{ all: 'All', tech: 'Discoveries', faction: 'Factions', society: 'Society', life: 'Life', conflict: 'War', nature: 'Nature', explore: 'Explore & Contact' }[t]}</button>`).join('')}</div>
      <div id="chronList"></div>
    </div>
    <div id="toolbar" class="panel">
      <button data-modal="knowledge">📜 Knowledge</button>
      <button data-modal="factions">📣 Factions</button>
      <button data-modal="evolution">🧬 Evolution</button>
      <button data-modal="people">👪 People</button>
      <button id="universeBtn">🌌 Star Map</button>
      <button id="colorBtn" title="Colour clothing by role or faction">👕 Roles</button>
      <button data-modal="settings">⚙️</button>
      <button data-modal="help">❓</button>
    </div>
    <div id="overlay"></div>
    <div id="toasts"></div>
    <div id="modal" class="hidden"><div class="panel modal-inner"><button class="close" id="closeModal">✕</button><div id="modalBody"></div></div></div>
    <div id="starInfo" class="panel hidden"></div>
    <div id="busy" class="hidden"><div class="panel busy-inner"><h2 id="busyTitle"></h2><p id="busyText"></p><div class="bar"><div id="busyBar"></div></div></div></div>
    `);
    $('#closeInspect').onclick = () => this.select(null);
    $('#chronTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { this.chronFilter = b.dataset.f; this.lastChron = -1; this.renderChronicle(); } });
    $('#toolbar').addEventListener('click', (e) => { const b = e.target.closest('button[data-modal]'); if (b) { if (b.dataset.modal === 'people') this.peopleView = 'list'; this.openModal(b.dataset.modal); } });
    $('#closeModal').onclick = () => this.closeModal();
    $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') this.closeModal(); });
    $('#universeBtn').onclick = () => this.toggleUniverse();
    $('#colorBtn').onclick = () => {
      const e = this.r.entities;
      e.colorMode = e.colorMode === 'role' ? 'faction' : 'role';
      $('#colorBtn').textContent = e.colorMode === 'role' ? '👕 Roles' : '🚩 Factions';
    };
    document.body.addEventListener('click', (e) => {
      const link = e.target.closest('[data-agent]');
      if (link) { const a = this.sim.agentById.get(+link.dataset.agent); if (a) { this.select({ type: 'agent', id: a.id }); this.r.focus(a.x, a.y); if (link.closest('#modal')) this.closeModal(); } }
      // families and the people list
      const fam = e.target.closest('[data-fam]');
      if (fam) { this.famId = +fam.dataset.fam; this.peopleView = 'family'; this.openModal('people'); $('#modal .modal-inner').scrollTop = 0; }
      const pv = e.target.closest('[data-people]');
      if (pv) { this.peopleView = pv.dataset.people; this.openModal('people'); }
      const ps = e.target.closest('[data-psid]');
      if (ps) { this.peopleSid = +ps.dataset.psid; this.renderModal(); }
      const sl = e.target.closest('[data-settlement]');
      if (sl) { const s = this.sim.settlementById.get(+sl.dataset.settlement); if (s) { this.r.focus(s.x + 0.5, s.y + 0.5); this.selectedSettlement = s.id; } }
      const wl = e.target.closest('[data-watch]');
      if (wl) this.app.watch(+wl.dataset.watch);
      const fl = e.target.closest('[data-follow]');
      if (fl) { const id = +fl.dataset.follow; this.r.followId = this.r.followId === id ? 0 : id; this.panelT = 0; }
    });
    this.r.on('pick', (hit) => {
      if (!hit) return this.select(null);
      if (hit.type === 'agent') this.select({ type: 'agent', id: hit.agent.id });
      else if (hit.type === 'building') this.select({ type: 'building', id: hit.building.id });
      else if (hit.type === 'tile') this.select({ type: 'tile', tile: hit.tile });
    });
    this.r.on('pickStar', (s) => this.showStar(s));
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'Escape') { this.closeModal(); this.select(null); }
      if (e.key === 'f' || e.key === 'F') { if (this.sel?.type === 'agent') this.r.followId = this.r.followId ? 0 : this.sel.id; }
      if (e.key === 'm' || e.key === 'M') this.toggleUniverse();
    });
  }

  toggleUniverse() {
    const on = this.r.mode !== 'universe';
    this.r.setMode(on ? 'universe' : 'world');
    $('#universeBtn').textContent = on ? '🏝️ World' : '🌌 Star Map';
    document.body.classList.toggle('universe', on);
    $('#starInfo').classList.add('hidden');
    if (on) this.showStar(null);
  }

  showStar(s) {
    const u = this.sim.space, el = $('#starInfo');
    el.classList.remove('hidden');
    const fx = this.sim.fx;
    let body = `<h3>The Heavens</h3><p class="dim">${u.discoveredCount ? `${u.discoveredCount} stars charted · ${u.visitedCount - 1} surveyed · ${u.colonies} colonies · ${fmt(u.population)} living off-world` : 'No one has yet tried to name the lights in the night sky. Their meaning — if they have one — is still to be worked out.'}</p>`;
    body += this.cradleHTML();
    if (fx.space > 0) {
      body += `<h4>Within reach</h4>` + u.bodies.map((b) => `<div class="row"><span>${esc(b.name)}</span><span>${b.colonized ? '🟢 ' + fmt(b.pop) : '—'}</span></div>`).join('');
      body += `<div class="row"><span>Satellites</span><span>${u.satellites}</span></div><div class="row"><span>Ships in transit</span><span>${u.ships.length}</span></div>`;
    }
    if (s) {
      body += `<h4>${esc(s.name)} <span class="sub">class ${s.cls}</span></h4>
      <div class="row"><span>Planets</span><span>${s.visited ? s.planets : '?'}</span></div>
      <div class="row"><span>Habitability</span><span>${s.visited ? Math.round(s.habitable * 100) + '%' : '?'}</span></div>
      <div class="row"><span>Status</span><span>${s.id === u.home ? 'Home' : s.colonized ? 'Colony · ' + fmt(s.pop) : s.visited ? 'Surveyed' : 'Charted'}</span></div>`;
    }
    body += `<p class="dim small">Drag to rotate · scroll to zoom · click a star</p>`;
    el.innerHTML = body;
  }

  cradleHTML() {
    const sim = this.sim, app = this.app, net = app.net, C = sim.contacts;
    const others = net.othersCount(app.own);
    const ago = net.meta?.lastTick ? Math.max(0, Math.round((Date.now() - net.meta.lastTick) / 60000)) : null;
    let status;
    if (app.mode === 'local') status = net.status === 'offline' ? '⚠️ Cannot reach the other worlds — this world is running in your browser for now' : 'Running alone in this browser';
    else status = `🌐 The Cradle lives on even when no one watches${ago !== null ? ` · last advanced ${ago} min ago` : ''} · ${others} other ${others === 1 ? 'people' : 'peoples'}`;
    const stageText = ['a pale dot of light', 'lights seen — someone is there', 'voices heard', 'met'];
    let rows = '';
    for (let j = 0; j < CRADLE_WORLDS; j++) {
      const w = cradleWorld(j);
      const k = C.known[j];
      const nb = net.worlds?.[j];
      let what;
      if (j === sim.planet) what = `<b>this world</b> · ${sim.species.name} · ${w.tempOffset >= 0 ? 'warm' : 'cool'} orbit`;
      else if (!k || !k.stage) what = sim.lv('sky') >= 3 && !nb?.civName ? 'silent and still' : stageText[0];
      else what = k.stage >= 2 ? `${stageText[k.stage]}: <b>${esc(k.theirName || '?')}</b>${k.stage >= 3 ? ` · ${speciesFor(j, nb?.worldNo || 1).name}` : ''}` : stageText[k.stage];
      const canWatch = app.mode === 'cradle' && j !== app.watching && nb?.civName && nb?.lastTick;
      const mark = j === app.own ? ' <span class="chip">yours</span>' : '';
      rows += `<div class="row"><span>${j === sim.planet ? '⭐' : k?.stage >= 3 ? '🤝' : k?.stage >= 1 ? '✨' : '•'} ${esc(j === sim.planet ? sim.lang.named('homeworld', 2, 2) : C.name(j))}${mark}</span><span>${what}${canWatch ? ` <a data-watch="${j}" title="Watch this world (as a silent observer)">👁 watch</a>` : ''}</span></div>`;
    }
    const watchingOther = app.mode === 'cradle' && app.own !== null && app.own !== undefined && app.watching !== app.own;
    return `<h4>The Cradle — our sun's ${CRADLE_WORLDS} worlds</h4><div class="small dim">${status}</div>
      ${watchingOther ? `<div class="small">You are watching someone else's world. <a data-watch="${app.own}">Return to your own</a></div>` : ''}${rows}`;
  }

  select(sel) {
    this.sel = sel;
    this.r.selectedId = sel?.type === 'agent' ? sel.id : 0;
    if (!sel || sel.type !== 'agent') this.r.followId = 0;
    $('#right').classList.toggle('hidden', !sel);
    this.panelT = 0;
  }


  // --------------------------------------------------------- per frame
  frame(dt) {
    this.panelT -= dt;
    if (this.panelT <= 0) { this.panelT = 0.25; this.renderPanels(); }
    if (this.r.mode === 'world') this.renderOverlay();
    else $('#overlay').innerHTML = '';
    this.checkToasts();
  }

  renderPanels() {
    const sim = this.sim;
    const d = dateString(sim);
    $('#civName').textContent = sim.civName + (sim.worldNo > 1 ? ` · world ${sim.worldNo}` : '');
    $('#ageName').textContent = `${sim.eraName} · ${sim.species.name} of ${sim.lang.named('homeworld', 2, 2)}`;
    $('#dYear').textContent = `Year ${d.year}`;
    $('#dSeason').textContent = d.season;
    $('#dDay').textContent = `Day ${d.day}`;
    $('#dClock').textContent = (sim.isNight ? '🌙 ' : '☀️ ') + d.clock;
    $('#sPop').textContent = `👥 ${sim.agents.length}`;
    $('#sSet').textContent = `🏘️ ${sim.settlements.length}`;
    $('#sFac').textContent = `📣 ${sim.factions.active().length}`;
    $('#sSpace').textContent = sim.space.population ? `🚀 ${fmt(sim.space.population)}` : '';
    // stock
    const s = sim.settlementById.get(this.selectedSettlement);
    const stock = { food: 0, wood: 0, stone: 0, ore: 0, goods: 0 };
    for (const x of (s ? [s] : sim.settlements)) for (const k in stock) stock[k] += x.stock[k] || 0;
    $('#setSel').textContent = s ? `· ${s.name}` : '';
    $('#stock').innerHTML = [['🍖', 'food'], ['🪵', 'wood'], ['🪨', 'stone'], ['⛏️', 'ore'], ['📦', 'goods']]
      .map(([i, k]) => `<span title="${k}">${i} ${fmt(stock[k])}</span>`).join('');
    $('#kpRate').textContent = `${fmt(sim.kpRate)}/day`;
    const K = sim.knowledge;
    $('#domains').innerHTML = DOMAIN_IDS.map((dm) => {
      const D = DOMAINS[dm], L = K.levels[dm], max = D.levels.length;
      const done = L >= max;
      const cost = done ? 1 : discoveryCost(K.known, L + 1);
      const p = done ? 1 : Math.min(1, K.insight[dm] / cost);
      const blocked = !done && unmetReq(K.levels, dm);
      const last = L > 0 ? K.discoveries.filter((x) => x.domain === dm).pop() : null;
      return `<div class="dom" title="${esc(D.label)}${last ? ' — latest: ' + esc(last.name) + ' (' + esc(last.gloss) + ')' : ''}${blocked ? '\nNeeds a deeper understanding of ' + DOMAINS[blocked].label : ''}">
        <span class="ic">${D.icon}</span><span class="lv">${L}</span>
        <div class="bar"><div style="width:${p * 100}%;background:${D.color}${blocked ? ';opacity:.45' : ''}"></div></div></div>`;
    }).join('');
    $('#settlements').innerHTML = sim.settlements.map((x) => {
      const m = (sim.members.get(x.id) || []).length;
      const f = sim.factions.get(x.factionId);
      const icons = (sim.society.warsOf(x.id).length ? '⚔️' : '') + (x.activeFestival ? '🎉' : '') + ((x.pollution || 0) > 0.3 ? '🏭' : '') + (x.tributeTo ? '⛓️' : '') + (x.policy?.food === 'hoard' ? '🔒' : '');
      return `<div class="item" data-settlement="${x.id}" title="${esc(this.settlementTip(x))}"><span>${x.capital ? '⭐ ' : ''}${esc(x.name)} ${icons}</span><span>${f ? `<i class="dot" style="background:${f.color}"></i>` : ''}👥 ${m}</span></div>`;
    }).join('');
    this.renderInspector();
    this.renderChronicle();
    if (this.r.mode === 'universe' && !$('#starInfo').classList.contains('hidden') && Math.random() < 0.1) this.showStar(null);
  }

  societyHTML() {
    const sim = this.sim, S = sim.society;
    const name = (id) => esc(sim.settlementById.get(id)?.name || 'a lost town');
    const wars = S.wars.slice().reverse().slice(0, 10);
    let h = '';
    if (wars.length) h += `<h3>Wars</h3>` + wars.map((w) => `<div class="row"><span>${w.ended ? '🕊️' : '⚔️'} ${name(w.a)} vs ${name(w.b)} <span class="dim small">— ${esc(w.cause)}</span></span><span class="small">${w.battles} battles · ${(w.losses[w.a] || 0) + (w.losses[w.b] || 0)} fallen${w.ended ? ` · ${esc(w.outcome || '')}` : ''}</span></div>`).join('');
    if (S.alliances.length) h += `<h3>Alliances</h3>` + S.alliances.map((x) => `<div class="row"><span>🤝 ${name(x.a)} & ${name(x.b)}</span><span class="small dim">since year ${Math.floor(x.since / DAY / 4) + 1}</span></div>`).join('');
    const pol = sim.settlements.filter((x) => x.policy && Object.values(x.policy).some(Boolean) || x.festivals?.length || x.rite);
    if (pol.length) h += `<h3>How each town lives</h3>` + pol.map((x) => `<div class="fcard"><b>${esc(x.name)}</b><div class="small" style="white-space:pre-line">${esc(this.settlementTip(x))}</div></div>`).join('');
    return h;
  }

  settlementTip(x) {
    const sim = this.sim, out = [];
    const P = x.policy || {};
    for (const w of sim.society.warsOf(x.id)) out.push(`At war with ${sim.settlementById.get(sim.society.enemyOf(w, x.id))?.name}`);
    if (P.food === 'hoard') out.push('Stores reserved for the rulers\' own');
    if (P.food === 'ration') out.push('Food rationed equally');
    if (P.conscript) out.push('Everyone able is forced to fight');
    if (P.industry === 'expand') out.push('Works run day and night');
    if (P.industry === 'restrict') out.push('Works slowed for the land');
    if (P.forest === 'clear') out.push('Forests being felled');
    if (P.forest === 'plant') out.push('Groves being planted');
    if (x.tributeTo) out.push(`Pays tribute to ${sim.settlementById.get(x.tributeTo)?.name}`);
    const rites = { burial: 'Buries its dead', cremation: 'Burns its dead on pyres', sea: 'Gives its dead to the sea', sky: 'Gives its dead to the sky', tree: 'Buries its dead beneath trees', cairn: 'Lays its dead under cairns' };
    if (x.rite) out.push(rites[x.rite] + (x.cemeteryLow ? ' — honoured and paupers\' grounds apart' : ''));
    if ((x.pollution || 0) > 0.05) out.push(`Smoke: ${Math.round(x.pollution * 100)}%`);
    for (const f of x.festivals || []) out.push(`Celebrates the ${f.name}`);
    return out.join('\n') || x.name;
  }

  bar(v, color, label = '') {
    return `<div class="bar small" title="${label}"><div style="width:${Math.max(0, Math.min(1, v)) * 100}%;background:${color}"></div></div>`;
  }

  agentLink(id, fallback = '—') {
    const a = this.sim.agentById.get(id);
    return a ? `<a data-agent="${a.id}">${esc(a.name)}</a>` : fallback;
  }

  renderInspector() {
    const el = $('#inspect'), sim = this.sim, sel = this.sel;
    if (!sel) return;
    if (sel.type === 'agent') {
      const a = sim.agentById.get(sel.id);
      if (!a) { el.innerHTML = `<p class="dim">They are gone.</p>`; return; }
      const f = sim.factions.of(a);
      const s = sim.settlementOf(a);
      const ac = a.action;
      const needs = NEEDS.map((k) => `<div class="need"><span>${NEED_ICONS[k]}</span>${this.bar(a.needs[k], a.needs[k] < 0.3 ? '#e05a5a' : '#6cbf5a', k)}</div>`).join('');
      const genes = GENES.map((g) => `<div class="gene"><span>${GENE_LABELS[g]}</span>${this.bar(a.genes[g], '#8e6cc9')}</div>`).join('');
      const ideals = IDEALS.map((k) => {
        const v = a.ideals[k];
        return `<div class="ideal"><span>${IDEAL_LABELS[k][0]}</span><div class="slider"><i style="left:${(v + 1) * 50}%"></i></div><span>${IDEAL_LABELS[k][1]}</span></div>`;
      }).join('');
      const skills = Object.entries(a.skills).filter(([, v]) => v > 0.05).sort((x, y) => y[1] - x[1]).slice(0, 4)
        .map(([k, v]) => `<span class="chip">${k} ${Math.round(v * 100)}</span>`).join('') || '<span class="dim">none yet</span>';
      const kin = this.kin(this.famIndex(), a.id);
      const fam = (p) => (p && p.name ? `<a data-fam="${p.id}">${p.alive ? '' : '† '}${esc(p.name)}</a>` : '');
      const friends = Object.keys(a.friends).sort((x, y) => a.friends[y] - a.friends[x]).slice(0, 5).map((id) => this.agentLink(+id, '')).filter(Boolean).join(', ') || '—';
      const goal = a.lifeGoal ? `${esc(a.lifeGoal.text)} ${a.lifeGoal.done ? '🌟' : `(${Math.round(a.goalProgress(sim) * 100)}%)`}` : '—';
      const thoughts = a.thoughts.slice(1, 5).map((t) => `<li>${esc(t.text)}</li>`).join('');
      el.innerHTML = `
        <div class="who"><div class="avatar" style="background:${a.isAdult ? hex(ROLE_COLORS[a.role] || 0xaaaaaa) : '#f7d65c'}">${a.sex === 'F' ? '♀' : '♂'}</div>
        <div><h3>${esc(a.name)} <span class="sub">${esc(a.lineage)}</span></h3>
        <div class="dim">${a.visitor ? `👽 Visitor from ${esc(sim.contacts.name(a.visitor.from))} (${esc(a.visitor.civName)}${SPECIES[a.visitor.species] ? ', ' + SPECIES[a.visitor.species].name : ''})` : a.maverick ? '💡 Visionary' : a.leads ? '📣 Speaker' : esc(a._title || a.role)} · age ${Math.floor(a.age)} · gen ${a.generation}${a.founder ? ' · one of the first two' : ''}${a.inbred > 0.05 ? ' · close kin parents' : ''}</div>
        <div class="dim">of ${s ? `<a data-settlement="${s.id}">${esc(s.name)}</a>` : '—'}</div></div></div>
        <div class="thought">💭 “${esc(a.thoughts[0]?.text || '...')}”</div>
        <div class="doing">${ac ? (ac.icon || '•') + ' ' + esc(ac.label || ac.type) : 'Deciding what to do'}${a.pregnant > 0 ? ' · 🤰 expecting' : ''}${a.sick > 0 ? ' · 🤒 sick' : ''}</div>
        <div class="btns"><button data-follow="${a.id}">${this.r.followId === a.id ? '⏹ Stop following' : '🎥 Follow'}</button></div>
        <h4>Needs <span class="sub">health ${Math.round(a.health * 100)}%</span></h4><div class="needs">${needs}</div>
        ${f ? `<h4>Faction</h4><div class="faction" style="border-color:${f.color}"><b style="color:${f.color}">${esc(f.name)}</b> ${a.leads ? '— <i>leader</i>' : `· loyalty ${Math.round(a.loyalty * 100)}%`}<br><span class="dim small">“${esc(f.creed.tenets[0])}”</span></div>` : ''}
        <h4>Purpose</h4>
        <div class="row"><span>Dream</span><span>${goal}</span></div>
        <div class="row"><span>Curious about</span><span>${a.interest ? DOMAINS[a.interest].icon + ' ' + DOMAINS[a.interest].label : '—'}</span></div>
        <div class="row"><span>Wants</span><span>${this.wants(a)}</span></div>
        <div class="row"><span>Skills</span><span>${skills}</span></div>
        <h4>Ideals</h4>${ideals}
        <h4>Relationships</h4>
        <div class="row"><span>Partner</span><span>${this.agentLink(a.partnerId)}</span></div>
        <div class="row"><span>Parents</span><span>${fam(kin.mo)} ${kin.fa?.name ? '& ' + fam(kin.fa) : ''}</span></div>
        <div class="row"><span>Grandparents</span><span>${[...new Map(kin.gp.flat().filter((p) => p && p.name).map((p) => [p.id, p])).values()].map(fam).join(', ') || '—'}</span></div>
        <div class="row"><span>Siblings</span><span>${kin.siblings.map(fam).join(', ') || '—'}</span></div>
        <div class="row"><span>Children</span><span>${kin.children.map(fam).join(', ') || '—'}</span></div>
        ${kin.grandkids.length ? `<div class="row"><span>Grandchildren</span><span>${kin.grandkids.map(fam).join(', ')}</span></div>` : ''}
        <div class="btns"><button data-fam="${a.id}">🌳 Family tree</button></div>
        <div class="row"><span>Friends</span><span>${friends}</span></div>
        <h4>Genes</h4><div class="genes">${genes}</div>
        ${thoughts ? `<h4>Earlier thoughts</h4><ul class="thoughts">${thoughts}</ul>` : ''}
        <div class="dim small">Contributed ${fmt(a.knowledge)} insight · lifespan ≈ ${Math.round(a.lifespan)}</div>`;
    } else if (sel.type === 'building') {
      const b = sim.buildingById.get(sel.id);
      if (!b) { el.innerHTML = '<p class="dim">Gone.</p>'; return; }
      const s = sim.settlementById.get(b.settlementId);
      const residents = b.type === 'home' ? sim.agents.filter((a) => a.homeId === b.id) : [];
      el.innerHTML = `<h3>${esc(sim.buildingName(b))}</h3><div class="dim">${s ? `in <a data-settlement="${s.id}">${esc(s.name)}</a>` : ''}</div>
        <div class="row"><span>Status</span><span>${b.built ? (b.upgrading ? `Being rebuilt as ${HOME_STYLES[b.targetStyle].name} (${Math.round(b.progress * 100)}%)` : 'Standing') : b.funded ? `Under construction ${Math.round(b.progress * 100)}%` : 'Waiting for materials'}</span></div>
        ${!b.funded && (!b.built || b.upgrading) ? `<div class="row"><span>Needs</span><span>${Object.entries(b.cost).map(([k, v]) => `${k} ${v}`).join(', ')}</span></div>` : ''}
        ${b.type === 'home' ? `<div class="row"><span>Residents</span><span>${residents.length}/${HOME_STYLES[b.style].capacity}</span></div><div class="small">${residents.map((r) => this.agentLink(r.id)).join(', ')}</div>` : ''}
        ${b.type === 'farm' ? `<div class="row"><span>Crop</span><span>${Math.round(b.growth * 100)}%</span></div>` : ''}
        ${BUILDINGS[b.type]?.research ? `<div class="row"><span>Study bonus</span><span>×${BUILDINGS[b.type].research}</span></div>` : ''}`;
    } else if (sel.type === 'tile') {
      const w = sim.world, i = sel.tile;
      const t = w.temperature(i, sim.season, sim.tod);
      el.innerHTML = `<h3>${BIOME_NAMES[w.biome[i]]}</h3><div class="dim">${esc(w.landmasses[w.land[i]]?.name || '')}</div>
        <div class="row"><span>Temperature now</span><span>${t.toFixed(1)}°</span></div>
        <div class="row"><span>Elevation</span><span>${w.h[i] - 2}</span></div>
        ${w.res[i] !== RES.NONE ? `<div class="row"><span>${RES_NAMES[w.res[i]]}</span><span>${w.resAmt[i].toFixed(1)}</span></div>` : ''}`;
    }
  }

  wants(a) {
    const w = [];
    const n = a.needs;
    if (n.food < 0.4) w.push('food');
    if (n.water < 0.4) w.push('water');
    if (n.warmth < 0.5) w.push('warmth');
    if (n.energy < 0.3) w.push('rest');
    if (n.social < 0.35) w.push('company');
    if (a.isAdult && !a.partnerId && a.age < 45) w.push('a partner');
    if (a.partnerId && a.children.length < 2 && a.age < 38) w.push('children');
    if (a.isAdult && !a.homeId && this.sim.fx.unlock.has('home')) w.push('a home');
    if (n.purpose < 0.35) w.push('meaning');
    if (a.lifeGoal && !a.lifeGoal.done) w.push(a.lifeGoal.text.toLowerCase());
    return esc(w.slice(0, 4).join(', ') || 'contentment');
  }

  renderChronicle() {
    const sim = this.sim;
    const n = sim.chronicle.length;
    if (n === this.lastChron) return;
    this.lastChron = n;
    const f = this.chronFilter;
    const items = sim.chronicle.filter((c) => f === 'all' || c.type === f || (f === 'tech' && c.type === 'era') || (f === 'life' && (c.type === 'death' || c.type === 'milestone')) || (f === 'explore' && (c.type === 'space' || c.type === 'contact')) || (f === 'conflict' && c.type === 'war') || (f === 'nature' && (c.type === 'disaster' || c.type === 'gift')) || (f === 'society' && (c.type === 'moral' || c.type === 'festival'))).slice(-120).reverse();
    $('#chronList').innerHTML = items.map((c) => {
      const d = Math.floor(c.t / DAY);
      return `<div class="entry ${c.type}"><span class="when">Y${Math.floor(d / 4) + 1} D${d + 1}</span>${esc(c.text)}</div>`;
    }).join('');
  }

  checkToasts() {
    const sim = this.sim;
    if (this.seenChron > sim.chronicle.length) this.seenChron = sim.chronicle.length;
    for (; this.seenChron < sim.chronicle.length; this.seenChron++) {
      const c = sim.chronicle[this.seenChron];
      if (['era', 'tech', 'faction', 'conflict', 'space', 'contact', 'war', 'moral', 'festival', 'disaster', 'gift'].includes(c.type) || (c.type === 'explore' && /settlers|land/.test(c.text))) this.toast(c.text, c.type);
    }
  }

  toast(text, type) {
    const box = $('#toasts');
    if (box.children.length > 3) box.firstChild.remove();
    const el = document.createElement('div');
    el.className = 'toast panel ' + type;
    el.textContent = text;
    box.appendChild(el);
    setTimeout(() => el.classList.add('out'), type === 'era' ? 9000 : 6000);
    setTimeout(() => el.remove(), type === 'era' ? 10000 : 7000);
  }

  // --------------------------------------------------------- overlays
  renderOverlay() {
    const sim = this.sim, r = this.r;
    const ov = $('#overlay');
    const W = r.container.clientWidth, H = r.container.clientHeight;
    let bi = 0;
    const zoomOk = r.viewH < 40;
    if (this.bubblesOn && zoomOk) {
      for (const a of sim.agents) {
        if (bi >= 50) break;
        if (!a.bubble || a.id === r.selectedId) continue;
        const [x, y] = r.worldToScreen(a._rx ?? a.x, a._ry ?? a.y, (a._screenY || 0.8) + 0.12);
        if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
        const el = this.pooled(this.bubblePool, bi++, 'bubble', ov);
        el.textContent = a.bubble.icon;
        el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      }
    }
    for (let k = bi; k < this.bubblePool.length; k++) this.bubblePool[k].style.display = 'none';
    // selected agent's thought
    const a = sim.agentById.get(r.selectedId);
    let th = this.thoughtEl;
    if (!th) { th = this.thoughtEl = document.createElement('div'); th.className = 'thoughtBubble'; ov.appendChild(th); }
    if (a && a.thoughts[0]) {
      const [x, y] = r.worldToScreen(a._rx ?? a.x, a._ry ?? a.y, (a._screenY || 0.8) + 0.25);
      th.style.display = 'block';
      th.textContent = (a.bubble ? a.bubble.icon + ' ' : '') + a.thoughts[0].text;
      th.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    } else th.style.display = 'none';
    // settlement labels
    let li = 0;
    for (const s of sim.settlements) {
      const [x, y] = r.worldToScreen(s.x + 0.5, s.y + 0.5, 1.6);
      if (x < -60 || y < -30 || x > W + 60 || y > H + 30) continue;
      const el = this.pooled(this.labelPool, li++, 'slabel', ov);
      const f = sim.factions.get(s.factionId);
      el.innerHTML = `${esc(s.name)}${f ? ` <i class="dot" style="background:${f.color}"></i>` : ''}`;
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      el.style.opacity = r.viewH > 50 ? 1 : 0.85;
    }
    for (let k = li; k < this.labelPool.length; k++) this.labelPool[k].style.display = 'none';
  }

  pooled(pool, i, cls, parent) {
    let el = pool[i];
    if (!el) { el = document.createElement('div'); el.className = cls; parent.appendChild(el); pool[i] = el; }
    el.style.display = 'block';
    return el;
  }

  // --------------------------------------------------------- families
  // Everyone the world remembers: the living, and the dead through their graves.
  famIndex() {
    const sim = this.sim, people = new Map(), kids = new Map();
    const addKid = (p, c) => { if (!p) return; let l = kids.get(p); if (!l) kids.set(p, l = new Set()); l.add(c); };
    for (const g of sim.graves) if (g.id && !people.has(g.id)) people.set(g.id, { id: g.id, name: g.name, lineage: g.lineage, alive: false, mo: g.mo || 0, fa: g.fa || 0, pa: g.pa || 0, sex: g.sex, died: g.t, born: g.born, cause: g.cause, gen: g.gen, role: g.role });
    for (const a of sim.agents) if (!a.visitor) people.set(a.id, { id: a.id, name: a.name, lineage: a.lineage, alive: true, a, mo: a.motherId || 0, fa: a.fatherId || 0, pa: a.partnerId || 0, sex: a.sex, gen: a.generation, role: a.role });
    for (const p of people.values()) { addKid(p.mo, p.id); addKid(p.fa, p.id); if (p.a) for (const c of p.a.children) addKid(p.id, c); }
    return { people, kids };
  }
  kin(F, id) {
    const P = (x) => (x ? F.people.get(x) || { id: x, name: null, alive: false, mo: 0, fa: 0 } : null);
    const kidsOf = (x) => [...(F.kids.get(x) || [])].map(P).filter((p) => p && p.name);
    const me = P(id);
    if (!me) return null;
    const mo = P(me.mo), fa = P(me.fa);
    const sib = new Map();
    for (const par of [me.mo, me.fa]) if (par) for (const c of kidsOf(par)) if (c.id !== id) sib.set(c.id, c);
    const siblings = [...sib.values()].map((c) => ({ ...c, half: !(c.mo === me.mo && c.fa === me.fa && me.mo && me.fa) }));
    const children = kidsOf(id);
    const grandkids = children.flatMap((c) => kidsOf(c.id));
    const gp = [mo, fa].map((p) => (p ? [P(p.mo), P(p.fa)] : [null, null]));
    // in small, close families the same person can fill several places: list each once, nearest tie first
    const closer = new Set([id, me.mo, me.fa, ...sib.keys(), ...children.map((c) => c.id)]);
    const au = new Map();
    for (const p of [mo, fa]) if (p) for (const gpar of [p.mo, p.fa]) if (gpar) for (const c of kidsOf(gpar)) if (!closer.has(c.id)) au.set(c.id, c);
    const cz = new Map();
    for (const u of [...au.values(), mo, fa].filter(Boolean)) for (const gpar of [u.mo, u.fa]) if (gpar) for (const aunt of kidsOf(gpar)) if (aunt.id !== me.mo && aunt.id !== me.fa) for (const c of kidsOf(aunt.id)) if (!closer.has(c.id) && !au.has(c.id)) cz.set(c.id, c);
    const sameKin = mo && fa && ((mo.mo && mo.mo === fa.mo) || (mo.fa && mo.fa === fa.fa));
    return { me, mo, fa, gp, partner: P(me.pa), siblings, children, grandkids, auntsUncles: [...au.values()], cousins: [...cz.values()], sameKin };
  }
  // a little card for one person; clicking it centres the tree on them
  pcard(p, label = '') {
    const sim = this.sim;
    if (!p || !p.name) return `<div class="pcard none">${label ? `<em>${label}</em>` : ''}<b>unknown</b></div>`;
    const yr = (t) => Math.floor(t / DAY / 4) + 1;
    const sex = p.sex === 'F' ? '♀' : p.sex === 'M' ? '♂' : '';
    const info = p.alive ? `${sex} ${Math.floor(p.a.age)} · ${esc(p.a._title || p.a.role)}` : `${sex} † year ${yr(p.died)}${p.cause ? ' · ' + esc(p.cause) : ''}`;
    const col = p.alive && p.a.isAdult ? hex(ROLE_COLORS[p.a.role] || 0xaaaaaa) : p.alive ? '#f7d65c' : '#b9b4a8';
    return `<div class="pcard${p.alive ? '' : ' dead'}" data-fam="${p.id}" style="border-color:${col}">${label ? `<em>${label}</em>` : ''}<b>${p.alive ? '' : '† '}${esc(p.name)}</b><span>${info}</span></div>`;
  }
  familyHTML(id) {
    const sim = this.sim, F = this.famIndex(), k = this.kin(F, id);
    if (!k || !k.me.name) return `<p class="dim">No one remembers this person any more.</p>`;
    const me = k.me, a = me.a;
    const cards = (list, empty = '—') => list.length ? `<div class="prow">${list.map((p) => this.pcard(p)).join('')}</div>` : `<div class="dim small">${empty}</div>`;
    const friends = a ? Object.entries(a.friends).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([fid, v]) => { const p = F.people.get(+fid); return p ? `<span class="chip">${p.alive ? `<a data-fam="${p.id}">${esc(p.name)}</a>` : '† ' + esc(p.name)} ${v >= 0.8 ? '💛' : v >= 0.5 ? '🙂' : ''}</span>` : ''; }).join('') : '';
    const s = a && sim.settlementOf(a);
    return `<div class="btns"><button data-people="list">← Everyone</button>${a ? ` <button data-agent="${a.id}">📍 Show on map</button>` : ''}</div>
      <h2>🌳 ${esc(me.name)} <span class="sub">${esc(me.lineage || '')}</span></h2>
      <div class="dim">${a ? `${esc(me.name)} is ${Math.floor(a.age)}, generation ${a.generation}${s ? `, of ${esc(s.name)}` : ''}${a.founder ? ' — one of the first two' : ''}.` : `Died in year ${Math.floor(me.died / DAY / 4) + 1}${me.cause ? ' (' + esc(me.cause) + ')' : ''}.`}</div>
      <div class="tree">
        <h4>Grandparents</h4><div class="prow">${this.pcard(k.gp[0][0], "mother's mother")}${this.pcard(k.gp[0][1], "mother's father")}${this.pcard(k.gp[1][0], "father's mother")}${this.pcard(k.gp[1][1], "father's father")}</div>
        <h4>Parents ${k.sameKin ? '<span class="sub">— siblings or half-siblings themselves, as often happens in so small a people</span>' : ''}</h4><div class="prow">${this.pcard(k.mo, 'mother')}${this.pcard(k.fa, 'father')}</div>
        <h4>${esc(me.name)} and partner</h4><div class="prow">${this.pcard(me, 'this person').replace('class="pcard', 'class="pcard me')}${me.pa ? this.pcard(k.partner, 'partner') : ''}</div>
        <h4>Brothers and sisters <span class="sub">${k.siblings.filter((x) => x.half).length ? '(½ = half-sibling)' : ''}</span></h4>${cards(k.siblings.map((x) => ({ ...x, name: x.half ? x.name + ' ½' : x.name })), 'None')}
        <h4>Children</h4>${cards(k.children, 'None yet')}
        <h4>Grandchildren</h4>${cards(k.grandkids, 'None yet')}
        ${k.auntsUncles.length ? `<h4>Aunts and uncles</h4>${cards(k.auntsUncles)}` : ''}
        ${k.cousins.length ? `<h4>Cousins</h4>${cards(k.cousins)}` : ''}
      </div>
      ${friends ? `<h4>Friends</h4><div>${friends}</div>` : ''}
      <p class="dim small">Older generations are traced through their graves; when a grave is long forgotten, so is the line beyond it.</p>`;
  }
  peopleHTML() {
    const sim = this.sim, F = this.famIndex();
    const sid = this.peopleSid || 0, sort = this.peopleSort || 'family';
    const tabs = [`<button data-psid="0" class="${sid ? '' : 'on'}">All (${sim.agents.filter((a) => !a.visitor).length})</button>`]
      .concat(sim.settlements.map((s) => `<button data-psid="${s.id}" class="${sid === s.id ? 'on' : ''}">${s.capital ? '⭐ ' : ''}${esc(s.name)} (${(sim.members.get(s.id) || []).filter((a) => !a.visitor).length})</button>`)).join('');
    let list = sim.agents.filter((a) => !a.visitor && (!sid || a.settlementId === sid));
    const q = (this.peopleQ || '').trim().toLowerCase();
    if (q) list = list.filter((a) => a.name.toLowerCase().includes(q) || (a.lineage || '').toLowerCase().includes(q));
    const by = { family: (x, y) => (x.lineage || '').localeCompare(y.lineage || '') || y.age - x.age, name: (x, y) => x.name.localeCompare(y.name), age: (x, y) => y.age - x.age, role: (x, y) => (x._title || x.role).localeCompare(y._title || y.role) || y.age - x.age };
    list.sort(by[sort] || by.family);
    const name = (id) => { const p = id && F.people.get(id); return p ? `<a data-fam="${p.id}"${p.alive ? '' : ' class="deadl"'}>${p.alive ? '' : '† '}${esc(p.name)}</a>` : '<span class="dim">—</span>'; };
    const rows = list.map((a) => {
      const f = a.factionId ? sim.factions.get(a.factionId) : null;
      const kids = [...(F.kids.get(a.id) || [])].map((c) => F.people.get(c)).filter(Boolean);
      const alive = kids.filter((c) => c.alive).length;
      return `<tr><td><a data-fam="${a.id}"><b>${esc(a.name)}</b></a> <span class="dim small">${esc(a.lineage || '')}</span></td>
        <td>${a.sex === 'F' ? '♀' : '♂'} ${Math.floor(a.age)}</td><td>${a.maverick ? '💡 ' : a.leads ? '📣 ' : ''}${esc(a._title || a.role)}</td>
        <td>${a.partnerId ? name(a.partnerId) : '<span class="dim">—</span>'}</td><td>${name(a.motherId)} ${a.fatherId ? '& ' + name(a.fatherId) : ''}</td>
        <td>${kids.length ? `${alive}${kids.length > alive ? ` <span class="dim">(+${kids.length - alive} †)</span>` : ''}` : '<span class="dim">—</span>'}</td>
        <td>${f ? `<i class="dot" style="background:${f.color}" title="${esc(f.name)}"></i>` : ''}</td><td><a data-agent="${a.id}" title="Show on the map">📍</a></td></tr>`;
    }).join('');
    const dead = sim.graves.filter((g) => !sid || g.sid === sid).length;
    return `<h2>👪 The people of ${esc(sim.civName)}</h2>
      <p class="dim">Everyone alive today, where they live and who they are to one another. Click a name to see their family.</p>
      <div class="tabs ptabs">${tabs}</div>
      <div class="row"><span><input id="peopleQ" placeholder="Find a name or family…" value="${esc(this.peopleQ || '')}"></span>
        <span class="small">Sort by <select id="peopleSort">${['family', 'name', 'age', 'role'].map((o) => `<option ${o === sort ? 'selected' : ''}>${o}</option>`).join('')}</select></span></div>
      <table class="ptable"><thead><tr><th>Name · family</th><th>Age</th><th>Does</th><th>Partner</th><th>Parents</th><th>Children</th><th></th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="8" class="dim">No one lives here.</td></tr>'}</tbody></table>
      <p class="dim small">${dead} ${dead === 1 ? 'grave' : 'graves'} remembered here.</p>`;
  }

  // --------------------------------------------------------- modals
  openModal(kind) {
    this.modal = kind;
    $('#modal').classList.remove('hidden');
    this.renderModal();
  }
  closeModal() { this.modal = null; $('#modal').classList.add('hidden'); }

  renderModal() {
    const sim = this.sim, body = $('#modalBody');
    if (this.modal === 'knowledge') {
      const K = sim.knowledge;
      body.innerHTML = `<h2>📜 What ${esc(sim.civName)} have worked out</h2>
        <p class="dim">No one told them any of this. Each breakthrough grew from insight gathered by living — shivering, foraging, sailing, healing, wondering — and is named in their own tongue. What comes next in each field is unknown to them, and to you.</p>
        <div class="kgrid">${DOMAIN_IDS.map((d) => {
          const D = DOMAINS[d], L = K.levels[d];
          const list = K.discoveries.filter((x) => x.domain === d);
          const blocked = L < D.levels.length && unmetReq(K.levels, d);
          return `<div class="kcol"><h4 style="color:${D.color}">${D.icon} ${D.label}</h4>
            ${list.map((x) => `<div class="disc"><b>${esc(x.name)}</b><span>${esc(x.gloss)}</span><em>${x.by ? esc(x.by) + ', ' : ''}year ${Math.floor(x.t / DAY / 4) + 1}</em></div>`).join('')}
            ${L < D.levels.length ? `<div class="disc unknown"><b>???</b><span>${blocked ? 'Progress stalls — something else must be understood first' : `${Math.round(Math.min(1, K.insight[d] / discoveryCost(K.known, L + 1)) * 100)}% of the way to the next insight`}</span></div>` : '<div class="disc done">This field is fully understood.</div>'}
          </div>`;
        }).join('')}</div>
        <h3>Ages</h3><div class="ages">${sim.ages.map((a) => `<div><b>${esc(a.name)}</b> <span class="dim">from year ${Math.floor(a.t / DAY / 4) + 1}${a.from ? ' — after ' + esc(a.from) : ''}</span></div>`).join('')}</div>`;
    } else if (this.modal === 'factions') {
      const all = sim.factions.list.slice().sort((a, b) => (b.alive - a.alive) || b.members - a.members);
      const tens = Object.entries(sim.factions.tension).filter(([, v]) => v > 0.3).sort((a, b) => b[1] - a[1]).slice(0, 8);
      body.innerHTML = `<h2>📣 Factions & beliefs</h2>
        <p class="dim">Movements rise when a charismatic person with strong convictions starts speaking — and fall when no one listens any more. Their creeds come from their founders' own ideals and temperament.</p>
        ${all.length ? all.map((f) => `<div class="fcard ${f.alive ? '' : 'dead'}" style="border-color:${f.color}">
          <div class="fhead"><b style="color:${f.color}">${esc(f.name)}</b><span>${f.alive ? `👥 ${f.members}` : 'faded'} · ${f.creed.stance}</span></div>
          <div class="dim small">Founded by ${esc(f.founderName)} in year ${Math.floor(f.founded / DAY / 4) + 1}${f.leaders.length > 1 ? ' · leaders: ' + f.leaders.map(esc).join(' → ') : ''}${f.alive ? ` · now led by ${this.agentLink(f.leaderId, esc(f.leaderName))}` : ''}</div>
          <ul>${f.creed.tenets.map((t) => `<li>“${esc(t)}”</li>`).join('')}</ul>
          ${sim.settlements.filter((s) => s.factionId === f.id).map((s) => `<span class="chip">rules ${esc(s.name)}</span>`).join('')}
        </div>`).join('') : '<p>No one has yet gathered followers. Everyone still thinks for themselves alone.</p>'}
        ${this.societyHTML()}
        ${tens.length ? `<h3>Tensions</h3>${tens.map(([k, v]) => { const [a, b] = k.split('-').map((x) => sim.settlementById.get(+x)); return a && b ? `<div class="row"><span>${esc(a.name)} ⚔ ${esc(b.name)}</span>${this.bar(v / 5, '#e05a5a')}</div>` : ''; }).join('')}` : ''}
        <div class="row"><span>Raids so far</span><span>${sim.stats.raids}</span></div><div class="row"><span>Schisms</span><span>${sim.stats.schisms}</span></div>`;
    } else if (this.modal === 'people') {
      if (this.peopleView === 'family' && this.famId) body.innerHTML = this.familyHTML(this.famId);
      else {
        body.innerHTML = this.peopleHTML();
        const q = $('#peopleQ');
        q.oninput = () => { this.peopleQ = q.value; const at = q.selectionStart; this.renderModal(); const n = $('#peopleQ'); n.focus(); n.setSelectionRange(at, at); };
        $('#peopleSort').onchange = (e) => { this.peopleSort = e.target.value; this.renderModal(); };
      }
    } else if (this.modal === 'evolution') {
      const sp = sim.species;
      body.innerHTML = `<h2>🧬 Evolution</h2>
        <div class="faction"><b>${esc(sim.civName)} are ${esc(sp.name)}</b> — ${esc(sp.blurb)}.<br><span class="dim small">${esc(speciesTraits(sp).join(' · '))}</span></div>
        <p class="dim">Every child inherits a blend of their parents' genes, with small random mutations. Who survives the cold, the hunger and the sickness — and who has children — slowly shapes the species.</p>
        <h4>Population</h4><canvas id="cPop" width="760" height="150"></canvas>
        <h4>Average genes by year <select id="geneSel">${GENES.map((g) => `<option value="${g}">${GENE_LABELS[g]}</option>`).join('')}<option value="all" selected>All</option></select></h4>
        <canvas id="cGenes" width="760" height="190"></canvas><div id="geneLegend" class="legend"></div>
        <h4>Shared ideals over time</h4><canvas id="cIdeals" width="760" height="150"></canvas><div class="legend">${IDEALS.map((k, i) => `<span><i style="background:${['#e0864a', '#5ab0e0', '#b35ae0', '#5ae08c'][i]}"></i>${IDEAL_LABELS[k][1]} ↑ / ${IDEAL_LABELS[k][0]} ↓</span>`).join('')}</div>
        <div class="cols"><div><h4>Causes of death</h4>${Object.entries(sim.stats.causes).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="row"><span>${k}</span><span>${v}</span></div>`).join('') || '<span class="dim">No deaths yet</span>'}</div>
        <div><h4>Records</h4><div class="row"><span>Births</span><span>${sim.stats.births}</span></div><div class="row"><span>Generations</span><span>${sim.stats.maxGeneration}</span></div><div class="row"><span>Peak population</span><span>${sim.stats.peak}</span></div><div class="row"><span>Left the world</span><span>${sim.stats.emigrated}</span></div>${sim.wanderers ? `<div class="row"><span>Wanderers joined</span><span>${sim.stats.wanderers}</span></div>` : ''}</div></div>`;
      this.drawCharts();
      $('#geneSel').onchange = () => this.drawCharts();
    } else if (this.modal === 'settings') {
      body.innerHTML = `<h2>⚙️ View settings</h2>
        <p class="dim">These only change what you see. The world itself cannot be touched — it runs on its own, one day every 10 real minutes, and keeps living while this page is closed.</p>
        <label class="row"><span>Show activity icons above heads</span><input type="checkbox" id="optBubbles" ${this.bubblesOn ? 'checked' : ''}></label>
        <label class="row"><span>Shadows</span><input type="checkbox" id="optShadows" ${this.r.gl.shadowMap.enabled ? 'checked' : ''}></label>
        <div class="row"><span>World seed</span><span><code>${sim.seed}</code></span></div>
        ${sim.worldNo > 1 ? `<div class="row"><span>World number</span><span>${sim.worldNo}</span></div><p class="dim small">Earlier peoples died out. Each time, a new world began by itself.</p>` : ''}`;
      $('#optBubbles').onchange = (e) => { this.bubblesOn = e.target.checked; };
      $('#optShadows').onchange = (e) => { this.r.gl.shadowMap.enabled = e.target.checked; this.r.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); }); };
    } else if (this.modal === 'help') {
      body.innerHTML = `<h2>❓ How to watch</h2>
        <p>Two beings wake on an island with nothing. Everything after that — words, fire, homes, beliefs, leaders, wars, voyages and, perhaps, the stars — is up to them. Nothing is scripted and no real-world history is used: discoveries emerge from what they live through, and are named in their own language.</p>
        <p>You are only a witness. Nothing you do can change their world. One day there lasts 10 real minutes, and their world keeps living even when no one is watching — come back in an hour and six days will have passed. If they ever die out, another people begins on the same world by itself.</p>
        <p>Their sun is shared. Everyone who opens this page is given their own world in the same solar system — the Cradle. Whether your people ever discover the others, and whether that meeting is friendly, depends entirely on what each of them learns and believes.</p>
        <h4>Controls</h4>
        <div class="row"><span>Pan</span><span>Drag · WASD / arrows</span></div>
        <div class="row"><span>Zoom</span><span>Scroll · pinch · + / −</span></div>
        <div class="row"><span>Rotate</span><span>Q / E · right-drag</span></div>
        <div class="row"><span>Inspect</span><span>Click a person, building or tile</span></div>
        <div class="row"><span>Follow selected</span><span>F</span></div>
        <div class="row"><span>Star map</span><span>M</span></div>
        <h4>Reading the world</h4>
        <p class="small">Clothing colour shows a person's role (or their faction — toggle 👕). A coloured sash means they follow a faction; a spinning gem marks its leader. Icons above heads show what they are doing or feeling. The insight bars on the left fill as people learn; a faded bar means that field is stuck until something else is understood.</p>`;
    }
  }

  drawCharts() {
    const sim = this.sim;
    const line = (cv, series, colors, yMin, yMax) => {
      const g = cv.getContext('2d'), W = cv.width, H = cv.height;
      g.clearRect(0, 0, W, H);
      g.strokeStyle = 'rgba(90,61,43,.15)'; g.lineWidth = 1;
      for (let k = 0; k <= 4; k++) { const y = 8 + (H - 16) * k / 4; g.beginPath(); g.moveTo(30, y); g.lineTo(W - 4, y); g.stroke(); }
      g.fillStyle = '#7a6250'; g.font = '11px Fredoka, sans-serif';
      g.fillText(yMax.toFixed(yMax < 2 ? 2 : 0), 2, 14); g.fillText(yMin.toFixed(yMin < 2 && yMin > -2 ? 2 : 0), 2, H - 6);
      series.forEach((s, i) => {
        if (s.length < 2) return;
        g.strokeStyle = colors[i]; g.lineWidth = 2; g.beginPath();
        s.forEach((v, k) => { const x = 30 + (W - 34) * k / (s.length - 1), y = 8 + (H - 16) * (1 - (v - yMin) / (yMax - yMin || 1)); k ? g.lineTo(x, y) : g.moveTo(x, y); });
        g.stroke();
      });
    };
    const daily = sim.daily;
    const pop = daily.map((d) => d.pop);
    line($('#cPop'), [pop], ['#4f7bc4'], 0, Math.max(10, ...pop));
    const hist = sim.history;
    const sel = $('#geneSel').value;
    const genes = sel === 'all' ? GENES : [sel];
    const palette = ['#e05a5a', '#e0864a', '#e0b84a', '#7bc95a', '#4ac9c0', '#5a8de0', '#8c8ce0', '#b35ae0', '#e07fbf', '#9c6b3c', '#f2c94c', '#4cc79a', '#d0563b'];
    const series = genes.map((g) => hist.map((h) => h.genes[g]));
    const all = series.flat();
    line($('#cGenes'), series, genes.map((g) => palette[GENES.indexOf(g)]), Math.min(0.3, ...all), Math.max(0.7, ...all));
    $('#geneLegend').innerHTML = genes.map((g) => `<span><i style="background:${palette[GENES.indexOf(g)]}"></i>${GENE_LABELS[g]}</span>`).join('');
    line($('#cIdeals'), IDEALS.map((k) => hist.map((h) => h.ideals[k])), ['#e0864a', '#5ab0e0', '#b35ae0', '#5ae08c'], -1, 1);
  }

  // --------------------------------------------------------- busy overlay
  busy(title, text, frac) {
    const el = $('#busy');
    if (frac === null) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    $('#busyTitle').textContent = title;
    $('#busyText').textContent = text;
    $('#busyBar').style.width = `${Math.round(frac * 100)}%`;
  }
}

export { ADULT_AGE };
