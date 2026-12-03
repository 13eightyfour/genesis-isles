# Genesis Isles

**Watch it live:** https://13eightyfour.github.io/genesis-isles/

A cel-shaded, isometric Three.js simulation. Two beings wake on an island
with nothing — no words, no tools, no fire, only each other. Everything after
that is up to them, and you can only watch.

- **Fully automated.** Viewers can pan, zoom, rotate and click to inspect, but
  nothing they do changes the world. There are no speed controls, seeds or
  "new game" buttons.
- **Slow time.** One in-game day lasts 10 real minutes, so six pass every hour.
  A year is four days (one per season).
- **Persistent.** The worlds live on a server (a Google Cloud Run job started
  every 10 minutes) and keep going when nobody is watching. The page downloads the current state and
  replays it forward with the same dice and fixed steps as the server, so what
  you see matches what the server computes.
- **Nothing pre-determined.** No real-world history is used. There is no fixed
  tech tree and there are no borrowed era names. Every world generates its own
  language, and every person, place, discovery and age is named in it.
- **If they die out,** the chronicle records it and a new people awakens on the
  same world by itself a quarter of a day later.
- **One shared solar system, the Cradle.** Everyone who opens the link is given
  their own world around the same sun, with its own terrain and climate. Whether
  peoples ever discover each other is up to them:
  - with lenses they may see lights on another world;
  - with signals they may hear each other's voices;
  - once they can reach neighbouring worlds, they send crews.

  How a meeting goes comes from both sides' ideals and ruling factions: welcome
  and an exchange of knowledge, wariness, hostility, or plunder. A crew landing
  among a much younger people may be taken for gods. Colonists can also meet on
  the system's empty planets or around distant stars.

## How the world works

**Twelve species.** Each world of the Cradle grows a different kind of being:
round sproutlings, wobbling blobfolk, stilt-legged waders, mushroom folk,
six-legged insectfolk, tentacled shallows-dwellers, birdfolk, stoneborn,
tree folk, drifting floaters, serpentfolk and shaggy beastfolk. Species
differ in more than looks:
- body size, speed, how they move and their habits at rest;
- hunger, thirst, sleep and how much the cold hurts;
- lifespan, fertility and how often they are born in litters;
- which fields of knowledge come easily to them, their temperament, and
  which way evolution tends to push their genes;
- some live by night, and tree folk feed partly on sunlight.

So each world's history unfolds at its own pace and in its own direction.
Worlds 0–7 take the first eight species in `js/sim/species.js`; when a
world's people die out, the next people there is a different species.
Buildings are scaled to fit their builders.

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

**A wide world.** Every people starts on the same 96×96 home archipelago, at
the centre of a 192×192 ocean. Beyond a wide strait lie bigger lands: a few
continents and many isles, colder toward one pole and hotter toward the other,
harsher but richer in stone and metal than home. Better boats sail further,
and settlers are drawn to big, rich lands. Up to 2000 people per world.

**Fortune.** Every few days (about once an hour of real time) nature strikes
or gives somewhere in each world:
- hardships: storms, floods, wildfires, sickness, earthquakes, blight,
  predators and cold snaps;
- gifts: plentiful harvests, stranded sea creatures, migrating herds, fallen
  sky-metal, wonders in the sky, new plants, calm golden spells and caves of
  stone.

What can happen depends on where a settlement is and what it has. Small
peoples are spared the worst odds. Hardship teaches, as always: a wildfire
can show a people fire for the first time. The events are in `js/sim/fortune.js`.

**Sparks (owner's hand).** The server can apply a one-off event to one world,
`SPARK_WORLD` + `SPARK` (comma-separated fields, repeat one to go further).
`SPARK=maverick` instead raises one restless genius who thinks far beyond their people, gathers the curious and breaks away to found their own settlement. A spark of fields shows up as a happening in that world, the people make the breakthroughs
themselves, and any creed forbidding those fields breaks. Each spark only
ever applies once:

```
gcloud run jobs execute cradle-tick --region europe-west1 --update-env-vars=^:^SPARK_WORLD=1:SPARK=fire,water,water
```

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

## Linking everyone into the Cradle (Firebase)

GitHub Pages only serves files, so the browsers exchange news through a free
Firebase Realtime Database. Without one, each visitor's people still live in
the Cradle, but alone.

1. Go to https://console.firebase.google.com and click **Create a project**.
   Name it (for example `genesis-isles`). Google Analytics isn't needed.
2. In the project, open **Build → Realtime Database → Create Database**.
   Pick a location and choose **Start in locked mode**.
3. Open the **Rules** tab, replace everything with the contents of
   `firebase-rules.json`, and click **Publish**.
4. Copy the database URL shown on the **Data** tab. It looks like
   `https://genesis-isles-default-rtdb.europe-west1.firebasedatabase.app`.
5. Put that URL in `js/config.js` as `CRADLE_DB_URL`, then commit and push.
6. Set up the server on Google Cloud (see below). For the optional manual
   GitHub workflow, also add a Firebase service-account key as the repository
   secret `FIREBASE_SERVICE_ACCOUNT`.

## The server (keeping the Cradle alive)

`server/tick.js` runs as a **Cloud Run job** (`cradle-tick`, region
europe-west1) in the `genesis-isles` Google Cloud project. **Cloud Scheduler**
(`cradle-every-10-min`) starts it every 10 minutes. The job signs in to the
database with its own identity (`cradle-server@…`, Firebase Realtime Database
Admin), so no key is stored anywhere. Each run:
- loads every world;
- advances them together to the present, delivering news between them;
- starts a new people on any world that died out;
- saves everything back.

Browsers can only claim an empty world and create its founding moment; only
the server can change a world after that.

Every minute, each browser compares a fingerprint of its world with the
server's. If they differ (another world's crew arrived, or the browser's
floating-point maths differs slightly from the server's), it quietly loads
the server's copy.

To deploy a new version of the server after changing the simulation:

```bash
gcloud builds submit --region=europe-west1 --tag europe-west1-docker.pkg.dev/genesis-isles/cloud-run-source-deploy/cradle-tick:latest --service-account=projects/genesis-isles/serviceAccounts/cradle-builder@genesis-isles.iam.gserviceaccount.com --default-buckets-behavior=regional-user-owned-bucket .
```

```bash
gcloud run jobs update cradle-tick --region europe-west1 --image europe-west1-docker.pkg.dev/genesis-isles/cloud-run-source-deploy/cradle-tick:latest
```

The server and the site must run the same simulation code, so deploy the
server whenever you push changes under `js/sim/`.

The **Cradle** workflow in GitHub's Actions tab can also run the server by
hand, or **free a world** (enter its number, 0–7) so someone new can claim it.
It uses the `FIREBASE_SERVICE_ACCOUNT` secret.

To test locally:

```bash
node tools/mockdb.js 9099
```

```bash
CRADLE_DB_URL=http://localhost:9099 node server/tick.js
```

The database stores only short public summaries: names, ages, knowledge levels
and messages between worlds. There is no personal data and no login. Each world
is advanced by the server every 10 minutes. Once all 8 worlds are taken,
newcomers watch an existing one, and anyone can watch any inhabited world from
the star map.

To try it locally without Firebase, run `node tools/mockdb.js 9099`. Then in the
browser console run `localStorage.setItem('civsim-db', 'http://localhost:9099')`
and reload.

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
- `TIME_SCALE` — sim-seconds per real second (6 means a day lasts 10 minutes);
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
js/main.js           viewer: world clock, replay, fingerprint checks, local fallback
server/tick.js       the server that advances every world (Cloud Run job)
Dockerfile           container for the server (Node 26, matches Chrome's engine)
js/config.js         shared database address
js/net/              exchanges news with the other worlds (Firebase REST)
js/sim/              the simulation (no graphics; also runs in Node)
  sim.js             world state, settlements, discoveries, life events
  agent.js           people: genes, needs, ideals, minds
  species.js         the twelve kinds of being and how each one differs
  fortune.js         random disasters and gifts
  behaviors.js       decisions and actions
  knowledge.js       the nine domains of understanding
  factions.js        leaders, creeds, schisms, raids
  world.js           archipelago generation, biomes, A* paths
  space.js           the shared galaxy
  cradle.js          the shared solar system and contact between peoples
  names.js           per-world generated language
js/render/           Three.js: toon terrain, water, people, buildings, star map
js/ui/ui.js          panels, inspector, chronicle, charts
tools/               headless runner, per-species test runner, local server, mock database
```
