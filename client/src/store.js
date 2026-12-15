// Local profile: name, locker, coins, settings. Survives refreshes via localStorage.
import { COSMETICS, cleanCos, randomCos } from '@shared/cosmetics.js';

const KEY = 'tootle-royale-v1';
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
const NAMES = ['Gusty', 'Windy', 'Beany', 'Tooty', 'Cheeky', 'Puffy', 'Breezy', 'Squeaky', 'Rumbly', 'Bubbly'], N2 = ['Bottom', 'Beans', 'Cheeks', 'Biscuit', 'Trumpet', 'Whiff', 'Nugget', 'Pickle', 'Burrito', 'Waffle'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

function load() {
  let d = {}; try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* corrupted or blocked storage: start fresh */ }
  const free = Object.entries(COSMETICS).flatMap(([c, l]) => l.filter((i) => !i.cost).map((i) => `${c}:${i.id}`)), base = randomCos(); for (const k of Object.keys(COSMETICS)) if (COSMETICS[k].find((i) => i.id === base[k])?.cost) base[k] = COSMETICS[k][0].id;
  return {
    name: typeof d.name === 'string' && d.name ? d.name.slice(0, 16) : `${pick(NAMES)} ${pick(N2)}`.slice(0, 16), cos: cleanCos(d.cos || base), coins: d.coins | 0, crowns: d.crowns | 0, xp: d.xp | 0, games: d.games | 0, toots: d.toots | 0, owned: [...new Set([...(Array.isArray(d.owned) ? d.owned : []), ...free])],
    set: { quality: 'auto', master: 0.8, sfx: 0.9, music: 0.6, sens: 1, invert: false, shake: true, ...(d.set || {}) }, seenHelp: !!d.seenHelp, raftOk: !!d.raftOk,
  };
}
export const me = load();
// one token per tab, so two tabs on one PC are two players, yet a refresh reconnects
export const token = (() => { try { let t = sessionStorage.getItem('tootle-token'); if (!t) sessionStorage.setItem('tootle-token', t = uid()); return t; } catch { return uid(); } })();
export function save() { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch { /* private mode */ } }
export const level = (xp = me.xp) => { let l = 1, need = 150; while (xp >= need) { xp -= need; l++; need = 150 + l * 50; } return { l, k: xp / need }; };
export function reward(pts, won) { const c = Math.round(pts * 0.5) + (won ? 60 : 0); me.coins += c; me.xp += pts + 25; me.games++; if (won) me.crowns++; save(); return c; }
export const owns = (cat, id) => me.owned.includes(`${cat}:${id}`);
export function buy(cat, item) { if (owns(cat, item.id)) return true; if (me.coins < item.cost) return false; me.coins -= item.cost; me.owned.push(`${cat}:${item.id}`); save(); return true; }
