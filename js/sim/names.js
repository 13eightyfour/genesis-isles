// Every world grows its own language: a seeded set of sounds and syllable shapes.
// All names — people, places, discoveries, ages, stars — are words in it.
import { mulberry32 } from './rng.js';

const ALL_ONSETS = ['k', 'm', 'n', 't', 'r', 'l', 's', 'v', 'b', 'd', 'g', 'h', 'th', 'sh', 'z', 'y', 'f', 'p', 'kh', 'j', 'w', 'q', 'ch', 'dr', 'tr', 'br', 'sk', 'st', 'gl', 'x', 'ph', 'ts'];
const ALL_VOWELS = ['a', 'e', 'i', 'o', 'u', 'ae', 'ia', 'ou', 'ei', 'y', 'aa', 'oo', 'ui', 'ao', 'io', 'au'];
const ALL_CODAS = ['n', 'r', 'l', 's', 'th', 'k', 'm', 'sh', 'x', 'nd', 'rn', 'lt', 'ng', 'z', 'q', 'v'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function sample(arr, n, r) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
}

export class Language {
  constructor(seed) {
    this.seed = seed;
    const r = mulberry32(seed * 31 + 7);
    this.onsets = sample(ALL_ONSETS, 9 + Math.floor(r() * 8), r);
    this.vowels = sample(ALL_VOWELS, 4 + Math.floor(r() * 5), r);
    this.codas = sample(ALL_CODAS, 2 + Math.floor(r() * 6), r);
    this.codaRate = 0.15 + r() * 0.45;
    this.onsetRate = 0.65 + r() * 0.35;
    this.joiner = r() < 0.3 ? (r() < 0.5 ? "'" : '-') : '';
    this.cache = {};
    this.r = mulberry32(seed * 97 + 3);
  }
  syl(r = Math.random) {
    const on = r() < this.onsetRate ? this.onsets[Math.floor(r() * this.onsets.length)] : '';
    const v = this.vowels[Math.floor(r() * this.vowels.length)];
    const co = r() < this.codaRate ? this.codas[Math.floor(r() * this.codas.length)] : '';
    return on + v + co;
  }
  word(min = 1, max = 2, r = Math.random) {
    const n = min + Math.floor(r() * (max - min + 1));
    let s = '';
    for (let i = 0; i < n; i++) s += (i === 1 && this.joiner && r() < 0.35 ? this.joiner : '') + this.syl(r);
    if (s.replace(/['-]/g, '').length < 2) s += this.vowels[0];
    return cap(s.slice(0, 11));
  }
  // names lengthen slightly as the culture matures
  personName(tier = 0, r = Math.random) { return this.word(1, tier < 2 ? 2 : 3, r); }
  lineage(r = Math.random) { return this.word(2, 2, r); }
  place(r = Math.random) { return this.word(2, 3, r); }
  // stable word for a key (discoveries, ages, factions)
  named(key, min = 2, max = 3) {
    if (!this.cache[key]) {
      let h = this.seed;
      for (const c of key) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
      this.cache[key] = this.word(min, max, mulberry32(h));
    }
    return this.cache[key];
  }
}

const ISLE_FORMS = ['{w}', '{w} Isle', 'Isle of {w}', '{w} Atoll', '{w} Reach', 'The {w} Shoals'];
export function makeIslandName(lang, r = Math.random) {
  return ISLE_FORMS[Math.floor(r() * ISLE_FORMS.length)].replace('{w}', lang.word(2, 2, r));
}
export function makeStarName(lang, r = Math.random) { return lang.word(2, 3, r); }
export function makeCivName(lang) { return 'The ' + lang.named('people', 2, 2); }
