import { useEffect, useMemo, useRef, useState } from "react";
import {
  boardMessageSchema,
  type ToBoard,
  tellBoard,
} from "./design-bridge.ts";

/** A time on the timeline, as "0:03.2": minutes, seconds, tenths. */
export function clock(ms: number): string {
  const tenths = Math.floor(Math.max(0, ms) / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = String(Math.floor((tenths % 600) / 10)).padStart(2, "0");
  return `${minutes}:${seconds}.${tenths % 10}`;
}

type Heard = { count: number; duration: number; t: number; playing: boolean };

/** Until told otherwise, a board's own CSS runs its animations. */
const unheard: Heard = { count: 0, duration: 0, t: 0, playing: true };

type FrameOf = () => Window | undefined | null;

/** What the board in this window says of its animations (D-273). */
function useHeard(frame: FrameOf) {
  const latest = useRef(frame);
  latest.current = frame;
  const [heard, setHeard] = useState(unheard);
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      const page = latest.current();
      if (!page || event.source !== page) return;
      const message = boardMessageSchema.safeParse(event.data);
      if (!message.success) return;
      const data = message.data;
      if (data.kind === "timeline") {
        const { count, duration, playing } = data;
        setHeard((last) => ({ ...last, count, duration, playing }));
      } else if (data.kind === "time") {
        const { t, playing } = data;
        setHeard((last) => ({ ...last, t, playing }));
      }
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);
  return { heard, setHeard, latest };
}

/**
 * The timeline of one board: what it says of its animations, and what plays,
 * pauses and seeks them.
 */
export function useTimeline(frame: FrameOf) {
  const { heard, setHeard, latest } = useHeard(frame);
  // Played once unless asked: a loop is chosen, not imposed.
  const [loop, setLooping] = useState(false);
  const playing = useRef(heard.playing);
  playing.current = heard.playing;
  const looping = useRef(loop);
  const commands = useMemo(() => {
    const tell = (message: ToBoard) =>
      tellBoard(latest.current() ?? undefined, message);
    const play = () => tell({ kind: "play", loop: looping.current });
    const pause = () => tell({ kind: "pause" });
    const seek = (t: number) => {
      // The slider follows the hand without waiting for the board.
      setHeard((last) => ({ ...last, t }));
      tell({ kind: "seek", t });
    };
    return {
      play,
      pause,
      seek,
      toggle: () => (playing.current ? pause() : play()),
      restart: () => {
        seek(0);
        play();
      },
      setLoop: (next: boolean) => {
        looping.current = next;
        setLooping(next);
        // The board only reads it with `play`.
        if (playing.current) play();
      },
    };
  }, [latest, setHeard]);
  return { ...heard, loop, ...commands };
}
export type Timeline = ReturnType<typeof useTimeline>;
