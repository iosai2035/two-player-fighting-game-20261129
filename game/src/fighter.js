// One fighter: its state machine, its frame-data moves, and the three boxes fighting
// games resolve hits with — hitbox (what can hurt), hurtbox (what can be hurt) and
// pushbox (the body that keeps the two fighters from walking through each other).
//
// States: idle, walk, crouch, dash, jump, attack, hurt, blockstun, ko, win.
// An attack runs its move table: startup frames (no hitbox), active frames (hitbox on),
// recovery frames (open again). The world asks hitboxOf() only while the move is active,
// and a hit lands at most once per swing (hitDone).
import { BODY, FIELD, INPUT_BUFFER_FRAMES, METER, MOVE, STEP } from './config.js';

export const STATE_IDLE = 'idle';
export const STATE_WALK = 'walk';
export const STATE_CROUCH = 'crouch';
export const STATE_DASH = 'dash';
export const STATE_JUMP = 'jump';
export const STATE_ATTACK = 'attack';
export const STATE_HURT = 'hurt';
export const STATE_BLOCKSTUN = 'blockstun';
export const STATE_KO = 'ko';
export const STATE_WIN = 'win';

/** Frames a double-tap of a direction still counts as a dash. */
const DASH_WINDOW = 0.22;

export function createFighter(def, x, facing) {
  return {
    def,
    x, y: FIELD.groundY,
    vx: 0, vy: 0,
    facing,
    hp: def.hp,
    meter: 0,
    state: STATE_IDLE,
    stateFrames: 0,
    attackKey: null,
    attackFrames: 0,
    hitDone: false,
    stunFrames: 0,
    flashFrames: 0,
    blockFlash: 0,
    wins: 0,
    /** True while the fighter is airborne. */
    airborne: false,
    /** Whether the fighter is holding a block this step (down, or away from the foe). */
    blockHeld: false,
    /** Frames of landing recovery left after a dive kick touches down. */
    landLag: 0,
    /** The pad's axis last step, for double-tap dash detection. */
    prevAxis: 0,
    lastTapAt: 0,
    lastTapDir: 0,
    dashFrames: 0,
    /** How far into the walk cycle the fighter is (drives the leg animation). */
    walkCycle: 0,
    /** Seconds the fighter has stood in the current idle pose (drives breathing). */
    idleTime: 0,
    /** -1 while walking away, 1 while walking toward the foe, 0 otherwise. */
    walkDir: 0,
  };
}

export function resetFighter(f, x, facing) {
  f.x = x;
  f.y = FIELD.groundY;
  f.vx = 0;
  f.vy = 0;
  f.facing = facing;
  f.hp = f.def.hp;
  f.meter = 0;
  f.state = STATE_IDLE;
  f.stateFrames = 0;
  f.attackKey = null;
  f.attackFrames = 0;
  f.hitDone = false;
  f.stunFrames = 0;
  f.flashFrames = 0;
  f.blockFlash = 0;
  f.airborne = false;
  f.blockHeld = false;
  f.landLag = 0;
  f.dashFrames = 0;
  f.walkCycle = 0;
  f.idleTime = 0;
  f.walkDir = 0;
}

/** The fighter's hurtbox: what the opponent's hitbox can touch. Crouching shrinks it. */
export function hurtboxOf(f) {
  const h = f.state === STATE_CROUCH ? BODY.crouchHeight : BODY.height;
  return { x: f.x - BODY.width / 2, y: f.y - h, w: BODY.width, h };
}

/** The pushbox: narrower than the hurtbox, it stops the fighters overlapping. */
export function pushboxOf(f) {
  const h = f.state === STATE_CROUCH ? BODY.crouchHeight : BODY.height;
  return { x: f.x - 24, y: f.y - h, w: 48, h };
}

/**
 * The fighter's active hitbox, or null. It exists only during an attack's active frames,
 * placed in front of the fighter and mirrored by facing.
 */
export function hitboxOf(f) {
  if (f.state !== STATE_ATTACK || !f.attackKey) return null;
  const move = f.def[f.attackKey];
  if (!move || !move.hit) return null;
  const frame = f.attackFrames;
  if (frame < move.startup || frame >= move.startup + move.active) return null;
  const box = move.hit;
  const front = f.facing === 1 ? f.x + box.x : f.x - box.x - box.w;
  return { x: front, y: f.y + box.y, w: box.w, h: box.h };
}

/** The move table entry for the attack the fighter is currently doing, or null. */
export function currentMove(f) {
  return f.attackKey ? f.def[f.attackKey] : null;
}

/** Total frames an attack lasts: startup + active + recovery. */
export function moveTotalFrames(move) {
  return move.startup + move.active + move.recovery;
}

function startAttack(f, key) {
  f.state = STATE_ATTACK;
  f.stateFrames = 0;
  f.attackKey = key;
  f.attackFrames = 0;
  f.hitDone = false;
  f.vx = 0;
}

/**
 * Blocking reads like the classics: hold away from the foe while standing, or hold down
 * to crouch-block. stepFighter records the intent in f.blockHeld each step it can act;
 * a hit checks it here. It only counts while grounded and not mid-attack.
 */
export function isBlocking(f) {
  if (f.airborne || f.state === STATE_ATTACK || f.state === STATE_HURT || f.state === STATE_BLOCKSTUN || f.state === STATE_KO) return false;
  return f.blockHeld;
}

function tryJump(f, events) {
  f.airborne = true;
  f.vy = -f.def.jumpSpeed;
  f.state = STATE_JUMP;
  f.stateFrames = 0;
  events.push({ type: 'jump', fighter: f });
}

function tryDash(f, dir, events) {
  f.state = STATE_DASH;
  f.stateFrames = 0;
  f.dashFrames = Math.round(MOVE.dashTime / STEP);
  f.vx = dir * MOVE.dashSpeed;
  events.push({ type: 'dash', fighter: f });
}

/**
 * One fixed step of one fighter. `pad` is the player's input pad (or the AI's synthetic
 * pad), `foe` the other fighter, `now` the match clock in seconds. Events are appended
 * to the array the world handed in: jump, dash, attack, special, denied.
 */
export function stepFighter(f, pad, foe, now, events) {
  f.stateFrames += 1;
  if (f.flashFrames > 0) f.flashFrames -= 1;
  if (f.blockFlash > 0) f.blockFlash -= 1;

  // --- States the player cannot steer: hurt, blockstun, KO, win. ---
  if (f.state === STATE_KO) {
    // The KO'd fighter is launched, falls, and stays down.
    if (f.airborne) {
      f.vy += MOVE.gravity * STEP;
      f.y += f.vy * STEP;
      f.x += f.vx * STEP;
      if (f.y >= FIELD.groundY) {
        f.y = FIELD.groundY;
        f.vy = 0;
        f.vx = 0;
        f.airborne = false;
      }
    }
    return;
  }
  if (f.state === STATE_WIN) {
    f.vx = 0;
    return;
  }
  if (f.state === STATE_HURT || f.state === STATE_BLOCKSTUN) {
    f.stunFrames -= 1;
    f.x += f.vx * STEP;
    f.vx *= 0.86;
    if (f.stunFrames <= 0) {
      f.state = STATE_IDLE;
      f.stateFrames = 0;
      f.vx = 0;
    }
    return;
  }

  // --- Attack: run the move table; the world resolves the hitbox. An air attack keeps
  // falling under gravity, so a dive kick still lands, and landing keeps a little
  // recovery on the ground before the fighter can act again. ---
  if (f.state === STATE_ATTACK) {
    f.attackFrames += 1;
    const move = currentMove(f);
    if (move && f.attackFrames === move.startup && f.attackKey === 'special') {
      events.push({ type: 'special', fighter: f });
    }
    if (f.airborne) {
      f.vy += MOVE.gravity * STEP;
      f.y += f.vy * STEP;
      f.x += f.vx * STEP;
      if (f.y >= FIELD.groundY) {
        f.y = FIELD.groundY;
        f.vy = 0;
        f.airborne = false;
        f.vx = 0;
        if (f.attackKey === 'air') f.landLag = 6;
        events.push({ type: 'land', fighter: f });
      }
    }
    if (f.landLag > 0) {
      f.landLag -= 1;
      if (f.landLag === 0) {
        f.state = STATE_IDLE;
        f.stateFrames = 0;
        f.attackKey = null;
        f.attackFrames = 0;
      }
      return;
    }
    if (!move || f.attackFrames >= moveTotalFrames(move)) {
      f.state = STATE_IDLE;
      f.stateFrames = 0;
      f.attackKey = null;
      f.attackFrames = 0;
    }
    return;
  }

  // --- Airborne: gravity, landing, and the dive kick. ---
  if (f.airborne) {
    f.vy += MOVE.gravity * STEP;
    f.y += f.vy * STEP;
    f.x += f.vx * STEP;
    if (f.y >= FIELD.groundY) {
      f.y = FIELD.groundY;
      f.vy = 0;
      f.airborne = false;
      f.vx = 0;
      f.state = STATE_IDLE;
      f.stateFrames = 0;
      events.push({ type: 'land', fighter: f });
    }
    if (f.state === STATE_JUMP && pad.takeLight()) {
      startAttack(f, 'air');
      events.push({ type: 'attack', fighter: f, key: 'air' });
    }
    return;
  }

  // --- Dash: a short burst, then back to idle. ---
  if (f.state === STATE_DASH) {
    f.dashFrames -= 1;
    f.x += f.vx * STEP;
    if (f.dashFrames <= 0) {
      f.state = STATE_IDLE;
      f.stateFrames = 0;
      f.vx = 0;
    }
    return;
  }

  // --- Grounded and free: face the foe, read the pad. ---
  f.facing = foe.x >= f.x ? 1 : -1;
  const axis = pad.axis();
  const down = pad.down();
  // Record the block intent for this step: down, or holding away from the foe.
  f.blockHeld = down || axis === (f.facing === 1 ? -1 : 1);

  // Double-tap a direction to dash (a tap is the axis going from 0 to a direction).
  if (axis !== 0 && f.prevAxis === 0) {
    if (axis === f.lastTapDir && now - f.lastTapAt < DASH_WINDOW) {
      tryDash(f, axis, events);
      f.prevAxis = axis;
      return;
    }
    f.lastTapDir = axis;
    f.lastTapAt = now;
  }
  f.prevAxis = axis;

  // Attacks first: a buffered press fires the moment the fighter can act.
  if (pad.takeSpecial()) {
    if (f.meter >= METER.specialCost) {
      f.meter -= METER.specialCost;
      startAttack(f, 'special');
      events.push({ type: 'attack', fighter: f, key: 'special' });
    } else {
      events.push({ type: 'denied', fighter: f });
    }
    return;
  }
  if (pad.takeHeavy()) {
    if (down) {
      startAttack(f, 'uppercut');
      events.push({ type: 'attack', fighter: f, key: 'uppercut' });
    } else {
      startAttack(f, 'heavy');
      events.push({ type: 'attack', fighter: f, key: 'heavy' });
    }
    return;
  }
  if (pad.takeLight()) {
    startAttack(f, 'jab');
    events.push({ type: 'attack', fighter: f, key: 'jab' });
    return;
  }

  // Jump (with a little coyote grace: it also works a few frames after leaving the ground).
  if (pad.up()) {
    tryJump(f, events);
    return;
  }

  // Crouch / block.
  if (down) {
    f.state = STATE_CROUCH;
    f.vx = 0;
    f.idleTime += STEP;
    return;
  }

  // Walk.
  if (axis !== 0) {
    f.state = STATE_WALK;
    f.walkDir = axis === f.facing ? 1 : -1;
    f.x += axis * f.def.walkSpeed * STEP;
    f.walkCycle += STEP * 10;
  } else {
    f.state = STATE_IDLE;
    f.idleTime += STEP;
    f.walkDir = 0;
  }
}

/**
 * Apply a hit to a fighter. Returns 'ko' when the fighter's health reaches zero,
 * 'blocked' when the block held, 'hit' otherwise. Knockback, stun and flash are set here;
 * the world adds the sparks, shake and sound.
 */
export function applyHit(f, move, blocked, dir) {
  if (blocked) {
    f.hp = Math.max(1, f.hp - move.chip);
    f.stunFrames = move.blockstun;
    f.state = STATE_BLOCKSTUN;
    f.stateFrames = 0;
    f.blockFlash = 6;
    f.vx = dir * move.kb * 0.35;
    f.attackKey = null;
    return 'blocked';
  }
  f.hp = Math.max(0, f.hp - move.dmg);
  f.flashFrames = 5;
  f.attackKey = null;
  if (f.hp <= 0) {
    f.state = STATE_KO;
    f.stateFrames = 0;
    f.flashFrames = 0;
    f.vx = dir * 320;
    f.vy = -260;
    f.airborne = true;
    return 'ko';
  }
  f.stunFrames = move.hitstun;
  f.state = STATE_HURT;
  f.stateFrames = 0;
  f.vx = dir * move.kb;
  return 'hit';
}

/** Gain meter, capped at the max. */
export function gainMeter(f, amount) {
  f.meter = Math.min(METER.max, f.meter + amount);
}
