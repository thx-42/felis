import type { SidebarMember } from "@felis/shared";
import { Fragment, type ReactNode } from "react";
import { Face } from "./faces.tsx";

export type Named = Pick<
  SidebarMember,
  "handle" | "displayName" | "kind" | "appearance" | "avatarUrl"
>;

const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The text cut around the names it holds, whole words only, the longest name first. */
export function cutAtNames(text: string, names: readonly string[]): string[] {
  const known = names
    .filter(Boolean)
    .sort((left, right) => right.length - left.length)
    .map(escaped);
  if (known.length === 0) return [text];
  const found = new RegExp(
    `(?<![\\p{L}\\p{N}])(${known.join("|")})(?![\\p{L}\\p{N}])`,
    "gu",
  );
  return text.split(found);
}

function NamedFace({ who }: { who: Named }) {
  return (
    <span className="m-nmf">
      {who.displayName}
      <span aria-hidden="true">
        <Face
          human={who.kind === "human"}
          who={{ ...who, name: who.displayName }}
        />
      </span>
    </span>
  );
}

/** A sentence where every agent named wears its face, right after its name. */
export function WithFaces({
  members,
  children,
}: {
  members: readonly Named[];
  children?: ReactNode;
}) {
  const names = members.map((one) => one.displayName);
  return [children].flat().map((part, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the pieces of one sentence keep their order
    <Fragment key={index}>
      {typeof part === "string"
        ? cutAtNames(part, names).map((piece, at) => {
            const who = members.find((one) => one.displayName === piece);
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: same sentence, same order
              <Fragment key={at}>
                {who ? <NamedFace who={who} /> : piece}
              </Fragment>
            );
          })
        : part}
    </Fragment>
  ));
}
