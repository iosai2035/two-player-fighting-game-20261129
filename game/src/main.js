// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between screens: title, character select, fight, paused and
// match over. Mouse clicks and keys both drive the menus; the fight itself is keyboard.
//
// ?seed=N fixes the random pattern. ?shot=start|play|special|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.
import { BEST_KEY, FIELD, FIGHTERS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, PHASE_MATCH_END } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import {
  BUTTONS, createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY,
  SCREEN_SELECT, SCREEN_TITLE,
} from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  // A fixed lively moment for the title scene (flame flicker, torch flames); the fight
  // scenes use the match clock, which is where the action stopped.
  const time = name === 'start' ? 2.5 : world.state.clock;
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, 'ember', time);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let mode = 'versus';
  /** P1's picked fighter id on the select screen. */
  let pick = 'ember';
  let accumulator = 0;
  let last = performance.now();
  let time = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startMatch(nextMode) {
    mode = nextMode;
    const other = pick === 'ember' ? 'gale' : 'ember';
    world.setFighters(pick, other);
    world.startMatch(mode);
    screen = SCREEN_PLAY;
    audio.unlock();
    audio.startMusic();
    announce(`Round 1. ${FIGHTERS[pick].name} versus ${FIGHTERS[other].name}. Fight!`);
  }

  function endMatch() {
    screen = SCREEN_OVER;
    audio.stopMusic();
    const winner = world.state.fighters[world.state.matchWinner];
    announce(`${winner.def.name} wins the match.`);
  }

  /** Convert a click's CSS pixels into logical 1280x720 coordinates. */
  function toLogical(click) {
    const scale = Math.min(click.w / FIELD.width, click.h / FIELD.height);
    const ox = (click.w - FIELD.width * scale) / 2;
    const oy = (click.h - FIELD.height * scale) / 2;
    return { x: (click.x - ox) / scale, y: (click.y - oy) / scale };
  }

  function inside(point, box) {
    return point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;
  }

  function handleClick() {
    const click = input.takeClick();
    if (!click) return;
    const point = toLogical(click);
    audio.unlock();
    if (screen === SCREEN_TITLE) {
      if (inside(point, BUTTONS.versus)) {
        audio.sfx.select();
        mode = 'versus';
        screen = SCREEN_SELECT;
        announce('Choose your fighter.');
      } else if (inside(point, BUTTONS.cpu)) {
        audio.sfx.select();
        mode = 'cpu';
        screen = SCREEN_SELECT;
        announce('Choose your fighter.');
      }
    } else if (screen === SCREEN_SELECT) {
      if (point.x < 640 && point.y > 160 && point.y < 540) {
        pick = 'ember';
        audio.sfx.select();
      } else if (point.x >= 640 && point.y > 160 && point.y < 540) {
        pick = 'gale';
        audio.sfx.select();
      }
    } else if (screen === SCREEN_OVER) {
      if (inside(point, BUTTONS.rematch)) {
        audio.sfx.select();
        startMatch(mode);
      } else if (inside(point, BUTTONS.title)) {
        audio.sfx.select();
        screen = SCREEN_TITLE;
        announce('Ember Clash. Choose a mode.');
      }
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) {
        audio.unlock();
        audio.sfx.select();
        mode = 'versus';
        screen = SCREEN_SELECT;
        announce('Choose your fighter. Press 1 for Ember, 2 for Gale.');
      }
    } else if (screen === SCREEN_SELECT) {
      if (actions & ACTION_CONFIRM) {
        audio.sfx.select();
        startMatch(mode);
      }
    } else if (screen === SCREEN_PLAY) {
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      }
    } else if (screen === SCREEN_PAUSED) {
      if (actions & (ACTION_PAUSE | ACTION_CONFIRM)) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    } else if (screen === SCREEN_OVER) {
      if (actions & ACTION_CONFIRM) {
        audio.sfx.select();
        startMatch(mode);
      }
    }
  }

  /** Keys on the select screen: 1 picks Ember, 2 picks Gale. */
  function handleSelectKeys(event) {
    if (screen !== SCREEN_SELECT) return;
    if (event.code === 'Digit1') {
      pick = 'ember';
      audio.sfx.select();
    } else if (event.code === 'Digit2') {
      pick = 'gale';
      audio.sfx.select();
    }
  }
  window.addEventListener('keydown', handleSelectKeys);

  function playEvent(event) {
    switch (event.type) {
      case 'hit':
        if (event.key === 'heavy' || event.key === 'uppercut') audio.sfx.heavy();
        else audio.sfx.hit(event.key === 'jab');
        break;
      case 'block':
        audio.sfx.block();
        break;
      case 'jump':
        audio.sfx.jump();
        break;
      case 'dash':
        audio.sfx.dash();
        break;
      case 'attack':
        if (event.key === 'uppercut') audio.sfx.uppercut();
        else if (event.key === 'special') audio.sfx.fireball();
        else audio.sfx.whiff();
        break;
      case 'denied':
        audio.sfx.denied();
        break;
      case 'ko':
        audio.sfx.ko();
        announce(`${event.winner.def.name} takes the round.`);
        break;
      case 'round':
        audio.sfx.round();
        break;
      case 'matchend':
        announce(`${event.winner.def.name} wins the match.`);
        break;
      default:
        break;
    }
  }

  function step() {
    if (screen !== SCREEN_PLAY) return;
    const events = world.step(STEP, [input.p1, input.p2]);
    for (const event of events) playEvent(event);
    if (world.state.phase === PHASE_MATCH_END && world.state.phaseTime > 0.5) endMatch();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    time += dt;
    accumulator += dt;
    handleClick();
    handleActions();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    // The title screen's backdrop idles: fighters breathe behind the panel.
    if (screen === SCREEN_TITLE || screen === SCREEN_SELECT) {
      world.state.clock += STEP;
      for (const f of world.fighters) f.idleTime += STEP;
    }
    renderer.draw(world.state, screen, best, pick, time);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // Debug hook for automated play-tests (read-only state, no gameplay effect).
  window.__ember = { world, get screen() { return screen; } };

  announce('Ember Clash. Two-player fighting game. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
