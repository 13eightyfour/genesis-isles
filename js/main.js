// Entry point. The world runs entirely by itself at a fixed pace of one
// in-game day per real hour. Viewers can look around and inspect, but nothing
// they do changes what happens. It keeps living while the page is closed, and
// if a people ever dies out, a new world begins on its own.
import { Simulation } from './sim/sim.js';
import { DAY, CATCHUP_MAX_DAYS, RESTART_AFTER } from './sim/constants.js';
import { Renderer } from './render/renderer.js';
import { UI } from './ui/ui.js';

const SAVE_KEY = 'civsim-save-v2';
const MAX_STEP = 0.5; // sim-seconds per step at real time

class App {
  constructor() {
    this.busyRun = null;
    let loaded = null;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) loaded = JSON.parse(raw);
    } catch (e) { console.warn('Could not read save', e); }
    if (loaded) {
      try { this.sim = Simulation.deserialize(loaded); } catch (e) { console.warn('Save incompatible, starting fresh', e); loaded = null; }
    }
    if (!this.sim) this.sim = Simulation.newGame();
    this.renderer = new Renderer(document.getElementById('view'), this.sim);
    this.ui = new UI(this);
    if (loaded) {
      this.ui.seenChron = this.sim.chronicle.length;
      const away = (Date.now() - (loaded.savedAt || Date.now())) / 1000;
      if (away > 60) this.runCatchUp(Math.min(away, CATCHUP_MAX_DAYS * DAY), 'While you were away…');
    }
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    setInterval(() => this.save(), 30000);
    window.addEventListener('beforeunload', () => this.save());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.hiddenAt = Date.now(); this.save(); }
      else if (this.hiddenAt) {
        const gap = Math.min((Date.now() - this.hiddenAt) / 1000, CATCHUP_MAX_DAYS * DAY);
        this.hiddenAt = 0;
        if (gap > 2) this.runCatchUp(gap, gap > DAY * 0.1 ? 'Time passed while you looked away…' : null);
      }
    });
  }

  frame(now) {
    const gap = (now - this.last) / 1000;
    this.last = now;
    // throttled tabs, sleeping laptops: never lose time, catch it up instead
    if (gap > 5 && !this.busyRun && !document.hidden) this.runCatchUp(Math.min(gap, CATCHUP_MAX_DAYS * DAY), gap > DAY * 0.1 ? 'Catching up…' : null);
    const realDt = Math.min(5, gap);
    if (!this.busyRun) {
      let left = realDt;
      while (left > 1e-6) { const dt = Math.min(MAX_STEP, left); this.sim.step(dt); left -= dt; }
      this.checkRestart();
    }
    this.renderer.update(Math.min(0.25, realDt));
    this.ui.frame(Math.min(0.25, realDt));
    requestAnimationFrame((t) => this.frame(t));
  }

  checkRestart() {
    const s = this.sim;
    if (s.extinct && s.time - (s.extinctAt ?? s.time) > RESTART_AFTER) {
      const n = (s.worldNo || 1) + 1;
      this.sim = Simulation.newGame(undefined, { worldNo: n });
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
