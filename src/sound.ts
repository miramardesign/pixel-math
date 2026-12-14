// Sounds, made on the phone (no sound files). The phone only allows sound
// after a tap, so unlockAudio() is called from the first one.

let audio: AudioContext | null = null;

export const unlockAudio = () => {
  audio ??= new AudioContext();
  if (audio.state === "suspended") void audio.resume();
};

// Plays notes: [frequency in Hz, start in seconds, length in seconds].
const notes = (list: [number, number, number][], type: OscillatorType, volume: number) => {
  unlockAudio();
  const ctx = audio!;
  const now = ctx.currentTime;
  for (const [freq, start, length] of list) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + start);
    gain.gain.exponentialRampToValueAtTime(volume, now + start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + start);
    osc.stop(now + start + length + 0.05);
  }
};

// A soft click for each keypad press.
export const click = () => notes([[1200, 0, 0.04]], "sine", 0.08);

// Right answer: two quick rising notes.
export const yay = () =>
  notes(
    [
      [784, 0, 0.25],
      [1047, 0.12, 0.45],
    ],
    "triangle",
    0.3
  );

// Wrong answer: a gentle low "boop boop", not a harsh buzzer.
export const oops = () =>
  notes(
    [
      [330, 0, 0.25],
      [247, 0.2, 0.4],
    ],
    "sine",
    0.3
  );

// End of a round: a little fanfare.
export const fanfare = () =>
  notes(
    [
      [523, 0, 0.2],
      [659, 0.15, 0.2],
      [784, 0.3, 0.2],
      [1047, 0.45, 0.7],
    ],
    "triangle",
    0.3
  );
