// Everything a designer might want to tweak lives here.
export const GAME_NAME = 'Tootle Royale';
export const TAGLINE = 'Let it rip. Together.';

export const STEP = 1 / 60;          // fixed physics step (client + server bots)
export const TICK_HZ = 30;           // server tick / snapshot rate
export const INTERP_DELAY = 0.1;     // seconds remote players are rendered in the past
export const MAX_PLAYERS = 16;
export const CODE_LEN = 4;
export const COUNTDOWN = 3.6;        // seconds of 3-2-1 before control is given

export const PHASE = { LOBBY: 'lobby', INTRO: 'intro', PLAY: 'play', OUTRO: 'outro', RESULTS: 'results', PODIUM: 'podium' };
export const READY_TIME = 5;         // countdown once everybody in the lobby is ready
export const PUBLIC_WAIT = 45;       // strangers only: how long one person who is not ready can hold up a public room
export const LOAD_WAIT = 12;         // how long a round waits for somebody whose level is still loading
export const INTRO_TIME = 6.5;
export const OUTRO_TIME = 3.2;
export const RESULTS_TIME = 7;
export const PODIUM_TIME = 13;

// Player body: a capsule made of three overlapping spheres.
export const BODY = { r: 0.5, h: 1.8, centers: [0.5, 0.9, 1.3] };

export const MOVE = {
  speed: 8.6, turboSpeed: 14.2, accel: 62, airAccel: 24, iceAccel: 9,
  jump: 10.4, gUp: 25, gDown: 33, maxFall: 34,
  fartJump: 10.6, fartJumpCost: 24, fartJumpPush: 3.2,
  turboDrain: 34, turboThrust: 46,
  regen: 7, regenGround: 12,
  diveFwd: 7.5, diveUp: 4.6, diveCost: 0,
  coyote: 0.11, buffer: 0.13,
  blastCost: 45, blastCd: 2.2, blastR: 6.2, blastPower: 15.5,
};

// Player animation / control state, sent over the wire.
export const ST = { RUN: 0, AIR: 1, DIVE: 2, TUMBLE: 3, GETUP: 4, RAFT: 5, OUT: 6, DONE: 7 };
// One-shot actions, so remote clients can replay the sound + particles.
export const ACT = { NONE: 0, JUMP: 1, FARTJUMP: 2, DIVE: 3, BOUNCE: 4, BUMP: 5, KNOCK: 6, RESPAWN: 7, SPLASH: 8, STOMP: 9, POP: 10, LAND: 11 };
export const FLAG = { GROUND: 1, TURBO: 2, MEGA: 4, CORK: 8, MOVING: 16, BOMB: 32 };

export const TEAMS = [
  { name: 'Team Beans', color: '#ff4d6d' },
  { name: 'Team Sprouts', color: '#2ec4ff' },
  { name: 'Team Cabbage', color: '#7ddc3a' },
  { name: 'Team Onion', color: '#ffb21e' },
];

export const DEFAULT_SETTINGS = {
  mode: 'party',          // 'party' = points, nobody sits out. 'knockout' = last toot standing.
  rounds: 5,
  bots: 5,
  botSkill: 1,            // 0 clueless, 1 decent, 2 sweaty
  public: false,
  maxPlayers: 12,
  levels: null,           // null = all levels enabled, otherwise array of ids
};

export const EMOTES = [
  { id: 'dance', icon: '🕺', name: 'Groove' },
  { id: 'twerk', icon: '🍑', name: 'Cheek Clap' },
  { id: 'laugh', icon: '😂', name: 'LOL' },
  { id: 'cry', icon: '😭', name: 'Sob' },
  { id: 'wave', icon: '👋', name: 'Wave' },
  { id: 'flex', icon: '💪', name: 'Flex' },
];

export const BOT_NAMES = [
  'Sir Toots-a-Lot', 'Gaseous Clay', 'Windy Wendy', 'Beanjamin', 'Fartholomew', 'Pootin Tootin',
  'Silent Bob', 'Deadly Debbie', 'Gust Busters', 'Tootankhamun', 'Cheeky Nando', 'Ripley Rips',
  'Fartin Scorsese', 'Methane Mike', 'Guff Daddy', 'Barry Burrito', 'Brussel Crowe', 'Whiff Cipher',
  'Pootie Pie', 'Stinkerbell', 'Colon Powell', 'Duke of Puke', 'Air Biscuit', 'Cabbage Patch Ken',
  'Trouser Trumpet', 'Gassy McGasface', 'Odor Eater', 'Captain Rumble', 'Breezy Cheeks', 'Lil Squeak',
];
