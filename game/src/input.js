// Keyboard and pointer input for two players on one keyboard, plus the mouse for menus.
//
// P1 — A/D walk, W jump, S crouch/block, F light, G heavy, H special.
// P2 — ←/→ walk, ↑ jump, ↓ crouch/block, , light, . heavy, / special.
// Crouch + heavy is the anti-air uppercut; light in the air is a dive kick.
// Space/Enter confirms, P or Esc pauses, M mutes.
//
// Attack presses are buffered: a press stays usable for INPUT_BUFFER_FRAMES steps after
// it lands, so a jab pressed a hair before the last swing ends still comes out the moment
// the fighter can act, instead of being dropped. Held keys give a steering direction;
// one-shot presses (confirm, pause) are queued as bit flags and taken once by the loop.

import { INPUT_BUFFER_FRAMES, STEP } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

/** How long a buffered press lives, in milliseconds (6 steps at 60 Hz). */
const BUFFER_MS = INPUT_BUFFER_FRAMES * STEP * 1000;

const P1_KEYS = {
  left: new Set(['KeyA']),
  right: new Set(['KeyD']),
  up: new Set(['KeyW']),
  down: new Set(['KeyS']),
  light: new Set(['KeyF']),
  heavy: new Set(['KeyG']),
  special: new Set(['KeyH']),
};
const P2_KEYS = {
  left: new Set(['ArrowLeft']),
  right: new Set(['ArrowRight']),
  up: new Set(['ArrowUp']),
  down: new Set(['ArrowDown']),
  light: new Set(['Comma']),
  heavy: new Set(['Period']),
  special: new Set(['Slash']),
};
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);

/** One player's held keys and buffered attack presses. */
function createPlayerPad(keys) {
  const held = { left: false, right: false, up: false, down: false };
  // attack name -> timestamp of the newest un-consumed press, or 0.
  const pressed = { light: 0, heavy: 0, special: 0 };

  function onKey(code, isDown) {
    if (keys.left.has(code)) held.left = isDown;
    else if (keys.right.has(code)) held.right = isDown;
    else if (keys.up.has(code)) held.up = isDown;
    else if (keys.down.has(code)) held.down = isDown;
    else if (isDown) {
      if (keys.light.has(code)) pressed.light = performance.now();
      else if (keys.heavy.has(code)) pressed.heavy = performance.now();
      else if (keys.special.has(code)) pressed.special = performance.now();
    }
  }

  function takeAttack(name) {
    const at = pressed[name];
    if (at === 0) return false;
    if (performance.now() - at > BUFFER_MS) {
      pressed[name] = 0;
      return false;
    }
    pressed[name] = 0;
    return true;
  }

  return {
    onKey,
    /** -1 for left, 1 for right, 0 for neither or both. */
    axis() {
      return (held.right ? 1 : 0) - (held.left ? 1 : 0);
    },
    up() { return held.up; },
    down() { return held.down; },
    takeLight() { return takeAttack('light'); },
    takeHeavy() { return takeAttack('heavy'); },
    takeSpecial() { return takeAttack('special'); },
    releaseAll() {
      held.left = held.right = held.up = held.down = false;
      pressed.light = pressed.heavy = pressed.special = 0;
    },
  };
}

export function createInput(canvas) {
  const p1 = createPlayerPad(P1_KEYS);
  const p2 = createPlayerPad(P2_KEYS);
  let actions = 0;
  /** The newest pointer click, in CSS pixels relative to the canvas, or null. */
  let click = null;

  window.addEventListener('keydown', (event) => {
    if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else {
      p1.onKey(event.code, true);
      p2.onKey(event.code, true);
      return;
    }
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    p1.onKey(event.code, false);
    p2.onKey(event.code, false);
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    p1.releaseAll();
    p2.releaseAll();
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    click = { x: event.clientX - rect.left, y: event.clientY - rect.top, w: rect.width, h: rect.height };
    // Note: a click does NOT queue ACTION_CONFIRM. The menus advance on the button
    // the click hit; queuing confirm too would advance a second screen in the same
    // frame (clicking VERSUS would skip character select entirely).
  });

  return {
    p1,
    p2,
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The newest pointer click since the last call, or null. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
  };
}
