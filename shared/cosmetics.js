// Locker contents. `cost` is in Bean Coins, earned by playing. 0 = owned from the start.
export const COLORS = ['#ff5fa2', '#ff4d4d', '#ff9f1c', '#ffd23f', '#7ddc3a', '#1fc8a9', '#2ec4ff', '#4f6bff', '#a855f7', '#f5f5f5', '#7a5230', '#2b2b3b'];

const it = (id, name, cost = 0) => ({ id, name, cost });

export const COSMETICS = {
  char: [it('bean', 'Bean'), it('hippo', 'Hippo'), it('pig', 'Piglet'), it('frog', 'Frog', 150), it('bear', 'Bear', 150), it('cow', 'Cow', 250), it('skunk', 'Skunk', 400), it('ghost', 'Ghost', 600)],
  pattern: [it('plain', 'Plain'), it('belly', 'Belly'), it('stripes', 'Stripes'), it('dots', 'Dots', 80), it('undies', 'Undies', 120), it('camo', 'Camo', 160), it('stars', 'Stars', 200), it('gold', 'Solid Gold', 1500)],
  hat: [it('none', 'None'), it('party', 'Party Hat'), it('cone', 'Traffic Cone'), it('roll', 'Toilet Roll', 60), it('propeller', 'Propeller', 100), it('chef', 'Chef Hat', 120), it('tophat', 'Top Hat', 180), it('cowboy', 'Cowboy', 200), it('viking', 'Viking', 260), it('plunger', 'Plunger', 300), it('duck', 'Duck Friend', 350), it('halo', 'Halo', 500), it('crown', 'Crown', 1200)],
  face: [it('none', 'None'), it('shades', 'Shades'), it('nerd', 'Nerd Specs'), it('tash', 'Moustache', 70), it('monocle', 'Monocle', 110), it('mask', 'Gas Mask', 220), it('clown', 'Clown Nose', 90), it('star', 'Star Shades', 260)],
  fart: [it('#9be04a', 'Classic Green'), it('#ff8ad8', 'Bubblegum'), it('#b07bff', 'Grape', 60), it('#5fd7ff', 'Minty', 60), it('#ffb02e', 'Curry', 80), it('#8a5a35', 'Serious Brown', 120), it('#ff4d3d', 'Vindaloo', 200), it('rainbow', 'Rainbow', 700)],
  sound: [it('classic', 'The Classic'), it('squeak', 'Squeaker'), it('ripper', 'The Ripper'), it('wet', 'Risky One', 60), it('tuba', 'Tuba', 100), it('duck', 'Duck Call', 140), it('moto', 'Motorbike', 180), it('robot', 'Robot', 240)],
};

export const DEFAULT_COS = { char: 'bean', color: '#ff5fa2', color2: '#ffffff', pattern: 'belly', hat: 'none', face: 'none', fart: '#9be04a', sound: 'classic' };

export function cleanCos(c) {
  const out = { ...DEFAULT_COS };
  if (!c || typeof c !== 'object') return out;
  for (const k of Object.keys(COSMETICS)) if (COSMETICS[k].some((i) => i.id === c[k])) out[k] = c[k];
  for (const k of ['color', 'color2']) if (COLORS.includes(c[k]) || c[k] === '#ffffff') out[k] = c[k];
  return out;
}

export function randomCos(rand = Math.random) {
  const p = (a) => a[Math.floor(rand() * a.length)], c = {};
  for (const k of Object.keys(COSMETICS)) c[k] = p(COSMETICS[k].filter((i) => i.cost < 1000)).id;
  c.color = p(COLORS); c.color2 = p(COLORS.filter((x) => x !== c.color));
  if (rand() < 0.35) c.hat = 'none'; if (rand() < 0.5) c.face = 'none';
  return c;
}
