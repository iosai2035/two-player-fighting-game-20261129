// The screenshot scenes behind ?shot=start|play|special|end. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, steered by scripted
// pads (canned inputs per step), so the frame is what a short real match looks like and
// the same seed always gives the same frame. No scene is painted by hand: the fighters
// walk, attack, block and get hit by the same step() the player uses.
import { INPUT_BUFFER_FRAMES, STEP } from './config.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/**
 * A scripted pad: a list of segments, each holding its inputs until `until` (in steps).
 * `press` fires on the segment's first steps — it stays true for 6 steps, the same
 * window as the game's input buffer, so a press that lands while the fighter is still
 * finishing the last move is not lost.
 */
function createScriptPad(segments) {
  let step = 0;
  function current() {
    for (const seg of segments) {
      if (step < seg.until) return seg;
    }
    return segments[segments.length - 1];
  }
  function pressed(name) {
    const seg = current();
    return seg.press === name && step - segmentStart(segments, seg) < INPUT_BUFFER_FRAMES;
  }
  return {
    axis() { return current().axis || 0; },
    up() { return !!current().up; },
    down() { return !!current().down; },
    takeLight() { return pressed('light'); },
    takeHeavy() { return pressed('heavy'); },
    takeSpecial() { return pressed('special'); },
    tick() { step += 1; },
  };
}

function segmentStart(segments, seg) {
  let at = 0;
  for (const s of segments) {
    if (s === seg) return at;
    at = s.until;
  }
  return 0;
}

/** Step the world `count` times with the two scripted pads. */
function playScript(world, pads, count) {
  for (let i = 0; i < count; i += 1) {
    world.step(STEP, pads);
    pads[0].tick();
    pads[1].tick();
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * start — the title screen, fighters idling behind it.
 * play — mid-fight: both fighters close in, trade a jab and a heavy, sparks flying.
 * special — Ember throws a fireball while Gale dashes in; the bolt is mid-flight.
 * end — a KO: Gale is down, Ember stands in the win pose, the K.O. banner up.
 */
export function stageShot(name, world) {
  if (name !== 'play' && name !== 'special' && name !== 'end') {
    world.resetRound();
    // Flank the title panel so both fighters are visible beside it.
    world.fighters[0].x = 180;
    world.fighters[1].x = 1100;
    world.fighters[0].facing = 1;
    world.fighters[1].facing = -1;
    return { screen: SCREEN_TITLE, best: 0 };
  }

  world.startMatch('versus');
  const [f1, f2] = world.fighters;

  // The round opens with a 1.1 s intro ("ROUND 1 — FIGHT!") during which the fighters
  // cannot move, so let it play out on idle pads before the scripted fight begins.
  const idle = createScriptPad([{ until: 9999, axis: 0 }]);
  playScript(world, [idle, idle], 70);

  if (name === 'play') {
    // Close in, land a jab, then a heavy — and stop the tape a few frames after the
    // heavy connects, once the hit flash has cleared but the sparks, the damage number
    // and the hurt flinch are still in the air. (The jab lands on step 49; the heavy,
    // pressed on step 62, lands on step 75; hitstop freezes steps 75-80.)
    const p1 = createScriptPad([
      { until: 45, axis: 1 },
      { until: 50, press: 'light' },
      { until: 62, axis: 1 },
      { until: 67, press: 'heavy' },
      { until: 88, axis: 0 },
    ]);
    const p2 = createScriptPad([
      { until: 45, axis: -1 },
      { until: 88, axis: 0 },
    ]);
    playScript(world, [p1, p2], 84);
    return { screen: SCREEN_PLAY, best: 0 };
  }

  if (name === 'special') {
    // Stage the fighters far apart so the fireball is caught mid-flight, not on impact.
    f1.x = 280;
    f2.x = 980;
    f1.facing = 1;
    f2.facing = -1;
    f1.meter = 100;
    f2.meter = 60;
    const p1 = createScriptPad([
      { until: 5, press: 'special' },
      { until: 60, axis: 0 },
    ]);
    const p2 = createScriptPad([
      { until: 60, axis: -1 },
    ]);
    playScript(world, [p1, p2], 48);
    return { screen: SCREEN_PLAY, best: 0 };
  }

  // end: soften Gale up first, then the finishing heavy.
  f2.hp = 8;
  const p1 = createScriptPad([
    { until: 50, axis: 1 },
    { until: 55, press: 'heavy' },
    { until: 240, axis: 0 },
  ]);
  const p2 = createScriptPad([
    { until: 50, axis: -1 },
    { until: 240, axis: 0 },
  ]);
  playScript(world, [p1, p2], 240);
  return { screen: SCREEN_PLAY, best: 0 };
}
