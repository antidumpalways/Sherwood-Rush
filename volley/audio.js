// Sound effects and music. Recorded files are used when they load; otherwise a
// synthesized version plays, so the game is never silent and never waits.
// Sources and licences are listed in assets/CREDITS.md.
(() => {
  "use strict";

  const variants = (name, count) => Array.from({ length: count }, (_, index) => `assets/sfx/${name}-${index + 1}.ogg`);
  // Each effect picks one of its recordings at random.
  const SAMPLES = {
    hit: { files: variants("hit", 4), volume: .22 },
    break: { files: variants("break", 3), volume: .45 },
    blocked: { files: variants("blocked", 3), volume: .3 },
    explode: { files: variants("explode", 3), volume: .55 },
    shield: { files: variants("shield", 2), volume: .7 },
    boss: { files: variants("boss", 2), volume: .55 },
    pickup: { files: variants("pickup", 3), volume: .4 },
    launch: { files: variants("launch", 2), volume: .13 },
    coins: { files: variants("coins", 1), volume: .5 },
    click: { files: variants("click", 2), volume: .35 },
    deal: { files: variants("deal", 1), volume: .35 },
    upgrade: { files: variants("upgrade", 1), volume: .5 }
  };
  // One song per act, then the two endings.
  const SONGS = ["exploration", "rising-moon", "battle"];
  const ENDINGS = ["victory", "defeat"];
  const MUSIC_VOLUME = .34;

  // A minor pentatonic scale: every combination of these notes sounds consonant.
  const SCALE = [0, 3, 5, 7, 10];
  const note = (step, base = 220) => base * 2 ** ((Math.floor(step / 5) * 12 + SCALE[((step % 5) + 5) % 5]) / 12);
  // One synthesized chord loop per act, as scale steps for the bass.
  const ACTS = [
    { bass: [0, 3, 1, 2], beat: .42 },
    { bass: [1, 0, 4, 2], beat: .38 },
    { bass: [0, 1, 0, 4], beat: .32 }
  ];

  // The chorus of "Jingle Bells" (J. Pierpont, 1857, public domain) as [MIDI note, beats]; 0 rests.
  const CAROL = [
    [76, 1], [76, 1], [76, 2], [76, 1], [76, 1], [76, 2], [76, 1], [79, 1], [72, 1.5], [74, .5], [76, 4],
    [77, 1], [77, 1], [77, 1.5], [77, .5], [77, 1], [76, 1], [76, 1], [76, .5], [76, .5], [76, 1], [74, 1], [74, 1], [76, 1], [74, 2], [79, 2],
    [76, 1], [76, 1], [76, 2], [76, 1], [76, 1], [76, 2], [76, 1], [79, 1], [72, 1.5], [74, .5], [76, 4],
    [77, 1], [77, 1], [77, 1.5], [77, .5], [77, 1], [76, 1], [76, 1], [76, .5], [76, .5], [79, 1], [79, 1], [77, 1], [74, 1], [72, 4], [0, 4]
  ];
  // Seconds per beat for each act: the tune hurries as the run goes on.
  const CAROL_PACE = [.27, .25, .22];
  // Christmas is over: the recorded songs play again. For the next one, use Boolean(globalThis.VolleyFestive?.on).
  const festive = () => false;
  const pitch = midi => 440 * 2 ** ((midi - 69) / 12);

  let enabled = true;
  let context;
  let effects;
  let synthMusic;
  let noise;
  let timer;
  let act = 0;
  let beat = 0;
  let nextBeat = 0;
  // The song that should be playing, or undefined between runs.
  let wanted;
  const last = new Map();
  const buffers = new Map();
  const players = new Map();
  const broken = new Set();

  function unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!enabled || !Audio) return false;
    if (!context) {
      context = new Audio();
      effects = context.createGain();
      synthMusic = context.createGain();
      synthMusic.gain.value = .5;
      effects.connect(context.destination);
      synthMusic.connect(context.destination);
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
      void loadSamples();
    }
    if (context.state === "suspended") void context.resume().catch(() => {});
    return true;
  }

  async function loadSamples() {
    await Promise.all(Object.entries(SAMPLES).map(async ([name, { files }]) => {
      const loaded = await Promise.all(files.map(async file => {
        try {
          const response = await fetch(file);
          if (!response.ok) return null;
          return await context.decodeAudioData(await response.arrayBuffer());
        } catch {
          // Some browsers cannot read this format. The synthesized sound stays.
          return null;
        }
      }));
      const usable = loaded.filter(Boolean);
      if (usable.length) buffers.set(name, usable);
    }));
  }

  function sample(name, rate = 1) {
    const choices = buffers.get(name);
    if (!choices || !unlock()) return false;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = choices[Math.floor(Math.random() * choices.length)];
    source.playbackRate.value = rate;
    gain.gain.value = SAMPLES[name].volume;
    source.connect(gain).connect(effects);
    source.start();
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

  // One shake of sleigh bells: a few high partials that do not quite agree.
  function jingle(delay, volume, output) {
    for (const frequency of [2350, 2960, 3520, 4180]) tone(frequency * (.99 + Math.random() * .02), { length: .11, volume, type: "sine", delay, output });
  }

  const sounds = {
    bells: () => { for (let index = 0; index < 14; index += 1) jingle(index * .19, index % 2 ? .01 : .018); },
    present: () => {
      [72, 76, 79, 84].forEach((midi, index) => tone(pitch(midi), { length: .5, volume: .06, type: "sine", delay: index * .08 }));
      jingle(.34, .016);
    },
    launch: () => spaced("launch", 70) && (sample("launch", 1.35 + Math.random() * .25)
      || tone(190, { length: .09, volume: .025, type: "sawtooth", slide: 90 })),
    click: () => spaced("click", 60) && (sample("click") || tone(520, { length: .04, volume: .02 })),
    deal: () => sample("deal") || fanfare([7, 12], .07, .03),
    coins: () => sample("coins") || fanfare([12, 15, 17], .06, .03),
    // The pitch climbs as the combo grows.
    hit: hits => {
      if (!spaced("hit", 42)) return;
      const step = Math.min(hits, 22);
      if (!sample("hit", .85 + step * .035)) tone(note(step, 262), { length: .09, volume: .035 });
      // A soft note over the wood keeps the rising combo audible.
      else tone(note(step, 262), { length: .07, volume: .014 });
    },
    break: () => spaced("break", 60) && (sample("break", .9 + Math.random() * .2) || crackle(.14, .09, 2200)),
    blocked: () => spaced("blocked", 90) && (sample("blocked") || tone(1180, { length: .08, volume: .02, type: "square", slide: 700 })),
    burn: () => spaced("burn", 110) && crackle(.22, .05, 900),
    explode: () => {
      if (!spaced("explode", 90)) return;
      sample("explode", .8);
      crackle(.5, .2, 1400);
      tone(120, { length: .45, volume: .12, type: "sine", slide: 40 });
    },
    heal: () => spaced("heal", 200) && fanfare([7, 9], .08, .025),
    pickup: () => {
      if (!spaced("pickup", 60)) return;
      sample("pickup", 1.1);
      tone(note(12, 262), { length: .16, volume: .04, type: "sine", slide: note(17, 262) });
    },
    upgrade: () => {
      sample("upgrade");
      fanfare([5, 7, 9, 12], .07, .035);
    },
    frost: () => fanfare([14, 12, 10, 14], .1, .035),
    shield: () => {
      if (sample("shield", .8)) return;
      tone(300, { length: .5, volume: .1, type: "square", slide: 90 });
      crackle(.35, .12, 3000);
    },
    boss: () => {
      if (sample("boss", .6)) setTimeout(() => enabled && sample("boss", .55), 320);
      else [0, .28].forEach(delay => tone(73, { length: .5, volume: .14, type: "sawtooth", delay, slide: 55 }));
    },
    clear: () => fanfare([7, 10, 12, 15], .09),
    // The bow drawn by hand.
    creak: () => tone(105, { length: .42, volume: .022, type: "sawtooth", slide: 190, attack: .08 }),
    ready: () => tone(note(14, 262), { length: .09, volume: .03, type: "sine" }),
    twang: strong => {
      sample("launch", strong ? .82 : 1.3);
      tone(strong ? 330 : 420, { length: strong ? .22 : .12, volume: strong ? .09 : .045, type: "triangle", slide: 85 });
      if (strong) crackle(.09, .05, 2600);
    },
    bullseye: () => [17, 19, 22].forEach((step, index) => tone(note(step, 262), { length: .18, volume: .035, type: "sine", delay: index * .05 })),
    thud: () => spaced("thud", 70) && (tone(140, { length: .16, volume: .13, type: "sine", slide: 55 }), crackle(.1, .07, 700)),
    shatter: () => spaced("shatter", 80) && (sample("break", .7), crackle(.22, .12, 3200)),
    victory: () => ending("victory", () => fanfare([5, 7, 9, 10, 12, 15, 17], .13, .07)),
    defeat: () => ending("defeat", () => [7, 4, 2, 0].forEach((step, index) =>
      tone(note(step, 110), { length: .6, volume: .09, type: "sawtooth", delay: index * .2 })))
  };

  // Songs are streamed and only fetched when first needed.
  function player(name) {
    if (broken.has(name)) return null;
    if (!players.has(name)) {
      const element = new window.Audio(`assets/music/${name}.mp3`);
      element.loop = !ENDINGS.includes(name);
      element.volume = MUSIC_VOLUME;
      element.addEventListener("error", () => {
        broken.add(name);
        if (wanted === name) startSynth();
      });
      players.set(name, element);
    }
    return players.get(name);
  }

  function pauseSongs(except) {
    players.forEach((element, name) => {
      if (name !== except) element.pause();
    });
  }

  function ending(name, fallback) {
    const element = player(name);
    if (!element) return fallback();
    element.currentTime = 0;
    element.play().catch(fallback);
  }

  // The holiday tune, one note at a time, over soft bells and a bass.
  function carol() {
    const pace = CAROL_PACE[act];
    if (nextBeat < context.currentTime) nextBeat = context.currentTime + .05;
    while (nextBeat < context.currentTime + .4) {
      const delay = nextBeat - context.currentTime;
      const [midi, beats] = CAROL[beat % CAROL.length];
      if (midi) {
        tone(pitch(midi), { length: Math.max(.2, beats * pace * 1.4), volume: .045, type: "triangle", delay, output: synthMusic });
        tone(pitch(midi + 12), { length: beats * pace, volume: .009, type: "sine", delay, output: synthMusic });
        tone(pitch((midi === 77 ? 53 : midi === 74 || midi === 79 ? 55 : 48)), { length: beats * pace * .9, volume: .05, type: "sine", delay, output: synthMusic });
      }
      for (let index = 0; index < beats; index += 1) jingle(delay + index * pace, .004, synthMusic);
      beat += 1;
      nextBeat += beats * pace;
    }
  }

  function schedule() {
    if (!context || context.state !== "running" || document.hidden) return;
    if (festive()) return carol();
    const { bass, beat: length } = ACTS[act];
    if (nextBeat < context.currentTime) nextBeat = context.currentTime + .05;
    while (nextBeat < context.currentTime + .4) {
      const delay = nextBeat - context.currentTime;
      const root = bass[Math.floor(beat / 8) % bass.length];
      if (beat % 8 === 0) {
        tone(note(root, 55), { length: length * 8, volume: .07, type: "sine", delay, output: synthMusic, attack: .4 });
        tone(note(root + 7, 110), { length: length * 8, volume: .018, delay, output: synthMusic, attack: 1 });
      }
      // A sparse plucked line that never repeats the same way twice in a row.
      if ([0, 3, 5, 6].includes(beat % 8)) {
        const step = root + [0, 2, 4, 3][(beat * 7 >> 2) % 4] + (beat % 16 > 7 ? 5 : 0);
        tone(note(step, 220), { length: length * 1.6, volume: .022, delay, output: synthMusic });
      }
      if (act === 2 && beat % 4 === 0) tone(60, { length: .18, volume: .06, type: "sine", delay, slide: 35, output: synthMusic });
      beat += 1;
      nextBeat += length;
    }
  }

  function startSynth() {
    if (timer || !unlock()) return;
    nextBeat = 0;
    beat = 0;
    timer = setInterval(schedule, 120);
  }

  function stopSynth() {
    clearInterval(timer);
    timer = undefined;
    if (!context) return;
    // Notes already scheduled are silenced by swapping the channel.
    synthMusic.disconnect();
    synthMusic = context.createGain();
    synthMusic.gain.value = .5;
    synthMusic.connect(context.destination);
  }

  function stopMusic() {
    wanted = undefined;
    pauseSongs();
    stopSynth();
  }

  // Starts the song for an act, or keeps it running when it is already playing.
  function music(next) {
    act = Math.max(0, Math.min(ACTS.length - 1, next));
    wanted = SONGS[act];
    if (!enabled) return;
    unlock();
    // Over the holidays the carol, played in code, stands in for the recorded songs.
    if (festive()) {
      pauseSongs();
      startSynth();
      return;
    }
    pauseSongs(wanted);
    const element = player(wanted);
    if (!element) {
      startSynth();
      return;
    }
    stopSynth();
    // A refusal to autoplay is fine: the next tap starts the song.
    if (element.paused) element.play().catch(() => {});
  }

  // A hidden tab should be quiet.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseSongs();
    else if (wanted && enabled) music(act);
  });

  globalThis.VolleyAudio = Object.freeze({
    unlock,
    play(name, value) {
      if (enabled) sounds[name]?.(value);
    },
    music,
    stopMusic,
    setEnabled(value) {
      enabled = value;
      if (!value) {
        pauseSongs();
        stopSynth();
        void context?.suspend().catch(() => {});
      } else {
        unlock();
      }
    }
  });
})();
