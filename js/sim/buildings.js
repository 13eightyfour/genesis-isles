// Building definitions. Availability comes from discoveries that unlock each type. "home" is special: its look/capacity comes from HOME_STYLES.
// perPop: how many people each extra copy serves (0 = one per settlement).
// minPop: settlement size before it is considered. capital: only in the first settlement.
export const BUILDINGS = {
  campfire:   { name: 'Firepit',        cost: { wood: 3 },                          time: 40,  perPop: 0,  minPop: 0,  ring: [0, 1] },
  home:       { name: 'Dwelling',            cost: null,                                 time: 0,   ring: [2, 12] },
  granary:    { name: 'Storehouse',         cost: { wood: 14, stone: 6 },               time: 160, perPop: 35, minPop: 5,  ring: [2, 6], storage: 160 },
  shrine:     { name: 'Gathering Stone',          cost: { wood: 4, stone: 12 },               time: 150, perPop: 0,  minPop: 6,  ring: [3, 7] },
  farm:       { name: 'Field',            cost: { wood: 6 },                          time: 90,  ring: [4, 16], flat: true },
  pen:        { name: 'Pen',      cost: { wood: 16 },                         time: 120, perPop: 22, minPop: 10, ring: [5, 14] },
  mine:       { name: 'Mine',            cost: { wood: 20, stone: 6 },               time: 200, perPop: 40, minPop: 12, ring: [3, 16], hilly: true },
  workshop:   { name: 'Workshop',        cost: { wood: 16, stone: 12 },              time: 180, perPop: 45, minPop: 10, ring: [2, 8] },
  dock:       { name: 'Jetty',            cost: { wood: 20 },                         time: 160, perPop: 0,  minPop: 8,  ring: [1, 20], shore: true },
  library:    { name: 'Archive',         cost: { wood: 18, stone: 30 },              time: 260, perPop: 0,  minPop: 14, ring: [2, 9], research: 1.25 },
  market:     { name: 'Market',          cost: { wood: 24, stone: 16 },              time: 220, perPop: 0,  minPop: 16, ring: [1, 6], storage: 120 },
  forge:      { name: 'Smelter',           cost: { stone: 30, ore: 8 },                time: 240, perPop: 0,  minPop: 18, ring: [3, 10] },
  temple:     { name: 'Great Hall',          cost: { stone: 50, wood: 20 },              time: 320, perPop: 0,  minPop: 25, ring: [2, 8] },
  university: { name: 'Academy',      cost: { stone: 60, wood: 30, goods: 10 },   time: 380, perPop: 0,  minPop: 30, ring: [3, 10], research: 1.5 },
  factory:    { name: 'Works',         cost: { stone: 50, ore: 25 },               time: 360, perPop: 50, minPop: 30, ring: [8, 18] },
  powerplant: { name: 'Power Station',   cost: { stone: 60, ore: 30 },               time: 400, perPop: 0,  minPop: 35, ring: [9, 20] },
  lab:        { name: 'Laboratory',    cost: { stone: 50, ore: 30, goods: 25 },    time: 400, perPop: 70, minPop: 35, ring: [3, 12], research: 2.0 },
  launchpad:  { name: 'Launch Pad',      cost: { stone: 80, ore: 60, goods: 40 },    time: 600, perPop: 0,  minPop: 40, ring: [10, 26], capital: true },
  spaceport:  { name: 'Spaceport',       cost: { stone: 120, ore: 90, goods: 60 },   time: 800, perPop: 0,  minPop: 50, ring: [8, 26], capital: true },
};

export const BUILD_ORDER = ['campfire', 'granary', 'shrine', 'mine', 'workshop', 'dock', 'library', 'market', 'pen', 'forge',
  'temple', 'university', 'factory', 'powerplant', 'lab', 'launchpad', 'spaceport'];
