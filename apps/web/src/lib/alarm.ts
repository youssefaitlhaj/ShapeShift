/**
 * The rest-over alarm: a beep pattern and a vibration, repeating until stopped.
 *
 * The sound is synthesised with Web Audio rather than played from a file, so
 * there is nothing to download and nothing to cache for offline use.
 *
 * Browsers only let a page make sound after the person has interacted with it,
 * and they decide that at the moment the audio context is created or resumed.
 * By the time a rest runs out the last tap was minutes ago, so the context is
 * unlocked early -- on the tap that ticks a set -- and simply reused later.
 */

let context: AudioContext | null = null;

/** Call from inside a tap or click. Safe to call as often as you like. */
export function unlockAlarm(): void {
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume();
    // iOS Safari only counts audio as unlocked once something has played.
    const silence = context.createBufferSource();
    silence.buffer = context.createBuffer(1, 1, 22_050);
    silence.connect(context.destination);
    silence.start(0);
  } catch {
    // No Web Audio (very old browsers): the alarm falls back to vibration.
  }
}

function beep(ctx: AudioContext, at: number, frequency: number, duration: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = frequency;
  // A short attack and release; a hard-edged square of sound clicks.
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + duration + 0.02);
}

/** One ring: three rising beeps and a double buzz. */
function ring(): void {
  if (context !== null && context.state === "running") {
    const t = context.currentTime;
    beep(context, t, 880, 0.16);
    beep(context, t + 0.22, 880, 0.16);
    beep(context, t + 0.44, 1175, 0.3);
  }
  navigator.vibrate?.([300, 150, 300]);
}

/** How often the alarm repeats, in milliseconds. */
const EVERY_MS = 1600;

/**
 * Starts ringing and keeps ringing. Returns the function that stops it --
 * which also cancels a vibration already in progress.
 */
export function startAlarm(): () => void {
  ring();
  const timer = window.setInterval(ring, EVERY_MS);
  return () => {
    window.clearInterval(timer);
    navigator.vibrate?.(0);
  };
}
