// The comedy department.
const p = (a) => a[Math.floor(Math.random() * a.length)];
export const LINES = {
  finish: ['{a} crossed the line cheeks first', '{a} made it. The air did not.', '{a} qualifies, against medical advice', '{a} arrived with the wind behind them', '{a} is home. Open a window.'],
  fell: ['{a} went down like a bad curry', '{a} has been flushed', '{a} ran out of floor', '{a} discovered gravity', '{a} took the express route down', '{a} believed in themselves. Incorrectly.'],
  exploded: ['{a} held it in too long', '{a} popped off. Permanently.', '{a} is now a smell', '{a} was the bomb. Literally.'],
  afk: ['{a} fell asleep on the toilet', '{a} went to get snacks. Bold strategy.'],
  'rage quit': ['{a} left to "check the oven"', '{a} silently but deadly disconnected'],
  cork: ['{b} corked {a}. Medically unwise.', '{a} has been plugged by {b}', '{b} put a stop to {a}'],
  goal: ['{a} with a thunderous rear-ender!', 'GOOOAL! {a} from deep, deep inside', '{a} bends it like baked beans'],
  own: ['{a} scored. For the wrong team.', '{a}, that is YOUR goal. Yours.'],
  pass: ['{a} passed the gas to {b}', '{b}, {a} has a gift for you', '{a} blamed it on {b}'],
  knock: ['Right in the dignity!', 'Bonk.', 'That will leave a mark', 'Ouch. My everything.', 'Physics 1, you 0'],
  blast: ['Someone let one rip', 'Crop-dusted!', 'You have been gassed', 'Who did that?!'],
  locked: ['Occupied!', 'Somebody is in there!', 'Wrong stall, hero', 'Locked. Knock first.'],
  respawn: ['Try the part with the floor', 'Refreshed. Mostly.', 'The toilet spat you back out', 'Again, but with feeling'],
  go: ['LET IT RIP!', 'CHEEKS OUT!', 'TOOT TOOT!', 'BOMBS AWAY!', 'RELEASE THE BEANS!'],
  win: ['King of the Cheeks!', 'A legend in their own lunchtime!', 'The smell of victory!', 'Undisputed heavyweight chump!'],
  sync: ['SYNCHRO TOOT!', 'IN PERFECT HARMONY!', 'THE FAMILY THAT TOOTS TOGETHER!'],
  boom: ['KABOOM!', 'WHO LIT A MATCH?!', 'NATURAL GAS!', 'THAT WAS A BIG ONE!', 'SWAMP THING!'],
  chomp: ['CHOMP!', 'Snack time!', 'It likes beans!', 'See you later, alligator!'],
  smash: ['ICE BREAKER!', 'SMASH!', 'Cracked one!', 'Cool entrance!'],
  jet: ['HOT BUNS!', 'RING OF FIRE!', 'SPICY!', 'VINDALOOOOO!'],
  land: ['SPLASHDOWN!', 'WHEEEEE!', 'BELLY FLOP!', 'Perfect 10!'],
  flushed: ['Now wash your hands', 'Round and round you go', 'You should have gone before we left', 'Please keep farting'],
  load: ['Soaking the beans…', 'Greasing the sweepers…', 'Calibrating cheek physics…', 'Opening a window…', 'Asking who dealt it…', 'Fluffing the whoopee cushions…'],
};
export const line = (k, a = '', b = '') => p(LINES[k] || LINES.fell).replaceAll('{a}', a).replaceAll('{b}', b);
