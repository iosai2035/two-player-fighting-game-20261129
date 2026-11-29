// Sound, synthesized live with WebAudio — no audio files, no network. Every effect is a
// short envelope over an oscillator or filtered noise, so a punch, a block and a fireball
// each have their own material. A quiet bass-and-arpeggio loop runs under the fight.

export function createAudio() {
  let context = null;
  let master = null;
  let musicGain = null;
  let muted = false;
  let musicTimer = null;
  let musicStep = 0;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
      musicGain = context.createGain();
      musicGain.gain.value = 0.12;
      musicGain.connect(master);
      return true;
    } catch {
      return false;
    }
  }

  /** Resume the context on the first user gesture; browsers block audio before one. */
  function unlock() {
    if (ensure() && context.state === 'suspended') context.resume();
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    if (!context || muted) return;
    const t0 = context.currentTime + (delay || 0);
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  // One shared second of white noise, reused by every noise burst instead of building
  // a fresh buffer per effect (a punch, a block and a fireball all draw from it).
  let noiseBuffer = null;
  function getNoiseBuffer() {
    if (noiseBuffer) return noiseBuffer;
    const length = context.sampleRate;
    noiseBuffer = context.createBuffer(1, length, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    return noiseBuffer;
  }

  function noise(dur, vol, filterFreq, delay, type) {
    if (!context || muted) return;
    const t0 = context.currentTime + (delay || 0);
    const source = context.createBufferSource();
    source.buffer = getNoiseBuffer();
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type || 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = context.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(t0);
    source.stop(t0 + dur + 0.05);
  }

  const sfx = {
    /** A short thump: low sine drop plus a noise snap. */
    hit(light) {
      tone(light ? 220 : 140, 0.09, 'sine', 0.7, 60);
      noise(0.06, light ? 0.25 : 0.45, 1800);
    },
    heavy() {
      tone(110, 0.16, 'sine', 0.9, 45);
      noise(0.14, 0.6, 900);
      tone(55, 0.2, 'square', 0.25, 30);
    },
    block() {
      tone(880, 0.05, 'square', 0.22, 660);
      noise(0.04, 0.2, 4200, 0, 'highpass');
    },
    whiff() {
      noise(0.12, 0.16, 1200, 0, 'bandpass');
    },
    jump() {
      tone(280, 0.12, 'sine', 0.25, 520);
    },
    dash() {
      noise(0.1, 0.2, 2400, 0, 'bandpass');
    },
    fireball() {
      noise(0.35, 0.4, 900);
      tone(320, 0.3, 'sawtooth', 0.16, 90);
    },
    uppercut() {
      tone(180, 0.14, 'sawtooth', 0.35, 720);
      noise(0.1, 0.3, 1600);
    },
    ko() {
      tone(90, 0.7, 'sine', 1.0, 28);
      noise(0.6, 0.8, 500);
      tone(440, 0.5, 'triangle', 0.2, 110, 0.05);
    },
    round() {
      tone(523, 0.12, 'triangle', 0.4);
      tone(784, 0.2, 'triangle', 0.4, undefined, 0.12);
    },
    select() {
      tone(660, 0.07, 'triangle', 0.35);
      tone(990, 0.09, 'triangle', 0.3, undefined, 0.06);
    },
    denied() {
      tone(160, 0.14, 'square', 0.25, 110);
    },
  };

  // A 16-step loop: a driving bass line with a sparse minor arpeggio on top. Each step is
  // an eighth note at 132 bpm; the scheduler re-arms itself so the loop never drifts.
  const BASS = [55, 0, 55, 0, 65.4, 0, 55, 0, 49, 0, 49, 0, 58.3, 0, 73.4, 0];
  const ARP = [220, 0, 261.6, 329.6, 0, 261.6, 220, 0, 196, 0, 246.9, 293.7, 0, 246.9, 196, 0];
  const STEP_MS = (60 / 132 / 2) * 1000;

  function musicTick() {
    if (!context || muted) return;
    const bass = BASS[musicStep % 16];
    const arp = ARP[musicStep % 16];
    if (bass) tone(bass, 0.22, 'triangle', 0.5);
    if (arp) tone(arp, 0.16, 'square', 0.06);
    musicStep += 1;
  }

  function startMusic() {
    if (!ensure() || musicTimer !== null) return;
    musicTimer = window.setInterval(musicTick, STEP_MS);
  }

  function stopMusic() {
    if (musicTimer !== null) {
      window.clearInterval(musicTimer);
      musicTimer = null;
    }
  }

  return {
    unlock,
    sfx,
    startMusic,
    stopMusic,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted() { return muted; },
  };
}
