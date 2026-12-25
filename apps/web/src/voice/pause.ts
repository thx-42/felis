/** Quiet for this long after words: the sentence is over. */
const pauseMs = 1_300;
/** Below this level, a microphone hears nothing worth sending. */
const quietest = 0.012;

/**
 * Tells when someone who was speaking has stopped, from the loudness of the
 * microphone. The room's own noise is learnt as it goes.
 */
export function createPauseDetector() {
  let floor = quietest / 3;
  let lastVoice: number | undefined;
  return {
    /** Whether anything was said at all. */
    heard: () => lastVoice !== undefined,
    /** True once, when the pause is long enough. */
    listen(level: number, now: number): boolean {
      const voice = level > Math.max(quietest, floor * 3);
      if (voice) lastVoice = now;
      else floor = floor * 0.95 + level * 0.05;
      return lastVoice !== undefined && now - lastVoice >= pauseMs;
    },
  };
}

/** Watches an open microphone; returns how to stop watching. */
export function watchPause(
  stream: MediaStream,
  onPause: () => void,
): { heard: () => boolean; stop: () => void } {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const detector = createPauseDetector();
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    const power = samples.reduce((sum, value) => sum + value * value, 0);
    const level = Math.sqrt(power / samples.length);
    if (detector.listen(level, performance.now())) {
      clearInterval(timer);
      onPause();
    }
  }, 100);
  return {
    heard: detector.heard,
    stop() {
      clearInterval(timer);
      void context.close();
    },
  };
}
