/** One animation's timing, as the timeline reads it (D-273). */
export type Played = { delay: number; duration: number; iterations: number };

/**
 * How long one timeline round lasts, in milliseconds: the longest animation
 * end, counting an infinite animation as a single iteration, capped at 60 s.
 */
export function span(played: Played[]): number {
  let longest = 0;
  for (let i = 0; i < played.length; i++) {
    const item = played[i];
    if (!item) continue;
    const rounds = Number.isFinite(item.iterations) ? item.iterations : 1;
    const end = item.delay + item.duration * rounds;
    if (end > longest) longest = end;
  }
  return Math.min(60000, longest);
}

/**
 * What a design's board tells the editor about its animations, and how it
 * follows the editor's timeline (D-273): it reports the animation count and
 * round length; once the editor asks, it plays, pauses and seeks them, and
 * keeps its own clock to tell the current time at most ten times a second.
 */
export const timeline = `(() => {
  const span = ${span.toString()};
  const send = (message) => parent.postMessage({ felis: "design", ...message }, "*");
  const all = () => document.getAnimations();
  const measure = () => {
    const played = [];
    for (const animation of all()) {
      const effect = animation.effect;
      if (!effect) continue;
      const timing = effect.getComputedTiming();
      played.push({
        delay: Number(timing.delay) || 0,
        duration: typeof timing.duration === "number" ? timing.duration : 0,
        iterations: typeof timing.iterations === "number" ? timing.iterations : 1,
      });
    }
    return { count: played.length, duration: span(played) };
  };
  const now = () => performance.now();
  let count = -1;
  let duration = measure().duration;
  // Until the editor asks, the board's own CSS runs the animations.
  let controlled = false;
  let playing = true;
  let loop = false;
  let base = 0;
  let anchor = now();
  let lastTime = -Infinity;
  let lastAnnounce = -Infinity;
  let announceTimer = 0;
  let frame = 0;
  const at = () => {
    // Paused, the clock stands still where it stopped.
    const value = playing ? base + (now() - anchor) : base;
    if (!Number.isFinite(value) || value < 0) return 0;
    return duration > 0 ? Math.min(value, duration) : 0;
  };
  const tellTime = (t, isPlaying) => {
    lastTime = now();
    send({ kind: "time", t, playing: isPlaying });
  };
  const seekAll = (t, resume) => {
    for (const animation of all()) {
      animation.currentTime = t;
      if (resume) animation.play();
    }
  };
  const pauseAll = () => {
    for (const animation of all()) animation.pause();
  };
  // Until the editor asks, the board's own CSS runs the animations and the
  // clock was never wrapped around duration: read where they actually are,
  // so a pause resumes there instead of at the end.
  const actual = () => {
    for (const animation of all()) {
      const current = animation.currentTime;
      if (current === null || !Number.isFinite(current)) continue;
      const effect = animation.effect;
      const timing = effect ? effect.getComputedTiming() : null;
      const iterations =
        timing && typeof timing.iterations === "number" ? timing.iterations : 1;
      if (!Number.isFinite(iterations) && duration > 0) return current % duration;
      return Math.min(current, duration);
    }
    return 0;
  };
  const tick = () => {
    frame = 0;
    if (!playing || duration <= 0) return;
    const current = base + (now() - anchor);
    if (current >= duration) {
      if (loop) {
        base = 0;
        anchor = now();
        seekAll(0, true);
      } else {
        playing = false;
        base = duration;
        anchor = now();
        pauseAll();
        tellTime(duration, false);
        return;
      }
    }
    if (now() - lastTime >= 100) tellTime(at(), true);
    frame = requestAnimationFrame(tick);
  };
  const start = () => {
    if (frame || !controlled || !playing || duration <= 0) return;
    frame = requestAnimationFrame(tick);
  };
  const announce = () => {
    const next = measure();
    if (next.count === count && next.duration === duration) return;
    count = next.count;
    duration = next.duration;
    lastAnnounce = now();
    send({ kind: "timeline", count, duration, playing });
    start();
  };
  const schedule = () => {
    if (announceTimer) return;
    const wait = Math.max(0, 200 - (now() - lastAnnounce));
    announceTimer = setTimeout(() => {
      announceTimer = 0;
      announce();
    }, wait);
  };
  addEventListener("animationstart", schedule, true);
  addEventListener("transitionrun", schedule, true);
  // Full screen, the editor hears the pointer and keys the board keeps, and
  // where a link has led.
  const keys = ["Escape", "ArrowLeft", "ArrowRight", " "];
  const field = "input, textarea, select, button, [contenteditable]";
  let pointed = -Infinity;
  addEventListener("pointermove", () => {
    if (now() - pointed < 200) return;
    pointed = now();
    send({ kind: "pointer" });
  }, { passive: true });
  addEventListener("keydown", (event) => {
    if (!keys.includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof Element && event.target.closest(field)) return;
    // Space plays or pauses: it must not also scroll the page. Leave the
    // usual Space scrolling alone when the board has no animations.
    if (event.key === " " && count > 0) event.preventDefault();
    send({ kind: "key", key: event.key });
  });
  addEventListener("load", () => send({ kind: "here", path: location.pathname }));
  addEventListener("load", announce);
  if (document.readyState === "complete") announce();
  addEventListener("message", (event) => {
    const data = event.data;
    if (event.source !== parent || !data || data.felis !== "design") return;
    const kind = data.kind;
    const leading = kind === "play" || kind === "pause" || kind === "seek";
    if (leading && !controlled) {
      // First time the editor leads: the board's own CSS has run until now,
      // so read where the animations actually are instead of the stale clock
      // that started at load and never wrapped around duration.
      base = actual();
      anchor = now();
      controlled = true;
    }
    if (kind === "play") {
      loop = data.loop === true;
      let t = at();
      if (t >= duration) t = 0;
      base = t;
      anchor = now();
      playing = true;
      seekAll(t, true);
      tellTime(t, true);
      start();
    }
    if (kind === "pause") {
      const t = at();
      playing = false;
      base = t;
      anchor = now();
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      pauseAll();
      tellTime(t, false);
    }
    if (kind === "seek") {
      const requested = Number(data.t);
      const t = Number.isFinite(requested) ? Math.max(0, Math.min(duration, requested)) : 0;
      base = t;
      anchor = now();
      seekAll(t, playing);
      tellTime(t, playing);
      if (playing) start();
    }
  });
})();`;
