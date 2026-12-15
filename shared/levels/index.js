import { gauntlet, stalls, canyon, sewer, throne } from './races.js';
import { crumpets, bidet, tag, fartball, lobby } from './arenas.js';
import { river, swamp, fjord, volcano, flush, niagara } from './rafts.js';

// rafts first: they are the main event, and menus list levels in this order
export const BUILDERS = { river, swamp, fjord, volcano, flush, niagara, gauntlet, stalls, canyon, crumpets, sewer, bidet, tag, fartball, throne, lobby };

export function buildLevel(id, seed) {
  const fn = BUILDERS[id];
  if (!fn) throw new Error('unknown level ' + id);
  return fn(seed);
}

/** Static info for menus (built once, the seed does not matter here). */
export const LEVELS = Object.keys(BUILDERS).filter((k) => k !== 'lobby').map((id) => {
  const L = buildLevel(id, 1);
  return { id, name: L.name, icon: L.icon, type: L.type, goal: L.goal, tip: L.tip, tipTouch: L.tipTouch, theme: L.theme, team: !!L.team, final: !!L.final, time: L.time };
});
export const LEVEL_IDS = LEVELS.map((l) => l.id);
export const RAFT_IDS = LEVELS.filter((l) => l.type === 'raft').map((l) => l.id);
