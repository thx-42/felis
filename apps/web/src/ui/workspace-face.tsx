import { type AgentAppearance, graphemes } from "@felis/shared";
import { CatAvatar } from "../avatar/cat-avatar.tsx";

export type Faced = {
  name: string;
  icon?: string | undefined;
  color?: string | undefined;
  cat?: AgentAppearance | null | undefined;
  avatarUrl?: string | null | undefined;
};

/** The first letters of the first two words, as on Discord. */
export function initials(name: string): string {
  const letters = name
    .split(/[\s\-_]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => graphemes(word)[0] ?? "")
    .join("");
  return letters.toUpperCase() || "·";
}

// A letter chosen before initials existed reads as no choice at all.
const emoji = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

const filling = "absolute inset-0 grid place-items-center";

/**
 * What stands for a workspace in its tile: a photo, a cat or an emoji on its
 * colour, else its initials. The tile is `relative` and clips.
 */
export function WorkspaceFace({ workspace }: { workspace: Faced }) {
  const { avatarUrl, cat, icon = "", color, name } = workspace;
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt=""
        className="absolute inset-0 size-full object-cover"
      />
    );
  }
  if (cat) {
    return (
      <span className={filling} style={{ background: color }}>
        <CatAvatar seed={name} kind="agent" appearance={cat} size={32} still />
      </span>
    );
  }
  if (emoji.test(icon)) {
    return (
      <span className={`${filling} text-xl`} style={{ background: color }}>
        {icon}
      </span>
    );
  }
  return initials(name);
}
