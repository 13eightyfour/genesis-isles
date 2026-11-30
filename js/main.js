// Entry point. The world runs entirely by itself: one in-game day every
// 10 real minutes. Viewers can look around and inspect, but nothing they do
// changes what happens.
//
// With a shared database configured (js/config.js), the worlds of the Cradle
// live on the server (server/tick.js, run by GitHub Actions) and keep going
// while no one is watching. This page downloads a saved world and replays it
// forward to the present using the same dice and the same fixed steps as the
// server, so what you see is what the server computes. Every minute it
// compares fingerprints with the server and quietly reloads if they differ.
//
// Without a database it falls back to running a world in this browser alone.
import { Simulation } from './sim/sim.js';
import { DAY, FIXED_DT, CATCHUP_MAX_DAYS, RESTART_AFTER } from './sim/constants.js';
import { Renderer } from './render/renderer.js';
import { UI } from './ui/ui.js';
import { CradleNet } from './net/cradle-net.js';

const LOCAL_SAVE = 'civsim-local-v4';
const CHECK_EVERY = 60000;          // ms between fingerprint checks with the server
const MAX_STEPS_FRAME = 90;         // fast-forward speed limit per frame
const SUMS_KEPT = 8000;

class App {
  constructor() {
    this.net = new CradleNet();
    this.mode = this.net.enabled ? 'cradle' : 'local';
    this.sums = new Map();
    this.recording = null;
    this.pending = null;
    this.start().catch((e) => { console.error(e); this.splash(`Something went wrong: ${String(e.message || e)}. Try reloading.`); });
  }

  splash(text) {
    let el = document.getElementById('splash');
    if (!text) { el?.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'splash'; document.body.appendChild(el); }
    el.innerHTML = `<div class="panel"><h2>The Cradle</h2><p>${text}</p></div>`;
  }

  async start() {
    if (this.mode === 'cradle') {
      try { await this.startCradle(); } catch (e) {
        console.warn('Cradle unreachable, running locally', e);
        this.net.status = 'offline';
        this.mode = 'local';
      }
    }
    if (this.mode === 'local') this.startLocal();
    this.splash(null);
    this.renderer = new Renderer(document.getElementById('view'), this.sim);
    this.ui = new UI(this);
    this.ui.seenChron = this.sim.chronicle.length;
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    if (this.mode === 'cradle') setInterval(() => this.check(), CHECK_EVERY);
    else { setInterval(() => this.saveLocal(), 30000); window.addEventListener('beforeunload', () => this.saveLocal()); }
  }

  // ------------------------------------------------------------- shared Cradle
  async startCradle() {
    this.splash('Reaching the Cradle…');
    await this.net.refresh();
    this.own = this.net.myWorld();
    if (this.own === null) {
      this.splash('Looking for an empty world for a new people…');
      this.own = await this.net.claim();
    }
    const saved = localStorage.getItem('civsim-watch');
    let watch = saved && this.net.worlds[saved]?.civName ? +saved : this.own;
    if (watch === null) {
      // every world is taken: watch the liveliest one
      const w = this.net.watchable().sort((a, b) => (b.w.pop || 0) - (a.w.pop || 0))[0];
      if (!w) throw new Error('No world available');
      watch = w.i;
    }
    this.splash('Downloading the world…');
    let snap = await this.net.loadState(watch);
    let sim;
    if (!snap) {
      if (watch !== this.own) throw new Error('That world has no one on it yet');
      // the very beginning: two beings wake on a new world
      const created = Simulation.newGame(undefined, { planet: watch });
      sim = Simulation.deserialize(JSON.parse(JSON.stringify(created.serialize())));
      await this.net.createState(watch, sim);
      snap = { stamp: { t: sim.time, sum: sim.checksum(), worldNo: sim.worldNo || 1 } };
    } else {
      sim = Simulation.deserialize(snap.obj);
      if (!snap.stamp) { await this.net.writeStamp(watch, sim); snap.stamp = { t: sim.time, sum: sim.checksum(), worldNo: sim.worldNo || 1 }; }
    }
    sim.authoritative = false; // contact between worlds is decided by the server
    this.watching = watch;
    this.stamp = snap.stamp;
    this.record(sim);
    await this.replayTo(sim, sim.targetTime(Date.now()), 'Catching up with the Cradle…');
    this.sim = sim;
  }

  record(sim) {
    this.recording = sim;
    this.sums.clear();
    this.sums.set(sim.time, sim.checksum());
  }

  // run a world forward on the fixed grid until it reaches `target`
  replayTo(sim, target, title) {
    return new Promise((resolve) => {
      const total = Math.max(1, target - sim.time);
      const start = sim.time;
      const chunk = () => {
        const t0 = performance.now();
        while (sim.time + FIXED_DT <= target && performance.now() - t0 < 35) { this.stepSim(sim); sim.events.length = 0; }
        if (title && total > 600) this.splash(`${title} ${Math.round(((sim.time - start) / total) * 100)}%`);
        if (sim.time + FIXED_DT <= target) setTimeout(chunk, 0);
        else resolve(sim);
      };
      chunk();
    });
  }

  stepSim(sim) {
    sim.step(FIXED_DT);
    if (sim === this.recording) {
      this.sums.set(sim.time, sim.checksum());
      if (this.sums.size > SUMS_KEPT) this.sums.delete(this.sums.keys().next().value);
    }
  }

  async check() {
    if (this.mode !== 'cradle' || this.pending) return;
    try {
      await this.net.refresh();
      const st = await this.net.getStamp(this.watching);
      if (!st || (this.stamp && st.t === this.stamp.t && st.worldNo === this.stamp.worldNo)) return;
      if (st.worldNo !== (this.sim.worldNo || 1)) return this.resync();
      if (this.sim.time < st.t) return; // we haven't reached that moment yet
      if (this.sums.get(st.t) === st.sum) { this.stamp = st; return; }
      console.info(`Cradle: fingerprint differs at t=${st.t}; loading the server's world`);
      await this.resync();
    } catch (e) { this.net.status = 'offline'; console.warn(e); }
  }

  // swap in the server's copy without interrupting the view
  async resync(planet = this.watching) {
    if (this.pending) return;
    this.pending = true;
    try {
      const snap = await this.net.loadState(planet);
      if (!snap) return;
      const sim = Simulation.deserialize(snap.obj);
      sim.authoritative = false;
      this.pending = sim;
      const keepRecording = this.recording;
      this.recording = null;
      const sums = new Map([[sim.time, sim.checksum()]]);
      await new Promise((resolve) => {
        const chunk = () => {
          const t0 = performance.now();
          const target = sim.targetTime(Date.now());
          while (sim.time + FIXED_DT <= target && performance.now() - t0 < 12) {
            sim.step(FIXED_DT); sim.events.length = 0;
            sums.set(sim.time, sim.checksum());
            if (sums.size > SUMS_KEPT) sums.delete(sums.keys().next().value);
          }
          if (sim.time + FIXED_DT <= sim.targetTime(Date.now())) setTimeout(chunk, 0); else resolve();
        };
        chunk();
      });
      void keepRecording;
      this.sums = sums;
      this.recording = sim;
      this.stamp = snap.stamp;
      const switching = planet !== this.watching;
      this.watching = planet;
      this.sim = sim;
      this.renderer.setSim(sim, !switching);
      if (switching) this.ui.select(null);
      this.ui.lastChron = -1;
      this.ui.seenChron = sim.chronicle.length;
    } catch (e) { console.warn('Resync failed', e); } finally { this.pending = null; }
  }

  // viewers may look at any world in the Cradle (it changes nothing)
  async watch(planet) {
    if (this.mode !== 'cradle' || planet === this.watching) return;
    if (planet === this.own) localStorage.removeItem('civsim-watch');
    else localStorage.setItem('civsim-watch', String(planet));
    this.ui.toast('Travelling to another world…', 'info');
    await this.resync(planet);
  }

  // ------------------------------------------------------------- local fallback
  startLocal() {
    let sim = null;
    try {
      const raw = localStorage.getItem(LOCAL_SAVE);
      if (raw) sim = Simulation.deserialize(JSON.parse(raw));
    } catch (e) { console.warn('Local save unreadable', e); }
    if (!sim) sim = Simulation.newGame(undefined, { planet: Math.floor(Math.random() * 8) });
    // while closed it kept living, up to a limit
    const behind = sim.targetTime(Date.now()) - sim.time;
    if (behind > CATCHUP_MAX_DAYS * DAY) { sim.anchorSim = sim.time + CATCHUP_MAX_DAYS * DAY; sim.anchorWall = Date.now(); }
    this.sim = sim;
    this.watching = sim.planet;
    this.own = sim.planet;
  }
  saveLocal() {
    if (this.mode !== 'local') return;
    try { localStorage.setItem(LOCAL_SAVE, JSON.stringify(this.sim.serialize())); } catch (e) { console.warn('Save failed', e); }
  }
  checkLocalRestart() {
    const s = this.sim;
    if (this.mode === 'local' && s.extinct && s.time - (s.extinctAt ?? s.time) > RESTART_AFTER) {
      this.sim = Simulation.newGame(undefined, { planet: s.planet, worldNo: (s.worldNo || 1) + 1 });
      this.renderer.setSim(this.sim);
      this.ui.select(null);
      this.ui.lastChron = -1;
      this.ui.seenChron = 0;
    }
  }

  // ------------------------------------------------------------- the clock
  frame(now) {
    const gap = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    const sim = this.sim;
    const target = sim.targetTime(Date.now());
    // back after a long absence (background tab, sleeping laptop): fetch the server's copy instead of replaying hours
    if (this.mode === 'cradle' && !this.pending && target - sim.time > DAY * 0.2) this.resync();
    let n = 0;
    while (sim.time + FIXED_DT <= target && n++ < MAX_STEPS_FRAME) this.stepSim(sim);
    this.renderer.alpha = Math.max(0, Math.min(1, (target - sim.time) / FIXED_DT));
    this.checkLocalRestart();
    this.renderer.update(gap);
    this.ui.frame(gap);
    requestAnimationFrame((t) => this.frame(t));
  }
}

window.app = new App();
