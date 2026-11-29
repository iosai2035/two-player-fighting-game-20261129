// Ember Clash — every tuning number in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
//
// Frame data is the heart of a fighting game. Every attack is a table of phases:
//   startup — wind-up frames, no hitbox, the opponent can react;
//   active  — hitbox on, the frames where the move can connect;
//   recovery — the attacker is open again.
// Damage, hitstun (how long the victim cannot act), blockstun, knockback and hitstop are
// all per move, so each move feels different and each fighter plays differently.

export const FIELD = { width: 1280, height: 720, groundY: 620 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A press stays usable this many steps after it lands, so an attack pressed a hair early
 *  still comes out the moment the fighter can act (input buffering, 4-8 frames is standard). */
export const INPUT_BUFFER_FRAMES = 6;

/** Rounds are best of three; the clock counts down from here. */
export const ROUND_TIME = 60;
export const ROUNDS_TO_WIN = 2;

/** Seconds the "ROUND n — FIGHT!" intro holds before the clock starts. */
export const INTRO_SECONDS = 1.1;
/** Seconds the round-end banner stays up before the next round begins. */
export const ROUND_END_SECONDS = 2.4;

/** How far apart the fighters stand when a round begins. */
export const SPAWN_GAP = 320;

/** Body size every fighter shares (hurtbox / pushbox); art is drawn around it. */
export const BODY = { width: 64, height: 132, crouchHeight: 88 };

export const MOVE = {
  walkSpeed: 260,
  dashSpeed: 620,
  dashTime: 0.16,
  jumpSpeed: 760,
  gravity: 2100,
  /** Pixels per second of knockback applied to a grounded victim. */
  knockback: 260,
};

export const METER = {
  max: 100,
  onHitDealt: 9,
  onHitTaken: 6,
  onBlock: 4,
  specialCost: 50,
  /** Passive trickle so a passive round still reaches a special eventually. */
  passivePerSecond: 1.2,
};

/**
 * One move's frame data. `hit` is the attack box relative to the fighter's front foot,
 * facing right; the engine mirrors it for the fighter facing left. `dmg` is health lost
 * on a clean hit, `chip` the smaller loss through a block, `hitstun`/`blockstun` the frames
 * the victim cannot act, `kb` the knockback, `stop` the hitstop freeze in frames.
 */
export const MOVES = {
  jab: {
    name: 'Ember Jab',
    startup: 4, active: 3, recovery: 8,
    hit: { x: 26, y: -118, w: 62, h: 26 },
    dmg: 5, chip: 1, hitstun: 10, blockstun: 7, kb: 60, stop: 3, meter: 7,
  },
  heavy: {
    name: 'Roundhouse',
    startup: 11, active: 4, recovery: 16,
    hit: { x: 22, y: -108, w: 96, h: 30 },
    dmg: 11, chip: 2, hitstun: 16, blockstun: 11, kb: 240, stop: 6, meter: 12,
  },
  air: {
    name: 'Dive Kick',
    startup: 3, active: 6, recovery: 10,
    hit: { x: 20, y: -40, w: 66, h: 44 },
    dmg: 8, chip: 1, hitstun: 14, blockstun: 9, kb: 180, stop: 5, meter: 9,
  },
  uppercut: {
    name: 'Rising Uppercut',
    startup: 7, active: 5, recovery: 20,
    hit: { x: 18, y: -168, w: 60, h: 76 },
    dmg: 13, chip: 2, hitstun: 19, blockstun: 12, kb: 320, stop: 8, meter: 14,
  },
  special: {
    name: 'Fireball',
    startup: 14, active: 2, recovery: 18,
    hit: null,
    dmg: 0, chip: 0, hitstun: 0, blockstun: 0, kb: 0, stop: 0, meter: 0,
  },
};

/** The projectile a special throws: speed, size, damage, hitstun and life in seconds. */
export const PROJECTILE = {
  width: 46, height: 34, speed: 540, dmg: 9, chip: 2,
  hitstun: 14, blockstun: 10, kb: 170, stop: 5, life: 2.2,
};

/**
 * The two fighters. Same engine, different numbers and different art, so the match-up is
 * a real choice: Ember hits harder and walks slower; Gale is faster with longer reach but
 * lighter hits. `uppercut` and `special` are the same slots with each fighter's own flavour.
 */
export const FIGHTERS = {
  ember: {
    id: 'ember',
    name: 'EMBER',
    title: 'The Flame Brawler',
    walkSpeed: 240,
    jumpSpeed: 740,
    hp: 100,
    palette: { skin: '#e8a06a', skinDark: '#c97e4a', cloth: '#d8442a', clothDark: '#8f1f14', trim: '#ffb347', hair: '#ff7a1a', glow: '#ff9d00' },
    jab: { ...MOVES.jab, name: 'Ember Jab' },
    heavy: { ...MOVES.heavy, name: 'Cinder Roundhouse' },
    air: { ...MOVES.air, name: 'Meteor Dive' },
    uppercut: { ...MOVES.uppercut, name: 'Volcano Uppercut' },
    special: { ...MOVES.special, name: 'Fireball' },
    projectileColor: '#ff7a1a',
    projectileCore: '#ffd23e',
  },
  gale: {
    id: 'gale',
    name: 'GALE',
    title: 'The Wind Duelist',
    walkSpeed: 300,
    jumpSpeed: 800,
    hp: 100,
    palette: { skin: '#e9c39a', skinDark: '#b98d5f', cloth: '#1f8fa8', clothDark: '#0f5566', trim: '#a5f2e4', hair: '#e8f6ff', glow: '#5fe3d0' },
    jab: { ...MOVES.jab, name: 'Zephyr Jab', startup: 3, recovery: 7, hit: { x: 26, y: -118, w: 74, h: 24 }, dmg: 4, hitstun: 9, blockstun: 6 },
    heavy: { ...MOVES.heavy, name: 'Tempest Kick', startup: 9, recovery: 14, hit: { x: 22, y: -108, w: 108, h: 28 }, dmg: 9, hitstun: 15, blockstun: 10 },
    air: { ...MOVES.air, name: 'Gale Dive', dmg: 7, hitstun: 13 },
    uppercut: { ...MOVES.uppercut, name: 'Skyward Cut', startup: 6, recovery: 18, dmg: 11, hitstun: 17 },
    special: { ...MOVES.special, name: 'Cyclone Bolt' },
    projectileColor: '#37c8e8',
    projectileCore: '#d8fbff',
  },
};

export const PALETTE = {
  backdrop: '#0d0a14',
  skyTop: '#2b1a4d',
  skyMid: '#7a2d4d',
  skyLow: '#e0703a',
  sun: '#ffd98a',
  mountainFar: '#4a2b5e',
  mountainNear: '#33203f',
  ground: '#3a2a33',
  groundTop: '#5a4038',
  torch: '#ff9d2e',
  panel: '#171223',
  panelEdge: '#3d2c5c',
  text: '#f5eedd',
  muted: '#b8a8c8',
  gold: '#ffc94d',
  p1: '#ff5a3c',
  p2: '#37c8e8',
  meter: '#ffd23e',
  meterEmpty: '#2c2140',
  hpFull: '#7ee081',
  hpMid: '#ffc94d',
  hpLow: '#ff4d4d',
  chip: '#8f7fb0',
};

export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'ember-clash.best';
