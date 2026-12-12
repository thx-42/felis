import type { SidebarMember } from "@felis/shared";
import { type RefObject, useLayoutEffect, useRef } from "react";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import type { splitMentions } from "./mentions.tsx";

/** Who a handle names, drawn over its `@`: the text keeps its exact width. */
function Face({ member }: { member: SidebarMember }) {
  return (
    <span className="relative text-transparent">
      @
      <span className="absolute left-1/2 w-3.5 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <MemberAvatar member={member} size={14} />
      </span>
    </span>
  );
}

/**
 * The typed text drawn again over the field, which cannot show pictures. It
 * wraps and scrolls like the field, whose own text is transparent meanwhile.
 */
export function ComposerMirror({
  field,
  parts,
  className,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  parts: ReturnType<typeof splitMentions>;
  /** The field's own padding and type, so that both wrap alike. */
  className: string;
}) {
  const mirror = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const source = field.current;
    const target = mirror.current;
    if (!source || !target) return;
    const follow = () => {
      // Without the scrollbar, where it takes room.
      target.style.width = `${source.clientWidth}px`;
      target.scrollTop = source.scrollTop;
    };
    follow();
    source.addEventListener("scroll", follow);
    const resized = new ResizeObserver(follow);
    resized.observe(source);
    return () => {
      source.removeEventListener("scroll", follow);
      resized.disconnect();
    };
  });
  // iOS pads a text field by 3px more on each side, which no style removes.
  return (
    <div
      ref={mirror}
      aria-hidden
      className={`${className} pointer-events-none absolute inset-y-0 left-0 overflow-hidden whitespace-pre-wrap break-words text-ink supports-[-webkit-touch-callout:none]:px-[9px]`}
    >
      {parts.map((part) =>
        part.member ? (
          <span key={part.start} className="text-accent">
            <Face member={part.member} />
            {part.text.slice(1)}
          </span>
        ) : (
          <span key={part.start}>{part.text}</span>
        ),
      )}
      {/* A last empty line only has a height with something on it. */}
      {"​"}
    </div>
  );
}
