// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. The fighters are drawn as vector art — no sprites, no images — with a pose per
// state (idle breath, walk cycle, crouch, jump, attack extension, hurt flinch, KO fall),
// so each fighter reads as a distinct silhouette in colour and shape.
import { FIELD, FIGHTERS, FONT, PALETTE } from './config.js';
import { currentMove, STATE_ATTACK, STATE_CROUCH, STATE_HURT, STATE_JUMP, STATE_KO, STATE_WALK } from './fighter.js';
import { PHASE_FIGHT, PHASE_INTRO, PHASE_MATCH_END, PHASE_ROUND_END } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_SELECT = 'select';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** Where the menu buttons sit, in logical coordinates — main.js uses the same boxes for clicks. */
export const BUTTONS = {
  versus: { x: 440, y: 470, w: 400, h: 64 },
  cpu: { x: 440, y: 548, w: 400, h: 64 },
  rematch: { x: 440, y: 470, w: 400, h: 64 },
  title: { x: 440, y: 548, w: 400, h: 64 },
};

const fonts = new Map();
function font(size, weight) {
  const key = `${weight || ''}${size}`;
  if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
  return fonts.get(key);
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    context.font = font(size, weight);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  // ---------------------------------------------------------------- stage ----

  function drawStage(state, time) {
    // Sunset gradient sky.
    const sky = context.createLinearGradient(0, 0, 0, FIELD.groundY);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.55, PALETTE.skyMid);
    sky.addColorStop(1, PALETTE.skyLow);
    context.fillStyle = sky;
    context.fillRect(0, 0, FIELD.width, FIELD.groundY);

    // Low sun with a glow.
    const sunX = 640;
    const sunY = 430;
    const glow = context.createRadialGradient(sunX, sunY, 10, sunX, sunY, 190);
    glow.addColorStop(0, 'rgba(255, 217, 138, 0.9)');
    glow.addColorStop(1, 'rgba(255, 217, 138, 0)');
    context.fillStyle = glow;
    context.fillRect(sunX - 190, sunY - 190, 380, 380);
    context.fillStyle = PALETTE.sun;
    context.beginPath();
    context.arc(sunX, sunY, 62, 0, Math.PI * 2);
    context.fill();

    // Two mountain ridges.
    context.fillStyle = PALETTE.mountainFar;
    context.beginPath();
    context.moveTo(0, FIELD.groundY);
    context.lineTo(0, 470);
    context.lineTo(180, 380);
    context.lineTo(340, 470);
    context.lineTo(520, 400);
    context.lineTo(700, 480);
    context.lineTo(900, 390);
    context.lineTo(1080, 470);
    context.lineTo(1280, 410);
    context.lineTo(1280, FIELD.groundY);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.mountainNear;
    context.beginPath();
    context.moveTo(0, FIELD.groundY);
    context.lineTo(0, 540);
    context.lineTo(220, 500);
    context.lineTo(420, 560);
    context.lineTo(640, 510);
    context.lineTo(880, 560);
    context.lineTo(1100, 505);
    context.lineTo(1280, 545);
    context.lineTo(1280, FIELD.groundY);
    context.closePath();
    context.fill();

    // Arena floor: stone slabs with a warm top edge.
    context.fillStyle = PALETTE.ground;
    context.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    context.fillStyle = PALETTE.groundTop;
    context.fillRect(0, FIELD.groundY, FIELD.width, 6);
    context.strokeStyle = 'rgba(0,0,0,0.25)';
    context.lineWidth = 2;
    for (let x = 80; x < FIELD.width; x += 160) {
      context.beginPath();
      context.moveTo(x, FIELD.groundY + 6);
      context.lineTo(x - 30, FIELD.height);
      context.stroke();
    }
    context.beginPath();
    context.moveTo(0, FIELD.groundY + 52);
    context.lineTo(FIELD.width, FIELD.groundY + 52);
    context.stroke();

    // Torches at the arena edges, flames flickering with time.
    drawTorch(70, FIELD.groundY, time);
    drawTorch(1210, FIELD.groundY, time);

    // Soft shadows under the fighters.
    for (const f of state.fighters) {
      const h = f.airborne ? 0.4 : 1;
      context.fillStyle = `rgba(0,0,0,${0.35 * h})`;
      context.beginPath();
      context.ellipse(f.x, FIELD.groundY + 12, 58 * h + 14, 9, 0, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawTorch(x, groundY, time) {
    const flicker = Math.sin(time * 9 + x) * 3 + Math.sin(time * 17 + x * 2) * 2;
    context.fillStyle = '#2c1f16';
    context.fillRect(x - 4, groundY - 86, 8, 86);
    context.fillStyle = '#6b4a2a';
    context.fillRect(x - 9, groundY - 96, 18, 12);
    const flame = context.createRadialGradient(x, groundY - 108 + flicker * 0.4, 2, x, groundY - 108, 26);
    flame.addColorStop(0, '#ffe08a');
    flame.addColorStop(0.5, '#ff8a2a');
    flame.addColorStop(1, 'rgba(255, 90, 20, 0)');
    context.fillStyle = flame;
    context.beginPath();
    context.arc(x, groundY - 108, 26, 0, Math.PI * 2);
    context.fill();
  }

  // -------------------------------------------------------------- fighters ----

  /**
   * Draw one fighter as vector art. The pose comes from the state machine: breathing
   * idle, a two-step walk cycle, crouch, jump tuck, attack extensions (arm for the jab,
   * leg for the roundhouse, rising body for the uppercut, both arms forward for the
   * fireball), hurt flinch and the KO fall. Ember is broad with flame hair and a red gi;
   * Gale is slim with a pale topknot, a teal coat and a streaming scarf.
   */
  function drawFighter(f, time, showTag) {
    const p = f.def.palette;
    const dir = f.facing;
    const cx = f.x;
    const feetY = f.y;
    const crouch = f.state === STATE_CROUCH;
    const squash = f.state === STATE_ATTACK && f.attackKey === 'heavy' ? 1.08 : 1;

    context.save();
    context.translate(cx, feetY);
    // The art is drawn 30% larger than the hurtbox it stands in — the way fighting
    // games draw a body slightly bigger than the box that can be hit.
    context.scale(dir * squash * 1.3, 1.3);

    // Hit flash: a white silhouette on alternating frames for a few frames after a
    // clean hit. It keys off the frame counter, not wall time, so a staged frame is
    // deterministic: the flash is off whenever flashFrames is odd.
    const flashing = f.flashFrames > 0 && f.flashFrames % 2 === 0;
    const blockGlow = f.blockFlash > 0;

    // KO: lying on the ground.
    if (f.state === STATE_KO) {
      drawLying(f, p, flashing);
      context.restore();
      return;
    }

    const bob = f.state === STATE_WALK ? 0 : Math.sin(f.idleTime * 3 + (dir > 0 ? 0 : 2)) * 2;
    const lean = f.state === STATE_WALK ? 6 * f.walkDir : f.state === STATE_HURT ? -12 : f.state === STATE_ATTACK ? 8 : 0;
    const legSwing = f.state === STATE_WALK ? Math.sin(f.walkCycle) * 14 : 0;
    const airTuck = f.state === STATE_JUMP || f.airborne;

    // Legs.
    context.fillStyle = p.clothDark;
    if (crouch) {
      context.fillRect(-16, -34, 14, 34);
      context.fillRect(4, -34, 14, 34);
    } else if (airTuck) {
      context.fillRect(-14, -46, 12, 30);
      context.fillRect(2, -40, 12, 26);
    } else {
      context.fillRect(-16 + legSwing * 0.4, -52, 13, 52);
      context.fillRect(3 - legSwing * 0.4, -52, 13, 52);
    }
    // Belt.
    context.fillStyle = p.trim;
    context.fillRect(-20, -58, 40, 7);

    // Torso, leaning with the pose.
    context.save();
    context.translate(0, -56 + bob * 0.3);
    context.rotate((lean * Math.PI) / 180);
    context.fillStyle = flashing ? '#ffffff' : p.cloth;
    roundRect(-19, -52, 38, 54, 8);
    context.fill();
    // Chest trim.
    context.fillStyle = flashing ? '#ffffff' : p.trim;
    context.fillRect(-19, -52, 38, 6);
    context.fillRect(-3, -46, 6, 44);
    // Back arm (behind the torso).
    context.fillStyle = flashing ? '#ffffff' : p.skinDark;
    context.fillRect(-26, -44, 10, 34);
    context.restore();

    // Head.
    const headY = -118 + bob * 0.4 + (crouch ? 26 : 0);
    context.fillStyle = flashing ? '#ffffff' : p.skin;
    context.beginPath();
    context.arc(2, headY, 15, 0, Math.PI * 2);
    context.fill();
    // Headband / hair: Ember's flame crest, Gale's pale topknot.
    if (f.def.id === 'ember') {
      context.fillStyle = flashing ? '#ffffff' : p.hair;
      context.beginPath();
      context.moveTo(-13, headY - 6);
      context.quadraticCurveTo(-16, headY - 26 - Math.sin(time * 6) * 3, -4, headY - 14);
      context.quadraticCurveTo(2, headY - 30 - Math.sin(time * 7 + 1) * 4, 8, headY - 13);
      context.quadraticCurveTo(16, headY - 20, 14, headY - 4);
      context.closePath();
      context.fill();
    } else {
      context.fillStyle = flashing ? '#ffffff' : p.hair;
      context.beginPath();
      context.arc(0, headY - 14, 7, 0, Math.PI * 2);
      context.fill();
      // Streaming scarf.
      context.fillStyle = p.trim;
      const wave = Math.sin(time * 8) * 5;
      context.beginPath();
      context.moveTo(-6, headY + 2);
      context.quadraticCurveTo(-30, headY + 4 + wave, -46, headY - 2 + wave);
      context.quadraticCurveTo(-28, headY + 12 + wave, -6, headY + 10);
      context.closePath();
      context.fill();
    }
    // Headband knot.
    context.fillStyle = flashing ? '#ffffff' : p.trim;
    context.fillRect(-13, headY - 4, 30, 4);

    // Front arm / attack extension.
    drawArm(f, p, flashing, time);

    // Block glow: a pale shield arc in front while blocking.
    if (blockGlow || (crouch && f.blockFlash === 0 && f.state === STATE_CROUCH)) {
      context.strokeStyle = 'rgba(159, 216, 255, 0.85)';
      context.lineWidth = 4;
      context.beginPath();
      context.arc(34, -70, 44, -Math.PI / 2.4, Math.PI / 2.4);
      context.stroke();
    }

    context.restore();

    // Name tag under the fighter, small and out of the way of the action.
    if (showTag) {
      context.font = font(15, 'bold');
      context.textAlign = 'center';
      context.fillStyle = 'rgba(245, 238, 221, 0.75)';
      context.fillText(f.def.name, cx, feetY + 34);
    }
  }

  function drawArm(f, p, flashing, time) {
    const skin = flashing ? '#ffffff' : p.skin;
    const cloth = flashing ? '#ffffff' : p.cloth;
    context.fillStyle = skin;
    const move = currentMove(f);
    if (f.state === STATE_ATTACK && move) {
      const frame = f.attackFrames;
      const extending = frame >= move.startup && frame < move.startup + move.active;
      const reach = extending ? 1 : frame < move.startup ? 0.35 : 0.6;
      if (f.attackKey === 'jab') {
        // Straight punch, fist forward.
        context.fillStyle = cloth;
        context.fillRect(8, -102, 34 * reach + 8, 12);
        context.fillStyle = skin;
        context.beginPath();
        context.arc(16 + 34 * reach, -96, 9, 0, Math.PI * 2);
        context.fill();
      } else if (f.attackKey === 'heavy') {
        // Roundhouse: the leg extends instead; the arm swings back for balance.
        context.fillStyle = p.clothDark;
        context.save();
        context.translate(6, -52);
        context.rotate(-0.5 * reach - 0.4);
        context.fillRect(0, -6, 62 * reach + 10, 13);
        context.restore();
        context.fillStyle = skin;
        context.beginPath();
        context.arc(6 + (62 * reach + 10) * Math.cos(-0.9), -52 + (62 * reach + 10) * Math.sin(-0.9), 8, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = cloth;
        context.fillRect(-24, -100, 12, 30);
      } else if (f.attackKey === 'uppercut') {
        // Rising fist, body stretching up.
        context.fillStyle = cloth;
        context.fillRect(10, -150 - 10 * reach, 12, 52);
        context.fillStyle = skin;
        context.beginPath();
        context.arc(16, -152 - 10 * reach, 10, 0, Math.PI * 2);
        context.fill();
      } else if (f.attackKey === 'special') {
        // Both palms forward, charging the projectile.
        context.fillStyle = cloth;
        context.fillRect(6, -104, 30 * reach + 6, 11);
        context.fillRect(6, -88, 30 * reach + 6, 11);
        const glowR = 10 + Math.sin(time * 20) * 3 + reach * 6;
        const g = context.createRadialGradient(40 * reach + 10, -94, 1, 40 * reach + 10, -94, glowR + 10);
        g.addColorStop(0, f.def.projectileCore);
        g.addColorStop(0.5, f.def.projectileColor);
        g.addColorStop(1, 'rgba(255,122,26,0)');
        context.fillStyle = g;
        context.beginPath();
        context.arc(40 * reach + 10, -94, glowR + 10, 0, Math.PI * 2);
        context.fill();
      } else if (f.attackKey === 'air') {
        // Dive kick: both legs down-forward.
        context.fillStyle = p.clothDark;
        context.save();
        context.translate(4, -40);
        context.rotate(0.6);
        context.fillRect(0, -6, 58, 13);
        context.restore();
        context.fillStyle = skin;
        context.fillRect(8, -96, 12, 28);
      }
      return;
    }
    // Guard / idle arm: a bent arm held in front of the chest.
    context.fillStyle = cloth;
    context.fillRect(8, -100, 12, 34);
    context.fillStyle = skin;
    context.beginPath();
    context.arc(14, -64, 8, 0, Math.PI * 2);
    context.fill();
  }

  function drawLying(f, p, flashing) {
    // The KO'd fighter lies flat, one arm thrown out.
    context.fillStyle = flashing ? '#ffffff' : p.cloth;
    roundRect(-64, -26, 128, 26, 10);
    context.fill();
    context.fillStyle = flashing ? '#ffffff' : p.skin;
    context.beginPath();
    context.arc(70, -14, 14, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = flashing ? '#ffffff' : p.hair;
    context.beginPath();
    context.arc(70, -24, 8, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = flashing ? '#ffffff' : p.clothDark;
    context.fillRect(-70, -22, 14, 34);
    // Dizzy stars.
    context.fillStyle = '#ffd23e';
    for (let i = 0; i < 3; i += 1) {
      const a = i * 2.1;
      context.beginPath();
      context.arc(70 + Math.cos(a) * 26, -34 + Math.sin(a) * 8, 3, 0, Math.PI * 2);
      context.fill();
    }
  }

  // ------------------------------------------------------------------- fx ----

  function drawProjectiles(state) {
    for (const p of state.projectiles) {
      const color = p.owner.def.projectileColor;
      const core = p.owner.def.projectileCore;
      const g = context.createRadialGradient(p.x, p.y, 2, p.x, p.y, 30);
      g.addColorStop(0, core);
      g.addColorStop(0.45, color);
      g.addColorStop(1, 'rgba(255,122,26,0)');
      context.fillStyle = g;
      context.beginPath();
      context.ellipse(p.x, p.y, 30, 20, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = core;
      context.beginPath();
      context.ellipse(p.x, p.y, 12, 8, 0, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      context.globalAlpha = alpha;
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x, p.y, p.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawPopups(state) {
    for (const p of state.popups) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      context.globalAlpha = alpha;
      text(p.text, p.x, p.y, p.big ? 30 : 22, p.color, 'center', 'bold');
      context.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------------ HUD ----

  function hpColor(hp) {
    if (hp > 50) return PALETTE.hpFull;
    if (hp > 25) return PALETTE.hpMid;
    return PALETTE.hpLow;
  }

  function drawHealthBar(x, y, w, hp, flip, name, color) {
    context.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(x, y, w, 26, 6);
    context.fill();
    const frac = Math.max(0, hp / 100);
    const fillW = (w - 6) * frac;
    context.fillStyle = hpColor(hp);
    if (flip) {
      roundRect(x + 3 + (w - 6 - fillW), y + 3, fillW, 20, 4);
    } else {
      roundRect(x + 3, y + 3, fillW, 20, 4);
    }
    context.fill();
    context.strokeStyle = 'rgba(245,238,221,0.35)';
    context.lineWidth = 2;
    roundRect(x, y, w, 26, 6);
    context.stroke();
    text(name, flip ? x + w : x, y + 46, 18, color, flip ? 'right' : 'left', 'bold');
  }

  function drawMeter(x, y, w, meter, flip, color) {
    context.fillStyle = PALETTE.meterEmpty;
    roundRect(x, y, w, 12, 6);
    context.fill();
    const fillW = (w - 4) * Math.min(1, meter / 100);
    context.fillStyle = meter >= 50 ? PALETTE.meter : '#8a7a3a';
    if (flip) roundRect(x + 2 + (w - 4 - fillW), y + 2, fillW, 8, 4);
    else roundRect(x + 2, y + 2, fillW, 8, 4);
    context.fill();
    context.strokeStyle = 'rgba(245,238,221,0.3)';
    context.lineWidth = 1;
    roundRect(x, y, w, 12, 6);
    context.stroke();
    text('SUPER', flip ? x + w : x, y + 30, 12, meter >= 50 ? PALETTE.gold : PALETTE.muted, flip ? 'right' : 'left', 'bold');
  }

  function drawRoundPips(x, y, wins, color) {
    for (let i = 0; i < 2; i += 1) {
      context.fillStyle = i < wins ? PALETTE.gold : 'rgba(245,238,221,0.25)';
      context.beginPath();
      context.arc(x + i * 26, y, 9, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = 'rgba(245,238,221,0.5)';
      context.lineWidth = 2;
      context.stroke();
    }
  }

  function drawHud(state) {
    const [f1, f2] = state.fighters;
    drawHealthBar(40, 24, 480, f1.hp, false, f1.def.name, PALETTE.p1);
    drawHealthBar(760, 24, 480, f2.hp, true, f2.def.name, PALETTE.p2);
    drawMeter(40, 58, 300, f1.meter, false, PALETTE.p1);
    drawMeter(940, 58, 300, f2.meter, true, PALETTE.p2);
    drawRoundPips(40, 100, f1.wins, PALETTE.p1);
    drawRoundPips(1214, 100, f2.wins, PALETTE.p2);

    // Round timer in the middle.
    context.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(580, 16, 120, 58, 10);
    context.fill();
    context.strokeStyle = PALETTE.gold;
    context.lineWidth = 2;
    roundRect(580, 16, 120, 58, 10);
    context.stroke();
    text(String(Math.ceil(state.timer)), 640, 60, 36, state.timer <= 10 ? PALETTE.hpLow : PALETTE.text, 'center', 'bold');

    // Combo counter.
    if (state.combo >= 2) {
      text(`${state.combo} HITS`, 640, 120, 26, PALETTE.gold, 'center', 'bold');
    }
  }

  function drawBanner(state) {
    if (!state.banner) return;
    const scale = state.phase === PHASE_INTRO ? 1 + Math.max(0, 0.3 - state.phaseTime) * 0.6 : 1;
    context.save();
    context.translate(640, 300);
    context.scale(scale, scale);
    context.font = font(84, 'bold');
    context.textAlign = 'center';
    context.fillStyle = 'rgba(0,0,0,0.45)';
    context.fillText(state.banner, 4, 6);
    context.fillStyle = state.banner === 'K.O.!' ? '#ff5a3c' : PALETTE.gold;
    context.fillText(state.banner, 0, 0);
    context.restore();
    if (state.bannerSub) text(state.bannerSub, 640, 360, 26, PALETTE.text, 'center');
  }

  // --------------------------------------------------------------- screens ----

  function drawPanel(x, y, w, h) {
    context.fillStyle = 'rgba(23, 18, 35, 0.92)';
    roundRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    roundRect(x, y, w, h, 14);
    context.stroke();
  }

  function drawButton(box, label, sub, active) {
    context.fillStyle = active ? '#7a2d4d' : '#2c2140';
    roundRect(box.x, box.y, box.w, box.h, 10);
    context.fill();
    context.strokeStyle = active ? PALETTE.gold : PALETTE.panelEdge;
    context.lineWidth = 2;
    roundRect(box.x, box.y, box.w, box.h, 10);
    context.stroke();
    text(label, box.x + box.w / 2, box.y + 30, 24, PALETTE.text, 'center', 'bold');
    if (sub) text(sub, box.x + box.w / 2, box.y + 52, 15, PALETTE.muted, 'center');
  }

  function drawTitle(state, time, best) {
    drawStage(state, time);
    // Two idle fighters facing off behind the title panel, flanking it.
    for (const f of state.fighters) drawFighter(f, time, false);
    context.fillStyle = 'rgba(13, 10, 20, 0.42)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    text('EMBER CLASH', 640, 190, 92, PALETTE.gold, 'center', 'bold');
    text('A two-player fighting game — fire meets wind', 640, 232, 24, PALETTE.text, 'center');
    drawButton(BUTTONS.versus, '2 PLAYERS — VERSUS', 'One keyboard, two fighters', true);
    drawButton(BUTTONS.cpu, '1 PLAYER — VS CPU', 'Fight Gale, the wind duelist', false);
    text('P1: A D move · W jump · S block · F jab · G heavy · H fireball', 640, 648, 17, PALETTE.muted, 'center');
    text('P2: ← → move · ↑ jump · ↓ block · , jab · . heavy · / fireball', 640, 672, 17, PALETTE.muted, 'center');
    if (best > 0) text(`Best: ${best} wins in a row`, 640, 700, 15, PALETTE.muted, 'center');
  }

  function drawSelect(state, time, pick) {
    drawStage(state, time);
    context.fillStyle = 'rgba(13, 10, 20, 0.6)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    text('CHOOSE YOUR FIGHTER', 640, 110, 48, PALETTE.gold, 'center', 'bold');
    const cards = [
      { id: 'ember', x: 240, color: PALETTE.p1 },
      { id: 'gale', x: 700, color: PALETTE.p2 },
    ];
    for (const card of cards) {
      const def = FIGHTERS[card.id];
      const selected = pick === card.id;
      drawPanel(card.x, 160, 340, 380);
      if (selected) {
        context.strokeStyle = PALETTE.gold;
        context.lineWidth = 4;
        roundRect(card.x, 160, 340, 380, 14);
        context.stroke();
      }
      text(def.name, card.x + 170, 210, 40, card.color, 'center', 'bold');
      text(def.title, card.x + 170, 240, 19, PALETTE.muted, 'center');
      const moves = [
        ['Jab', def.jab.name],
        ['Heavy', def.heavy.name],
        ['Uppercut', def.uppercut.name],
        ['Special', def.special.name],
      ];
      let y = 290;
      for (const [slot, name] of moves) {
        text(slot, card.x + 30, y, 17, PALETTE.muted, 'left', 'bold');
        text(name, card.x + 310, y, 17, PALETTE.text, 'right');
        y += 30;
      }
      const speed = def.id === 'ember' ? 'Power ★★★★☆' : 'Speed ★★★★☆';
      text(speed, card.x + 170, 440, 18, PALETTE.gold, 'center');
      text(def.id === 'ember' ? 'Hard hits, slow feet' : 'Fast feet, long reach', card.x + 170, 470, 16, PALETTE.muted, 'center');
      text(selected ? '— SELECTED —' : 'Click or press 1 / 2', card.x + 170, 510, 16, selected ? PALETTE.gold : PALETTE.muted, 'center');
    }
    text('P1 picks with 1 / 2 or a click — Enter to fight', 640, 600, 20, PALETTE.text, 'center');
  }

  function drawPaused() {
    context.fillStyle = 'rgba(13, 10, 20, 0.7)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    text('PAUSED', 640, 320, 72, PALETTE.text, 'center', 'bold');
    text('P or Esc to resume · M to mute', 640, 370, 22, PALETTE.muted, 'center');
  }

  function drawOver(state, best) {
    const winner = state.fighters[state.matchWinner];
    context.fillStyle = 'rgba(13, 10, 20, 0.65)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    text(`${winner.def.name} WINS THE MATCH!`, 640, 260, 56, PALETTE.gold, 'center', 'bold');
    text(`${winner.def.title} — ${winner.wins} rounds to ${state.fighters[1 - state.matchWinner].wins}`, 640, 310, 24, PALETTE.text, 'center');
    drawButton(BUTTONS.rematch, 'REMATCH', 'Same fighters, fresh rounds', true);
    drawButton(BUTTONS.title, 'BACK TO TITLE', 'Change mode or fighter', false);
    if (best > 0) text(`Best: ${best} wins in a row`, 640, 700, 15, PALETTE.muted, 'center');
  }

  /** Paint one frame: the stage, the fighters, the effects, then the HUD or a screen panel. */
  function draw(state, screen, best, pick, time) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);

    // Screen shake: trauma squared, decaying — small hits nudge, KOs slam.
    const shake = state.trauma * state.trauma * 14;
    const ox = shake > 0.1 ? (Math.random() * 2 - 1) * shake : 0;
    const oy = shake > 0.1 ? (Math.random() * 2 - 1) * shake : 0;
    context.setTransform(view.scale, 0, 0, view.scale, view.x + ox * view.scale, view.y + oy * view.scale);

    if (screen === SCREEN_TITLE) {
      drawTitle(state, time, best);
      return;
    }
    if (screen === SCREEN_SELECT) {
      drawSelect(state, time, pick);
      return;
    }
    drawStage(state, time);
    for (const f of state.fighters) drawFighter(f, time, true);
    drawProjectiles(state);
    drawParticles(state);
    drawPopups(state);
    drawHud(state);
    drawBanner(state);
    if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawOver(state, best);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, view };
}
