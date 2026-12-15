import type { AgentSummary, ComputerAgent } from "@felis/shared";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { FelisCat } from "../avatar/felis-cat.tsx";
import { cn } from "../lib/cn.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { PixLoader } from "../ui/pix-loader.tsx";
import { seatText } from "./seat-state.ts";
import "./sleep.css";

export function MoonIcon({ className }: { className?: string }) {
  return (
    <LineIcon
      d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"
      className={cn("size-4", className)}
    />
  );
}

/** An agent's cat, eyes closed while it sleeps; felis's own without an agent. */
export function NappingCat({
  agent,
  size,
  asleep = true,
}: {
  agent?: Pick<AgentSummary, "handle" | "appearance"> | undefined;
  size: number;
  asleep?: boolean;
}) {
  const mood = asleep ? ("asleep" as const) : undefined;
  const cat = agent ? (
    <CatAvatar
      seed={agent.handle}
      kind="agent"
      appearance={agent.appearance}
      size={size}
      mood={mood}
    />
  ) : (
    <FelisCat size={size} mood={mood} />
  );
  if (!asleep) return cat;
  return (
    <span className="napping" style={{ fontSize: Math.max(11, size / 4.5) }}>
      {cat}
      <span className="napping-z" aria-hidden="true">
        <b>z</b>
        <b>z</b>
        <b>z</b>
      </span>
    </span>
  );
}

/** What an agent does in a computer: working, awake, in line or asleep. */
export function SeatState({ agent }: { agent: ComputerAgent }) {
  const { tone, text } = seatText(agent);
  return (
    <span
      className={cn(
        "inline-flex flex-none items-center gap-2 font-medium text-sm",
        tone === "moon"
          ? "text-accent"
          : tone === "wait"
            ? "text-warn"
            : "text-ink-2",
      )}
    >
      {tone === "busy" ? <PixLoader /> : null}
      {tone === "moon" ? <MoonIcon /> : null}
      {tone === "on" ? <i aria-hidden="true" className="dot" /> : null}
      {tone === "wait" ? <i aria-hidden="true" className="dot warn" /> : null}
      {text}
    </span>
  );
}
