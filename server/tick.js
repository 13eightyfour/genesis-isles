// The Cradle's heartbeat. Run on a schedule (a Cloud Run job started every 10
// minutes by Cloud Scheduler; can also be run by hand from GitHub Actions):
// loads every world, advances them all together to "now" so that contact
// between them happens here, then saves them back. Browsers only watch.
//
//   FIREBASE_SERVICE_ACCOUNT  JSON key of a Firebase service account (admin access)
//   CRADLE_DB_URL             optional override of the database URL (e.g. a local mock)
//   RELEASE_WORLD             optional world index (0-7) to clear before running
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Simulation } from '../js/sim/sim.js';
import { CRADLE_WORLDS } from '../js/sim/cradle.js';
import { FIXED_DT, RESTART_AFTER, DAY } from '../js/sim/constants.js';
import { CRADLE_DB_URL } from '../js/config.js';

const DB = (process.env.CRADLE_DB_URL || CRADLE_DB_URL).replace(/\/+$/, '');
const MAX_RUN = DAY * +(process.env.MAX_RUN_DAYS || 3); // most sim time one run will advance a world (catches up over several runs after an outage)
const BUDGET = 1000 * +(process.env.MAX_RUN_SECONDS || 0); // stop advancing after this much real time and save what was done (0 = no limit)
const SLICE = 600;               // worlds advance together in slices this long, exchanging news between slices
const CACHE = path.resolve('.cradle-cache');
const t0 = Date.now();

// ---------------------------------------------------------------- auth
const b64url = (b) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const ON_GCP = !!(process.env.CLOUD_RUN_JOB || process.env.K_SERVICE);
const SCOPES = 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email';

async function accessToken() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw && ON_GCP) {
    // on Google Cloud: use the job's own identity, no key needed
    const r = await fetch(`http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token?scopes=${SCOPES.replace(' ', ',')}`,
      { headers: { 'Metadata-Flavor': 'Google' } });
    if (!r.ok) throw new Error(`metadata token failed: ${r.status} ${await r.text()}`);
    return (await r.json()).access_token;
  }
  if (!raw) return null;
  const sa = JSON.parse(raw);
  const iat = Math.floor(Date.now() / 1000);
  const claim = { iss: sa.client_email, aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600,
    scope: SCOPES };
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify(claim))}`;
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key);
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(sig)}` }),
  });
  if (!r.ok) throw new Error(`token request failed: ${r.status} ${await r.text()}`);
  return (await r.json()).access_token;
}

let TOKEN = null;
async function db(method, p, body, query = '') {
  const q = [query, TOKEN ? `access_token=${TOKEN}` : ''].filter(Boolean).join('&');
  const url = `${DB}/cradle/${p}.json${q ? `?${q}` : ''}`;
  // every call here is safe to repeat; retry when a connection drops (pooled
  // connections go stale while the worlds are being advanced)
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      if (r.ok) return r.json();
      if (r.status < 500 || attempt >= 4) throw new Error(`${method} ${p}: ${r.status} ${await r.text()}`);
    } catch (e) {
      if (attempt >= 4 || /^(GET|PUT|PATCH|DELETE) /.test(e.message)) throw e;
    }
    await new Promise((res) => setTimeout(res, 1500 * attempt));
  }
}

const encode = (obj) => zlib.gzipSync(JSON.stringify(obj), { level: 9 }).toString('base64');
const decode = (str) => JSON.parse(zlib.gunzipSync(Buffer.from(str, 'base64')).toString('utf8'));
const sameStamp = (a, b) => a && b && a.t === b.t && a.sum === b.sum && a.worldNo === b.worldNo;

function readCache(i) {
  try { return { stamp: JSON.parse(fs.readFileSync(path.join(CACHE, `stamp-${i}.json`), 'utf8')), state: fs.readFileSync(path.join(CACHE, `state-${i}.b64`), 'utf8') }; }
  catch { return null; }
}
function writeCache(i, stamp, state) {
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(path.join(CACHE, `stamp-${i}.json`), JSON.stringify(stamp));
  fs.writeFileSync(path.join(CACHE, `state-${i}.b64`), state);
}

// ---------------------------------------------------------------- main
async function main() {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT && !process.env.CRADLE_DB_URL && !ON_GCP) {
    console.log('No FIREBASE_SERVICE_ACCOUNT secret yet — nothing to do. See README → "Linking everyone into the Cradle".');
    return;
  }
  TOKEN = await accessToken();
  const now = Date.now();
  // maintenance: free a world (its people are removed and anyone may claim it)
  const rel = process.env.RELEASE_WORLD;
  if (rel !== undefined && rel !== '' && /^[0-7]$/.test(rel)) {
    await db('DELETE', `worlds/${rel}`);
    await db('DELETE', `state/${rel}`);
    await db('DELETE', `stamp/${rel}`);
    for (const f of [`stamp-${rel}.json`, `state-${rel}.b64`]) fs.rmSync(path.join(CACHE, f), { force: true });
    console.log(`world ${rel} released`);
  }
  const stamps = (await db('GET', 'stamp')) || {};
  const present = (await db('GET', 'state', undefined, 'shallow=true')) || {};
  const sims = {};
  for (let i = 0; i < CRADLE_WORLDS; i++) {
    const st = stamps[i];
    if (!st && !present[i]) continue; // a founded world without a stamp (interrupted upload) is still loaded
    const cached = readCache(i);
    let str = sameStamp(cached?.stamp, st) ? cached.state : null;
    if (!str) str = await db('GET', `state/${i}`);
    if (!str) continue;
    try {
      const sim = Simulation.deserialize(decode(str));
      sim.authoritative = true;
      sims[i] = sim;
    } catch (e) { console.error(`world ${i} could not be loaded:`, e.message); }
  }
  // a one-off spark for one world, at its owner's request: SPARK_WORLD=1 SPARK=fire,water,water
  const sw = process.env.SPARK_WORLD, sd = (process.env.SPARK || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (sw !== undefined && /^[0-7]$/.test(sw) && sd.length && sims[sw]) {
    const s = sims[sw];
    const done = s.withContext(() => s.spark(`${s.worldNo}:${sd.join(',')}`, sd));
    console.log(done ? `world ${sw}: spark of ${sd.join(', ')} — now ${JSON.stringify(s.knowledge.levels)}` : `world ${sw}: that spark already happened`);
  }
  const ids = Object.keys(sims).map(Number);
  console.log(`loaded ${ids.length} world(s): ${ids.join(', ') || 'none'}`);

  // advance all worlds together
  const target = {};
  for (const i of ids) {
    const s = sims[i];
    const want = Math.min(s.targetTime(now), s.time + MAX_RUN);
    target[i] = s.time + Math.max(0, Math.floor((want - s.time) / FIXED_DT)) * FIXED_DT;
  }
  let msgN = 0;
  for (;;) {
    let moved = false;
    const summaries = {};
    for (const i of ids) summaries[i] = sims[i].contacts.summary();
    for (const i of ids) {
      const s = sims[i];
      s.neighbors = Object.fromEntries(Object.entries(summaries).filter(([j]) => +j !== i));
      const end = Math.min(target[i], s.time + SLICE);
      while (s.time + FIXED_DT <= end + 1e-6) { s.step(FIXED_DT); s.events.length = 0; moved = true; }
    }
    // deliver news between worlds
    for (const i of ids) {
      for (const m of sims[i].outbox.splice(0)) {
        const to = sims[m.to];
        if (to) to.withContext(() => to.contacts.receive({ ...m, id: `${now}-${msgN++}` }));
      }
    }
    if (!moved) break;
    if (BUDGET && Date.now() - t0 > BUDGET) { console.log('out of time for this run; saving progress so far'); break; }
  }

  // a people that died out is followed by a new one on the same world
  for (const i of ids) {
    const s = sims[i];
    if (s.extinct && s.time - (s.extinctAt ?? s.time) > RESTART_AFTER) {
      const fresh = Simulation.newGame(undefined, { planet: i, worldNo: (s.worldNo || 1) + 1 });
      sims[i] = Simulation.deserialize(JSON.parse(JSON.stringify(fresh.serialize())));
      console.log(`world ${i}: a new people awakens (world ${sims[i].worldNo})`);
    }
  }

  // save
  for (const i of ids) {
    const s = sims[i];
    const stamp = { t: s.time, sum: s.checksum(), worldNo: s.worldNo || 1, at: now };
    const state = encode(s.serialize());
    await db('PUT', `state/${i}`, state);
    await db('PUT', `stamp/${i}`, stamp);
    await db('PATCH', `worlds/${i}`, { ...s.contacts.summary(), lastTick: now });
    writeCache(i, stamp, state);
    console.log(`world ${i}: ${s.civName} · year ${s.year + 1} · pop ${s.agents.length} · ${(state.length / 1024).toFixed(0)}KB`);
  }
  await db('PATCH', 'meta', { lastTick: now, worlds: ids.length });
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

main().catch((e) => { console.error(e); process.exit(1); });
