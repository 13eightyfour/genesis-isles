// ============================================================================
//  Simulation constants — tweak these to change the pacing of the world.
// ============================================================================

// ----- Time -----------------------------------------------------------------
// The simulation runs in "sim-seconds"; a day is 3600 of them. TIME_SCALE
// sim-seconds pass per real second, so with 6 a day lasts 10 real minutes
// (six days every hour). All balance is defined in sim-seconds, so changing
// TIME_SCALE changes only how fast the world runs, not how it behaves.
export const DAY = 3600;
export const TIME_SCALE = 6;
// The world always advances in fixed steps of this many sim-seconds, so the
// server and every browser compute exactly the same history.
export const FIXED_DT = 2;
export const DAYS_PER_YEAR = 4;            // one season per day
export const YEAR = DAY * DAYS_PER_YEAR;
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

// The world runs by itself at a fixed pace; viewers can only watch.
// Offline fallback only (no shared server): while the page is closed the world
// keeps living; on return missed time is simulated up to this many days.
export const CATCHUP_MAX_DAYS = 72;

// If a people dies out, a new world begins on its own after this long.
export const RESTART_AFTER = DAY * 0.25;

// ----- World ----------------------------------------------------------------
export const MAP_SIZE = 96;                 // the home archipelago every world starts with
export const WORLD_SIZE = 192;              // the whole world: the home islands sit at its centre, wider lands lie beyond the sea
export const WATER_LEVEL = 3;              // tile heights below this are sea
export const MAX_AGENTS = 2000;            // living agents simulated on the home world

// ----- Life -----------------------------------------------------------------
export const TODDLER_AGE = 3;              // years
export const ADULT_AGE = 14;
export const BASE_LIFESPAN = 46;           // modified by genes and technology
export const PREGNANCY = 0.75 * YEAR;
export const BIRTH_COOLDOWN = 1.8 * YEAR;
export const FERTILE_END = 44;             // base, shifted by longevity gene

// Everyone descends from the first two. Their children must find partners
// among each other, and shared ancestry carries a genetic cost (lower
// constitution and fertility, higher infant mortality) that fades as the
// population grows. Set true to let rare outsiders emerge from the mists in
// the early years instead (can also be toggled when starting a new world).
export const WANDERERS = false;

// ----- Knowledge ------------------------------------------------------------
export const RESEARCH_SCALE = 1.0;         // global multiplier on knowledge gain
export const TECH_COST_BASE = 16;
export const TECH_COST_GROWTH = 3.0;       // cost multiplier per era

// ----- Rendering helpers shared with the sim ---------------------------------
export const STEP_HEIGHT = 0.42;           // world units per terrain level
