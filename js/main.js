// Entry point. The world runs entirely by itself at a fixed pace of one
// in-game day every 20 real minutes. Viewers can look around and inspect, but nothing
// they do changes what happens. It keeps living while the page is closed, and
// if a people ever dies out, a new world begins on its own.
import { Simulation } from './sim/sim.js';
import { DAY, TIME_SCALE, CATCHUP_MAX_DAYS, RESTART_AFTER } from './sim/constants.js';
import { Renderer } from './render/renderer.js';
import { UI } from './ui/ui.js';
import { CradleNet } from './net/cradle-net.js';

const SAVE_KEY = 'civsim-save-v3';
const SYNC_EVERY = 60000; // ms between exchanges of news with the rest of the Cradle
const MAX_STEP = 0.5; // sim-seconds per step at real time

class App {
  constructor() {
    this.busyRun = null;
    this.net = new CradleNet();
    this.start();
  }

  async start() {
    let loaded = null;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) loaded = JSON.parse(raw);
    } catch (e) { console.warn('Could not read save', e); }
    if (loaded) {
      try { this.sim = Simulation.deserialize(loaded); } catch (e) { console.warn('Save incompatible, starting fresh', e); loaded = null; }
    }
    if (!this.sim) {
      const splash = document.createElement('div');
      splash.id = 'splash';
      splash.innerHTML = '<div class="panel"><h2>The Cradle</h2><p>Finding an empty world for a new people…</p></div>';
      document.body.appendChild(splash);
      const { planet } = await this.net.claimWorld();
      splash.remove();
      this.sim = Simulation.newGame(undefined, { planet });
    }
    this.renderer = new Renderer(document.getElementById('view'), this.sim);
    this.ui = new UI(this);
    if (loaded) {
      this.ui.seenChron = this.sim.chronicle.length;
      const away = (Date.now() - (loaded.savedAt || Date.now())) / 1000 * TIME_SCALE;
      if (away > 60) this.runCatchUp(Math.min(away, CATCHUP_MAX_DAYS * DAY), 'While you were away…');
    }
    setTimeout(() => this.syncNet(), 3000);
    setInterval(() => this.syncNet(), SYNC_EVERY);
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    setInterval(() => this.save(), 30000);
    window.addEventListener('beforeunload', () => this.save());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.hiddenAt = Date.now(); this.save(); }
      else if (this.hiddenAt) {
        const gap = Math.min((Date.now() - this.hiddenAt) / 1000 * TIME_SCALE, CATCHUP_MAX_DAYS * DAY);
        this.hiddenAt = 0;
        this.last = performance.now(); // this catch-up covers the hidden time; don't count it again in frame()
        if (gap > 2) this.runCatchUp(gap, gap > DAY * 0.1 ? 'Time passed while you looked away…' : null);
      }
    });
  }

  frame(now) {
    const gap = (now - this.last) / 1000;
    this.last = now;
    // throttled tabs, sleeping laptops: never lose time, catch it up instead
    let realDt = Math.min(5, gap);
    if (gap > 5 && !this.busyRun && !document.hidden) {
      this.runCatchUp(Math.min(gap * TIME_SCALE, CATCHUP_MAX_DAYS * DAY), gap * TIME_SCALE > DAY * 0.1 ? 'Catching up…' : null);
      realDt = 0; // the catch-up covers this frame's time
    }
    if (!this.busyRun) {
      let left = realDt * TIME_SCALE;
      while (left > 1e-6) { const dt = Math.min(MAX_STEP, left); this.sim.step(dt); left -= dt; }
      this.checkRestart();
    }
    this.renderer.update(Math.min(0.25, gap));
    this.ui.frame(Math.min(0.25, gap));
    requestAnimationFrame((t) => this.frame(t));
  }

  checkRestart() {
    const s = this.sim;
    if (s.extinct && s.time - (s.extinctAt ?? s.time) > RESTART_AFTER) {
      const n = (s.worldNo || 1) + 1;
      this.sim = Simulation.newGame(undefined, { planet: s.planet, worldNo: n });
      this.renderer.setSim(this.sim);
      this.ui.select(null);
      this.ui.lastChron = -1;
      this.ui.seenChron = 0;
      this.save();
    }
  }

  runCatchUp(simSeconds, title) {
    if (this.busyRun) return;
    const run = {};
    this.busyRun = run;
    let remaining = simSeconds;
    const total = simSeconds;
    const chunk = () => {
      const t0 = performance.now();
      while (remaining > 0 && performance.now() - t0 < 40) {
        const dt = Math.min(8, remaining);
        this.sim.step(dt);
        this.sim.events.length = 0;
        remaining -= dt;
        this.checkRestart();
      }
      const frac = 1 - remaining / total;
      if (title) this.ui.busy(title, `${(total / DAY).toFixed(1)} days passed in the world. ${this.sim.civName} kept living. (${Math.round(frac * 100)}%)`, frac);
      if (remaining > 0) setTimeout(chunk, 0);
      else {
        this.ui.busy(null, null, null);
        this.busyRun = null;
        this.ui.lastChron = -1;
        this.save();
      }
    };
    chunk();
  }

  async syncNet() {
    if (this.busyRun || !this.net.enabled) return;
    const sim = this.sim;
    const msgs = await this.net.sync(sim);
    for (const m of msgs) sim.contacts.receive(m);
  }

  save() {
    if (this.busyRun) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.sim.serialize()));
    } catch (e) {
      console.warn('Save failed (storage full?)', e);
    }
  }
}

window.app = new App();
