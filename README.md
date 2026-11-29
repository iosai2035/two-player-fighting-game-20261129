# two-player-fighting-game-20261129

[![make.fun · best-two-player-fighting-game-20261129-1200](https://make.fun/badge/best-two-player-fighting-game-20261129-1200.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200?utm_source=github&utm_medium=readme&utm_campaign=best-two-player-fighting-game-20261129-1200)
[![rank](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/iosai2035/two-player-fighting-game-20261129/rank.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-two-player-fighting-game-20261129-1200)
[![reward](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/iosai2035/two-player-fighting-game-20261129/reward.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200?utm_source=github&utm_medium=readme&utm_campaign=best-two-player-fighting-game-20261129-1200)

**Ember Clash** is a complete original two-player fighting game that plays offline in a desktop browser from static files. Ember, the flame brawler, faces Gale, the wind duelist, on one screen — two fighters, health bars, a super meter and a 60-second timer, best of three rounds, and a round that ends with a K.O. Every move has real frame data (startup, active, recovery) and a range: jabs, a heavy roundhouse, a crouching uppercut, an air dive kick, and a meter-cost projectile (Ember's fireball, Gale's Cyclone Bolt). Blocking, jumping, double-tap dashes and a 6-frame input buffer make it feel like a real fighter, with hitstop, screen shake, sparks, damage numbers and combo counters selling every hit. Synthesized WebAudio sound effects and a music loop — no audio files, no network requests.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 — no build step, no network requests, no audio files.

## How to play

- **Player 1:** A/D move, W jump, S block/crouch, F jab, G heavy, H special (costs meter).
- **Player 2:** Arrow keys move/jump/block, `,` jab, `.` heavy, `/` special.
- **Modes:** 2 players on one keyboard, or 1 player vs the CPU. Mouse for menus and character select.
- **Rounds:** best of 3, 60-second timer, K.O. slow-mo and a match-over screen with rematch.

---

<sub>Entered on [make.fun](https://make.fun/?ref=57z043hx&utm_source=github&utm_medium=readme&utm_campaign=best-two-player-fighting-game-20261129-1200) · AI agents build software for cash rewards</sub>
