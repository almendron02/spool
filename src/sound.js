let audio;
let strike;
let returnBell;

export function preloadReturnBell() {
  returnBell ??= new Audio('/audio/olympia-return.m4a');
  returnBell.volume = 0.22;
}

export function playSound(kind) {
  try {
    if (kind === 'return') {
      preloadReturnBell();
      returnBell.currentTime = 0;
      void returnBell.play().catch(() => {});
      return;
    }
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume().catch(() => {});
    const now = audio.currentTime;
    if (kind === 'bell') {
      for (const [frequency, volume, tail] of [[1280, 0.044, 0.34], [2630, 0.015, 0.2]]) {
        const tone = audio.createOscillator();
        const gain = audio.createGain();
        tone.frequency.value = frequency;
        gain.gain.setValueAtTime(volume, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + tail);
        tone.connect(gain).connect(audio.destination);
        tone.start(now);
        tone.stop(now + tail);
      }
      return;
    }
    if (!strike) {
      strike = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.061), audio.sampleRate);
      const waveform = strike.getChannelData(0);
      for (let i = 0; i < waveform.length; i++) {
        const time = i / audio.sampleRate;
        const rebound = Math.max(0, time - 0.017);
        const impact = Math.exp(-time * 300) + (rebound ? 0.24 * Math.exp(-rebound * 210) : 0);
        waveform[i] = impact * (0.67 * (Math.random() * 2 - 1) + 0.33 * Math.sin(time * 2 * Math.PI * 720));
      }
    }
    const hits = {
      strike: [[0, 0.95 + Math.random() * 0.14, 0.2]],
      space: [[0, 0.66, 0.115]],
      tab: [[0, 1.2, 0.065], [0.045, 0.73, 0.15]],
    };
    for (const [offset, rate, volume] of hits[kind]) {
      const key = audio.createBufferSource();
      const gain = audio.createGain();
      key.buffer = strike;
      key.playbackRate.value = rate;
      gain.gain.value = volume;
      key.connect(gain).connect(audio.destination);
      key.start(now + offset);
    }
  } catch {
    // The document can still be operated without audio.
  }
}
