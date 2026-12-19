import type { NoteLink } from "@felis/shared";
import type { ComponentProps } from "react";
import { type Components, Streamdown } from "streamdown";
import { markdownRehypePlugins } from "../chat/markdown-plugins.ts";
import { linkWikilinks, parseLibraryHref } from "./wiki-markdown.ts";

type AnchorProps = ComponentProps<"a"> & {
  node?: unknown;
  onOpen: (path: string) => void;
  onCreate: (target: string) => void;
};

function NoteAnchor({ href, children, onOpen, onCreate }: AnchorProps) {
  const link = href === undefined ? null : parseLibraryHref(href);
  if (link?.kind === "note") {
    return (
      <a
        href={href}
        className="border-accent/35 border-b font-medium text-accent"
        onClick={(event) => {
          event.preventDefault();
          onOpen(link.path);
        }}
      >
        {children}
      </a>
    );
  }
  if (link?.kind === "new") {
    return (
      <a
        href={href}
        className="border-accent/35 border-b border-dashed font-medium text-accent"
        onClick={(event) => {
          event.preventDefault();
          onCreate(link.target);
        }}
      >
        {children}
      </a>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="border-accent/35 border-b font-medium text-accent"
    >
      {children}
    </a>
  );
}

/** A note's Markdown, with its wikilinks wired to the library. */
export function NoteMarkdown({
  body,
  links,
  onOpen,
  onCreate,
}: {
  body: string;
  links: readonly NoteLink[];
  onOpen: (path: string) => void;
  onCreate: (target: string) => void;
}) {
  const components: Components = {
    a: (props) => <NoteAnchor {...props} onOpen={onOpen} onCreate={onCreate} />,
  };
  return (
    <div className="streamdown min-w-0 text-[15.5px] leading-[1.7] text-ink-2">
      <Streamdown
        rehypePlugins={markdownRehypePlugins}
        mode="static"
        skipHtml
        linkSafety={{ enabled: false }}
        components={components}
      >
        {linkWikilinks(body, links)}
      </Streamdown>
    </div>
  );
}
