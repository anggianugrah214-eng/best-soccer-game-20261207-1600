// All sound is synthesised with WebAudio — no audio files, no network.
// A kick thump, a referee's whistle, a goal cheer built from filtered noise,
// and a low crowd murmur that swells after a goal.

export function createAudio() {
  let ctx = null;
  let muted = false;
  let murmur = null;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      startMurmur();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  /** The crowd's bed: looped filtered noise, very quiet, swelling on goals. */
  function startMurmur() {
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.018;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
    murmur = { gain };
  }

  function swell(amount) {
    if (!murmur) return;
    const t = ctx.currentTime;
    murmur.gain.gain.cancelScheduledValues(t);
    murmur.gain.gain.setValueAtTime(murmur.gain.gain.value, t);
    murmur.gain.gain.linearRampToValueAtTime(Math.min(0.09, 0.018 + amount), t + 0.15);
    murmur.gain.gain.linearRampToValueAtTime(0.018, t + 3.2);
  }

  function thump(freq, dur, vol) {
    const c = ensure();
    if (!c || muted) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, c.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.35), c.currentTime + dur);
    gain.gain.setValueAtTime(vol, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    osc.connect(gain).connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + dur);
  }

  function whistleBlast(times) {
    const c = ensure();
    if (!c || muted) return;
    for (let i = 0; i < times; i++) {
      const start = c.currentTime + i * 0.34;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(2350, start);
      osc.frequency.setValueAtTime(2150, start + 0.12);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.055, start + 0.02);
      gain.gain.setValueAtTime(0.055, start + 0.24);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      osc.connect(gain).connect(c.destination);
      osc.start(start);
      osc.stop(start + 0.32);
    }
  }

  function cheer() {
    const c = ensure();
    if (!c || muted) return;
    const len = c.sampleRate * 1.6;
    const buffer = c.createBuffer(1, len, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len) * 0.9;
    }
    const src = c.createBufferSource();
    src.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.6;
    const gain = c.createGain();
    gain.gain.value = 0.5;
    src.connect(filter).connect(gain).connect(c.destination);
    src.start();
    swell(0.05);
    // A little rising chord under the roar.
    [523, 659, 784].forEach((f, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const t = c.currentTime + i * 0.07;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      osc.connect(g).connect(c.destination);
      osc.start(t);
      osc.stop(t + 1);
    });
  }

  return {
    /** Call from any user gesture so the context is allowed to start. */
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    isMuted() { return muted; },
    kick(power = 0.5) { thump(150 + power * 60, 0.12, 0.25 + power * 0.3); },
    pass() { thump(190, 0.08, 0.18); },
    whistle(kind) { whistleBlast(kind === 'fulltime' ? 3 : 1); },
    goal() { cheer(); whistleBlast(1); },
    save() { thump(110, 0.15, 0.3); },
  };
}
