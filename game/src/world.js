// The match: two fighters, rounds, the clock, projectiles, hit resolution and the
// feedback layer (hitstop, trauma shake, sparks, dust, damage numbers). No drawing and
// no browser in here — step() advances one fixed step and returns the events the caller
// turns into sound and announcements.
//
// A round: intro (fighters walk in, "ROUND 1 — FIGHT!"), fight (the clock runs, hits
// land), roundEnd (KO slow-mo, then the winner's banner), and matchEnd when a fighter
// has taken two rounds. The clock running out gives the round to the healthier fighter.
import {
  FIELD, FIGHTERS, INTRO_SECONDS, METER, PROJECTILE, ROUND_END_SECONDS,
  ROUND_TIME, ROUNDS_TO_WIN, SPAWN_GAP, STEP,
} from './config.js';
import {
  applyHit, createFighter, gainMeter, hitboxOf, hurtboxOf, isBlocking, pushboxOf,
  resetFighter, STATE_ATTACK, STATE_KO, STATE_WIN, stepFighter,
} from './fighter.js';
import { createRandom } from './random.js';

export const PHASE_INTRO = 'intro';
export const PHASE_FIGHT = 'fight';
export const PHASE_ROUND_END = 'roundEnd';
export const PHASE_MATCH_END = 'matchEnd';

/** Frames of hitstop a clean hit of each strength buys (the freeze that sells weight). */
const HITSTOP = { light: 3, heavy: 6, special: 5, uppercut: 8 };

/** How much trauma (0-1) each event adds to the screen shake. */
const TRAUMA = { light: 0.22, heavy: 0.45, special: 0.4, uppercut: 0.55, ko: 0.9 };

function overlaps(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function clampFighter(f) {
  f.x = Math.max(40, Math.min(FIELD.width - 40, f.x));
}

/**
 * The CPU opponent: a simple readable pilot, not a frame-perfect machine. It walks into
 * range, attacks when it can reach, blocks sometimes when the foe winds up, jumps out of
 * the corner, and throws a fireball when it has meter and room. Its reactions are paced
 * by a decision timer, so a human can bait it.
 */
function createAiPilot(random) {
  let decideAt = 0;
  let plan = 'approach';
  let planUntil = 0;
  return {
    pad(now, me, foe) {
      if (now >= decideAt) {
        decideAt = now + 0.18 + random.next() * 0.22;
        const dist = Math.abs(foe.x - me.x);
        const toward = foe.x > me.x ? 1 : -1;
        if (me.hp < 25 && random.chance(0.3)) plan = 'retreat';
        else if (foe.state === STATE_ATTACK && dist < 200 && random.chance(0.45)) plan = 'block';
        else if (dist > 340 && me.meter >= METER.specialCost && random.chance(0.35)) plan = 'special';
        else if (dist < 120 && random.chance(0.55)) plan = random.pick(['jab', 'heavy']);
        else if (dist < 60 && random.chance(0.2)) plan = 'uppercut';
        else if (dist > 130) plan = 'approach';
        else plan = 'jab';
        planUntil = now + 0.5;
      }
      const dist = Math.abs(foe.x - me.x);
      const toward = foe.x > me.x ? 1 : -1;
      const axis = plan === 'approach' ? toward : plan === 'retreat' ? -toward : plan === 'block' ? -toward : 0;
      const down = plan === 'block' || plan === 'uppercut';
      const pressed = { light: false, heavy: false, special: false };
      if (now < planUntil) {
        if (plan === 'jab') pressed.light = true;
        if (plan === 'heavy') pressed.heavy = true;
        if (plan === 'uppercut') pressed.heavy = true;
        if (plan === 'special') pressed.special = true;
      }
      return {
        axis: () => axis,
        up: () => plan === 'jump',
        down: () => down,
        takeLight() { const v = pressed.light; pressed.light = false; return v; },
        takeHeavy() { const v = pressed.heavy; pressed.heavy = false; return v; },
        takeSpecial() { const v = pressed.special; pressed.special = false; return v; },
      };
    },
  };
}

export function createWorld(random) {
  const f1 = createFighter(FIGHTERS.ember, FIELD.width / 2 - SPAWN_GAP / 2, 1);
  const f2 = createFighter(FIGHTERS.gale, FIELD.width / 2 + SPAWN_GAP / 2, -1);
  const ai = createAiPilot(random);

  const state = {
    fighters: [f1, f2],
    projectiles: [],
    particles: [],
    popups: [],
    mode: 'versus',
    phase: PHASE_INTRO,
    phaseTime: 0,
    round: 1,
    timer: ROUND_TIME,
    clock: 0,
    hitstop: 0,
    slowmo: 0,
    trauma: 0,
    roundWinner: -1,
    matchWinner: -1,
    /** The banner text the renderer shows during intro / round end. */
    banner: '',
    bannerSub: '',
    /** Frames since the last hit landed (drives the combo counter). */
    combo: 0,
    comboTimer: 0,
    lastHitter: -1,
  };

  function spawnParticles(x, y, color, count, speed, life, size, up) {
    for (let i = 0; i < count; i += 1) {
      const angle = random.range(0, Math.PI * 2);
      const v = random.range(speed * 0.3, speed);
      state.particles.push({
        x, y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v - (up ? 120 : 0),
        life: random.range(life * 0.6, life),
        maxLife: life,
        color,
        size: random.range(size * 0.6, size * 1.4),
      });
    }
  }

  function popup(x, y, text, color, big) {
    state.popups.push({ x, y, text, color, life: big ? 1.1 : 0.8, maxLife: big ? 1.1 : 0.8, big: !!big });
  }

  function spawnProjectile(f) {
    const dir = f.facing;
    state.projectiles.push({
      x: f.x + dir * 52,
      y: f.y - 96,
      vx: dir * PROJECTILE.speed,
      owner: f,
      life: PROJECTILE.life,
      dead: false,
    });
    spawnParticles(f.x + dir * 60, f.y - 96, f.def.projectileColor, 10, 200, 0.35, 5, false);
  }

  function resetRound() {
    resetFighter(f1, FIELD.width / 2 - SPAWN_GAP / 2, 1);
    resetFighter(f2, FIELD.width / 2 + SPAWN_GAP / 2, -1);
    state.projectiles.length = 0;
    state.particles.length = 0;
    state.popups.length = 0;
    state.timer = ROUND_TIME;
    state.hitstop = 0;
    state.slowmo = 0;
    state.trauma = 0;
    state.roundWinner = -1;
    state.combo = 0;
    state.comboTimer = 0;
    state.lastHitter = -1;
    state.phase = PHASE_INTRO;
    state.phaseTime = 0;
    state.banner = `ROUND ${state.round}`;
    state.bannerSub = `${f1.def.name}  vs  ${f2.def.name}`;
  }

  function startMatch(mode) {
    state.mode = mode;
    state.round = 1;
    f1.wins = 0;
    f2.wins = 0;
    state.matchWinner = -1;
    resetRound();
  }

  /** Resolve one fighter's active hitbox against the other's hurtbox. */
  function resolveMelee(attacker, defender, events) {
    const box = hitboxOf(attacker);
    if (!box || attacker.hitDone) return;
    const hurt = hurtboxOf(defender);
    if (!overlaps(box, hurt)) return;
    attacker.hitDone = true;
    const move = attacker.def[attacker.attackKey];
    const dir = attacker.facing;
    const blocked = isBlocking(defender);
    const result = applyHit(defender, move, blocked, dir);
    gainMeter(attacker, METER.onHitDealt);
    gainMeter(defender, blocked ? METER.onBlock : METER.onHitTaken);
    state.hitstop = HITSTOP[attacker.attackKey] || 3;
    state.trauma = Math.min(1, state.trauma + (TRAUMA[attacker.attackKey] || 0.2));
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    spawnParticles(cx, cy, blocked ? '#9fd8ff' : '#ffd23e', blocked ? 8 : 16, blocked ? 160 : 320, 0.4, 6, true);
    popup(cx, cy - 30, blocked ? `BLOCK ${move.chip}` : `${move.dmg}`, blocked ? '#9fd8ff' : '#ffffff', !blocked);
    if (result === 'ko') {
      onKnockout(defender, events);
    } else {
      events.push({ type: blocked ? 'block' : 'hit', fighter: attacker, key: attacker.attackKey, blocked });
    }
    if (!blocked) {
      if (state.lastHitter === attacker && state.comboTimer > 0) state.combo += 1;
      else state.combo = 1;
      state.lastHitter = attacker;
      state.comboTimer = 2.0;
      if (state.combo >= 2) popup(cx, cy - 104, `${state.combo} HITS!`, '#ffc94d', true);
    }
  }

  /** Resolve projectiles against the fighter that did not throw them. */
  function resolveProjectiles(events) {
    for (const p of state.projectiles) {
      if (p.dead) continue;
      const foe = p.owner === f1 ? f2 : f1;
      const box = { x: p.x - PROJECTILE.width / 2, y: p.y - PROJECTILE.height / 2, w: PROJECTILE.width, h: PROJECTILE.height };
      if (!overlaps(box, hurtboxOf(foe))) continue;
      p.dead = true;
      const move = {
        dmg: PROJECTILE.dmg, chip: PROJECTILE.chip, hitstun: PROJECTILE.hitstun,
        blockstun: PROJECTILE.blockstun, kb: PROJECTILE.kb,
      };
      const blocked = isBlocking(foe);
      const result = applyHit(foe, move, blocked, p.vx > 0 ? 1 : -1);
      gainMeter(p.owner, METER.onHitDealt);
      gainMeter(foe, blocked ? METER.onBlock : METER.onHitTaken);
      state.hitstop = PROJECTILE.stop;
      state.trauma = Math.min(1, state.trauma + 0.3);
      spawnParticles(p.x, p.y, p.owner.def.projectileColor, 18, 340, 0.45, 6, true);
      popup(p.x, p.y - 30, blocked ? `BLOCK ${move.chip}` : `${move.dmg}`, blocked ? '#9fd8ff' : '#ffffff', false);
      if (result === 'ko') onKnockout(foe, events);
      else events.push({ type: blocked ? 'block' : 'hit', fighter: p.owner, key: 'special', blocked });
    }
  }

  function onKnockout(loser, events) {
    const winner = loser === f1 ? f2 : f1;
    winner.wins += 1;
    state.roundWinner = winner === f1 ? 0 : 1;
    state.slowmo = 1.0;
    state.trauma = 1;
    state.banner = 'K.O.!';
    state.bannerSub = `${winner.def.name} takes Round ${state.round}`;
    spawnParticles(loser.x, loser.y - 70, '#ff5a3c', 40, 520, 0.9, 8, true);
    spawnParticles(loser.x, loser.y - 70, '#ffd23e', 24, 420, 0.7, 6, true);
    events.push({ type: 'ko', winner, loser });
    state.phase = PHASE_ROUND_END;
    state.phaseTime = 0;
    winner.state = STATE_WIN;
    winner.stateFrames = 0;
  }

  function endRoundByTime(events) {
    const winner = f1.hp === f2.hp ? null : f1.hp > f2.hp ? f1 : f2;
    if (winner === null) {
      state.banner = 'DRAW';
      state.bannerSub = 'The round is replayed';
      state.phase = PHASE_ROUND_END;
      state.phaseTime = 0;
      state.roundWinner = -1;
      events.push({ type: 'draw' });
      return;
    }
    winner.wins += 1;
    state.roundWinner = winner === f1 ? 0 : 1;
    state.banner = 'TIME UP';
    state.bannerSub = `${winner.def.name} takes Round ${state.round}`;
    winner.state = STATE_WIN;
    winner.stateFrames = 0;
    state.phase = PHASE_ROUND_END;
    state.phaseTime = 0;
    events.push({ type: 'timeup', winner });
  }

  /** Keep the fighters from walking through each other: push them apart by their pushboxes. */
  function separateFighters() {
    const a = pushboxOf(f1);
    const b = pushboxOf(f2);
    if (!overlaps(a, b)) return;
    const overlap = Math.min(a.x + a.w - b.x, b.x + b.w - a.x);
    const left = f1.x < f2.x ? f1 : f2;
    const right = left === f1 ? f2 : f1;
    left.x -= overlap / 2;
    right.x += overlap / 2;
    clampFighter(left);
    clampFighter(right);
  }

  function stepParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 900 * dt;
      p.vx *= 0.98;
      if (p.y > FIELD.groundY) {
        p.y = FIELD.groundY;
        p.vy *= -0.4;
      }
    }
    for (let i = state.popups.length - 1; i >= 0; i -= 1) {
      const p = state.popups[i];
      p.life -= dt;
      p.y -= 40 * dt;
      if (p.life <= 0) state.popups.splice(i, 1);
    }
  }

  function stepProjectiles(dt) {
    for (let i = state.projectiles.length - 1; i >= 0; i -= 1) {
      const p = state.projectiles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      if (p.life <= 0 || p.x < -60 || p.x > FIELD.width + 60 || p.dead) {
        state.projectiles.splice(i, 1);
        continue;
      }
      if (random.chance(0.6)) {
        state.particles.push({
          x: p.x + random.range(-8, 8), y: p.y + random.range(-8, 8),
          vx: -p.vx * 0.05, vy: random.range(-20, 20),
          life: 0.3, maxLife: 0.3, color: p.owner.def.projectileColor, size: random.range(3, 6),
        });
      }
    }
  }

  /**
   * One fixed step. `pads` is [p1pad, p2pad]; in CPU mode the second pad is the AI's.
   * Returns the events that happened this step (sound and announcement hooks).
   */
  function step(dt, pads) {
    const events = [];
    state.clock += dt;
    if (state.trauma > 0) state.trauma = Math.max(0, state.trauma - dt * 1.6);

    // Hitstop freezes the fighters (but not the input buffer or the particles).
    if (state.hitstop > 0) {
      state.hitstop -= 1;
      stepParticles(dt);
      return events;
    }

    const timeScale = state.slowmo > 0 ? 0.3 : 1;
    if (state.slowmo > 0) state.slowmo -= dt;
    const sdt = dt * timeScale;

    state.phaseTime += sdt;

    if (state.phase === PHASE_INTRO) {
      if (state.phaseTime < 0.5) state.banner = `ROUND ${state.round}`;
      else state.banner = 'FIGHT!';
      if (state.phaseTime >= INTRO_SECONDS) {
        state.phase = PHASE_FIGHT;
        state.phaseTime = 0;
        state.banner = '';
        events.push({ type: 'round', round: state.round });
      }
      stepParticles(sdt);
      return events;
    }

    if (state.phase === PHASE_ROUND_END) {
      stepParticles(sdt);
      stepProjectiles(sdt);
      if (state.phaseTime >= ROUND_END_SECONDS) {
        if (state.roundWinner >= 0 && state.fighters[state.roundWinner].wins >= ROUNDS_TO_WIN) {
          state.matchWinner = state.roundWinner;
          state.phase = PHASE_MATCH_END;
          state.phaseTime = 0;
          state.banner = `${state.fighters[state.matchWinner].def.name} WINS!`;
          state.bannerSub = state.mode === 'cpu' && state.matchWinner === 1 ? 'The CPU takes the match' : 'Two rounds to none — a clean victory';
          events.push({ type: 'matchend', winner: state.fighters[state.matchWinner] });
        } else {
          state.round += 1;
          resetRound();
        }
      }
      return events;
    }

    if (state.phase === PHASE_MATCH_END) {
      stepParticles(sdt);
      return events;
    }

    // --- PHASE_FIGHT ---
    state.timer -= sdt;
    if (state.timer <= 0) {
      state.timer = 0;
      endRoundByTime(events);
      return events;
    }

    // Passive meter trickle.
    gainMeter(f1, METER.passivePerSecond * sdt);
    gainMeter(f2, METER.passivePerSecond * sdt);

    if (state.comboTimer > 0) {
      state.comboTimer -= sdt;
      if (state.comboTimer <= 0) state.combo = 0;
    }

    // The fighters step; the CPU pilot builds a fresh pad each step.
    const pad2 = state.mode === 'cpu' ? ai.pad(state.clock, f2, f1) : pads[1];
    stepFighter(f1, pads[0], f2, state.clock, events);
    stepFighter(f2, pad2, f1, state.clock, events);
    for (const e of events) {
      if (e.type === 'special') spawnProjectile(e.fighter);
    }

    clampFighter(f1);
    clampFighter(f2);
    separateFighters();
    resolveMelee(f1, f2, events);
    resolveMelee(f2, f1, events);
    resolveProjectiles(events);
    stepProjectiles(sdt);
    stepParticles(sdt);

    // Dust where a fighter's feet land or dash.
    for (const f of [f1, f2]) {
      if (f.state === 'dash' && random.chance(0.5)) {
        spawnParticles(f.x - f.facing * 20, FIELD.groundY, '#8a7a6a', 1, 60, 0.4, 4, false);
      }
    }
    return events;
  }

  resetRound();

  return {
    state,
    fighters: [f1, f2],
    startMatch,
    resetRound,
    step,
    /** Swap the fighters' characters (used by the character-select screen). */
    setFighters(id1, id2) {
      f1.def = FIGHTERS[id1];
      f2.def = FIGHTERS[id2];
    },
  };
}
