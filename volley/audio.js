// All sound is synthesized, so the game loads without any audio files.
(() => {
  "use strict";

  // A minor pentatonic scale: every combination of these notes sounds consonant.
  const SCALE = [0, 3, 5, 7, 10];
  const note = (step, base = 220) => base * 2 ** ((Math.floor(step / 5) * 12 + SCALE[((step % 5) + 5) % 5]) / 12);
  // One chord loop per act, as scale steps for the bass.
  const ACTS = [
    { bass: [0, 3, 1, 2], beat: .42 },
    { bass: [1, 0, 4, 2], beat: .38 },
    { bass: [0, 1, 0, 4], beat: .32 }
  ];

  let enabled = true;
  let context;
  let effects;
  let music;
  let noise;
  let timer;
  let act = 0;
  let beat = 0;
  let nextBeat = 0;
  const last = new Map();

  function unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!enabled || !Audio) return false;
    if (!context) {
      context = new Audio();
      effects = context.createGain();
      music = context.createGain();
      music.gain.value = .5;
      effects.connect(context.destination);
      music.connect(context.destination);
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
    }
    if (context.state === "suspended") void context.resume().catch(() => {});
    return true;
  }

  function tone(frequency, { length = .1, volume = .04, type = "triangle", delay = 0, slide, output, attack = .005 } = {}) {
    if (!unlock()) return;
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (slide) oscillator.frequency.exponentialRampToValueAtTime(slide, start + length);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, start + length);
    oscillator.connect(gain).connect(output ?? effects);
    oscillator.start(start);
    oscillator.stop(start + length + .02);
  }

  function crackle(length, volume, frequency) {
    if (!unlock()) return;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = noise;
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(frequency, context.currentTime);
    filter.frequency.exponentialRampToValueAtTime(80, context.currentTime + length);
    gain.gain.setValueAtTime(volume, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + length);
    source.connect(filter).connect(gain).connect(effects);
    source.start();
    source.stop(context.currentTime + length);
  }

  // Skips a sound that would repeat faster than the ear can separate.
  function spaced(name, gap) {
    const now = performance.now();
    if (now - (last.get(name) ?? 0) < gap) return false;
    last.set(name, now);
    return true;
  }

  function fanfare(steps, spacing, volume = .06) {
    steps.forEach((step, index) => tone(note(step, 330), { length: .4, volume, type: "triangle", delay: index * spacing }));
  }

  const sounds = {
    launch: () => spaced("launch", 70) && tone(190, { length: .09, volume: .025, type: "sawtooth", slide: 90 }),
    // Climbs the scale as the combo grows.
    hit: hits => spaced("hit", 42) && tone(note(Math.min(hits, 22), 262), { length: .09, volume: .035 }),
    break: () => spaced("break", 60) && crackle(.14, .09, 2200),
    blocked: () => spaced("blocked", 90) && tone(1180, { length: .08, volume: .02, type: "square", slide: 700 }),
    burn: () => spaced("burn", 110) && crackle(.22, .05, 900),
    explode: () => {
      if (!spaced("explode", 90)) return;
      crackle(.5, .22, 1400);
      tone(120, { length: .45, volume: .12, type: "sine", slide: 40 });
    },
    heal: () => spaced("heal", 200) && fanfare([7, 9], .08, .025),
    pickup: () => spaced("pickup", 60) && tone(note(12, 262), { length: .16, volume: .05, type: "sine", slide: note(17, 262) }),
    upgrade: () => fanfare([5, 7, 9, 12], .07),
    frost: () => fanfare([14, 12, 10, 14], .1, .035),
    shield: () => {
      tone(300, { length: .5, volume: .1, type: "square", slide: 90 });
      crackle(.35, .12, 3000);
    },
    boss: () => [0, .28].forEach(delay => tone(73, { length: .5, volume: .14, type: "sawtooth", delay, slide: 55 })),
    clear: () => fanfare([7, 10, 12, 15], .09),
    victory: () => fanfare([5, 7, 9, 10, 12, 15, 17], .13, .07),
    defeat: () => [7, 4, 2, 0].forEach((step, index) => tone(note(step, 110), { length: .6, volume: .09, type: "sawtooth", delay: index * .2 }))
  };

  function schedule() {
    if (!context || context.state !== "running" || document.hidden) return;
    const { bass, beat: length } = ACTS[act];
    if (nextBeat < context.currentTime) nextBeat = context.currentTime + .05;
    while (nextBeat < context.currentTime + .4) {
      const delay = nextBeat - context.currentTime;
      const root = bass[Math.floor(beat / 8) % bass.length];
      if (beat % 8 === 0) {
        tone(note(root, 55), { length: length * 8, volume: .07, type: "sine", delay, output: music, attack: .4 });
        tone(note(root + 7, 110), { length: length * 8, volume: .018, delay, output: music, attack: 1 });
      }
      // A sparse plucked line that never repeats the same way twice in a row.
      if ([0, 3, 5, 6].includes(beat % 8)) {
        const step = root + [0, 2, 4, 3][(beat * 7 >> 2) % 4] + (beat % 16 > 7 ? 5 : 0);
        tone(note(step, 220), { length: length * 1.6, volume: .022, delay, output: music });
      }
      if (act === 2 && beat % 4 === 0) tone(60, { length: .18, volume: .06, type: "sine", delay, slide: 35, output: music });
      beat += 1;
      nextBeat += length;
    }
  }

  function stopMusic() {
    clearInterval(timer);
    timer = undefined;
    if (!context) return;
    // Notes already scheduled are silenced by swapping the channel.
    music.disconnect();
    music = context.createGain();
    music.gain.value = .5;
    music.connect(context.destination);
  }

  globalThis.VolleyAudio = Object.freeze({
    unlock,
    play(name, value) {
      if (enabled) sounds[name]?.(value);
    },
    // Starts the loop for an act, or keeps it running when it is already playing.
    music(next) {
      act = Math.max(0, Math.min(ACTS.length - 1, next));
      if (!enabled || timer || !unlock()) return;
      nextBeat = 0;
      timer = setInterval(schedule, 120);
    },
    stopMusic,
    setEnabled(value) {
      enabled = value;
      if (!value) {
        stopMusic();
        void context?.suspend().catch(() => {});
      } else {
        unlock();
      }
    }
  });
})();
