import { type ComponentProps, useState } from "react";
import { useTranslation } from "react-i18next";
import { Streamdown } from "streamdown";
import { cn } from "../lib/cn.ts";
import { markdownRehypePlugins } from "./markdown-plugins.ts";
import {
  linkMentions,
  MarkdownLink,
  useCards,
  useGroups,
  useMembers,
  useProjects,
} from "./mentions.tsx";

/** A picture, or its description as a link when it cannot be loaded. */
function MarkdownImage({ src, alt }: ComponentProps<"img">) {
  const { t } = useTranslation("chat");
  const [broken, setBroken] = useState(false);
  if (typeof src !== "string") return null;
  if (broken) {
    return (
      <a href={src} target="_blank" rel="noreferrer" className="text-accent">
        {t("markdown.imageBroken", {
          alt: alt || t("markdown.imageFallback"),
        })}
      </a>
    );
  }
  return (
    <img
      src={src}
      alt={alt ?? ""}
      onError={() => setBroken(true)}
      className="max-h-96 max-w-full rounded-md border border-line"
    />
  );
}

const markdownComponents = { img: MarkdownImage, a: MarkdownLink };

/** Text in a bubble: the size and the line of the skin, not of a page. */
export const saidClass = "text-[length:inherit] leading-[1.38]";

export function Markdown({
  text,
  streaming = false,
  className,
}: {
  text: string;
  streaming?: boolean;
  className?: string;
}) {
  const members = useMembers();
  const groups = useGroups();
  const cards = useCards();
  const projects = useProjects();
  return (
    <div
      className={cn(
        "streamdown min-w-0 break-words text-[14.5px] leading-[1.6]",
        className,
      )}
    >
      <Streamdown
        rehypePlugins={markdownRehypePlugins}
        mode={streaming ? "streaming" : "static"}
        skipHtml
        components={markdownComponents}
        {...(streaming ? { caret: "block" as const } : {})}
      >
        {linkMentions(text, members, groups, cards, projects)}
      </Streamdown>
    </div>
  );
}
