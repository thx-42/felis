import type { AgentAppearance, Workspace } from "@felis/shared";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { Dither } from "../kit/bits.tsx";
import { hueOf, skin } from "../kit/hue.ts";
import { WorkspaceFace } from "../ui/workspace-face.tsx";

export type Faced = {
  handle: string;
  name: string;
  appearance?: AgentAppearance | null | undefined;
  avatarUrl?: string | null | undefined;
};

/** A cat with nothing behind it, or a person's photo. */
export function Face({
  who,
  size,
  human = false,
  mood,
}: {
  who: Faced;
  size?: number | undefined;
  human?: boolean;
  mood?: AgentAppearance["mood"] | undefined;
}) {
  return (
    <span className={human ? "m-av m-me" : "m-av"} style={skin({ s: size })}>
      {who.avatarUrl ? (
        <img src={who.avatarUrl} alt="" className="m-photo" />
      ) : (
        <CatAvatar
          seed={who.handle}
          kind={human ? "human" : "agent"}
          appearance={who.appearance}
          size={size ?? 48}
          mood={mood}
        />
      )}
    </span>
  );
}

type Spaced = Pick<Workspace, "id" | "name"> &
  Partial<Pick<Workspace, "icon" | "color" | "cat" | "avatarUrl">>;

/** A space's square, its colour dissolving behind its letter. */
export function SpaceTile({
  space,
  size = 32,
}: {
  space: Spaced;
  size?: number;
}) {
  return (
    <span
      className="m-ic m-w"
      aria-hidden="true"
      style={{ ...skin({ h: hueOf(space.color) }), width: size, height: size }}
    >
      <Dither className="m-in-tile" />
      <span className="relative grid size-full place-items-center">
        <WorkspaceFace workspace={space} />
      </span>
    </span>
  );
}
