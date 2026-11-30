# Genesis Isles

**Watch it live:** https://13eightyfour.github.io/genesis-isles/

A cel-shaded, isometric Three.js simulation. Two beings wake on an island
with nothing — no words, no tools, no fire, only each other. Everything after
that is up to them, and you can only watch.

- **Fully automated.** Viewers can pan, zoom, rotate and click to inspect, but
  nothing they do changes the world. There are no speed controls, seeds or
  "new game" buttons.
- **Slow time.** One in-game day lasts one real hour. A year is four days (one
  per season). The world keeps living while the page is closed: when you
  return, the missed time (up to 24 days) is simulated.
- **Nothing pre-determined.** No real-world history is used. There is no fixed
  tech tree and there are no borrowed era names. Every world generates its own
  language, and every person, place, discovery and age is named in it.
- **If they die out,** the chronicle records it and a new world begins by itself
  a quarter of a day later.

## How the world works

**People.** Each person has:
- 13 heritable genes: vigour, strength, intellect, fertility, longevity,
  stature, cold tolerance, constitution, sociability, curiosity, charisma,
  empathy and aggression;
- needs: food, water, energy, warmth, company and purpose;
- four ideals: tradition↔progress, self↔community, reason↔faith and
  caution↔wanderlust;
- skills, a life dream, an interest, friendships and partners, and a running
  inner monologue.

Children inherit a blend of their parents' genes with random mutations, and
natural selection does the rest. Everyone descends from the first two, so
shared ancestry carries a genetic cost until the population grows.

**Knowledge emerges.** Understanding grows in nine broad domains: heat,
making, building, growing, the sea, thought, healing, the sky and community.
People gain insight from what they live through:
- shivering teaches heat and shelter;
- foraging teaches plants;
- sailing teaches the sea;
- sickness teaches healing;
- thinkers follow their own pains and curiosity.

When enough insight pools, someone has a breakthrough and names it. Which
fields advance first is different in every world. The only fixed structure is
physical plausibility: for example, metalworking needs a deep understanding
of heat.

**Independent minds and factions.** A charismatic person with strong
convictions may begin to preach. Their creed comes from their own ideals and
temperament:
- empathetic leaders preach sharing and healing;
- aggressive ones preach that the strong should take;
- some forbid whole fields of knowledge.

Followers join through sermons and friendships. A faction can take over a
settlement, break away in a schism to found its own, raid its neighbours, or
fade when its leader dies.

**From island to galaxy.** Settlements spread across the archipelago once
people can cross water. Eventually they launch satellites, crews and colony
ships, which you can follow on the star map.

## Running it

It is a static site. Serve the folder with any web server (ES modules don't
load from `file://`):

```bash
node tools/serve.js 8080
```

Then open http://localhost:8080. Three.js loads from the jsDelivr CDN, so
there is no build step.

## Publishing on GitHub Pages

1. Create a repository and push this folder to it.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, select `main`
   and `/ (root)`, then save.
4. After a minute the site is live at `https://<user>.github.io/<repo>/`.

The `.nojekyll` file makes GitHub serve the files as they are.

Each visitor's browser holds its own world, saved in `localStorage`.

## Tuning

Pacing lives in `js/sim/constants.js`:
- `DAY` — sim-seconds per day (3600 means one real hour);
- `TECH_COST_GROWTH` — how quickly discoveries get harder;
- `BASE_LIFESPAN`, `ADULT_AGE` and related life constants;
- `WANDERERS` — off by default; set it to `true` to let rare outsiders join in
  the early years.

To try out pacing without graphics, run the simulation headless:

```bash
node tools/headless.js 400 12345
```

The arguments are the number of days and the seed. A typical world takes
weeks to months of real time to reach the stars. That pace is deliberate.

## Layout

```
index.html           page + import map
css/style.css        parchment-style UI
js/main.js           real-time clock, autosave, catch-up, auto-restart
js/sim/              the simulation (no graphics; also runs in Node)
  sim.js             world state, settlements, discoveries, life events
  agent.js           people: genes, needs, ideals, minds
  behaviors.js       decisions and actions
  knowledge.js       the nine domains of understanding
  factions.js        leaders, creeds, schisms, raids
  world.js           archipelago generation, biomes, A* paths
  space.js           the galaxy
  names.js           per-world generated language
js/render/           Three.js: toon terrain, water, people, buildings, star map
js/ui/ui.js          panels, inspector, chronicle, charts
tools/               headless runner and local server
```
