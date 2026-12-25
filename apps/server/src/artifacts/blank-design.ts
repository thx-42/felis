import {
  type ArtifactFile,
  type ArtifactSummary,
  type BoardFormat,
  boardFormats,
  type Canvas,
} from "@felis/shared";
import type { Database } from "../db/database.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { bornVisible } from "./access.ts";
import { createArtifact } from "./artifact-store.ts";

const boardFile = "board.html";

type BlankKey =
  | "board"
  | "background"
  | "ink"
  | "accent"
  | "font"
  | "space"
  | "motion";

/** One empty board, with the tokens the editor's panel lets a human set. */
function blankFiles(
  say: (key: BlankKey) => string,
  locale: string,
  format: BoardFormat,
): ArtifactFile[] {
  const title = say("board");
  const canvas: Canvas = {
    boards: [{ file: boardFile, title, x: 0, y: 0, ...boardFormats[format] }],
  };
  return [
    { path: "canvas.json", content: JSON.stringify(canvas, null, 2) },
    {
      path: "tokens.css",
      content: `:root {
  --background: #ffffff; /* @token color "${say("background")}" */
  --ink: #16161a; /* @token color "${say("ink")}" */
  --accent: #4a63e6; /* @token color "${say("accent")}" */
  --font: system-ui, sans-serif; /* @token font "${say("font")}" */
  --space: 16px; /* @token length "${say("space")}" */
  --motion: 1; /* @token number "${say("motion")}" */
}
`,
    },
    {
      path: boardFile,
      content: `<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="utf-8" />
    <title>${title}</title>
    <link rel="stylesheet" href="tokens.css" />
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        background: var(--background);
        color: var(--ink);
        font-family: var(--font);
      }
    </style>
  </head>
  <body></body>
</html>
`,
    },
  ];
}

/**
 * A design a human starts by hand (D-236): an empty board, kept in a
 * conversation so that its agent can be asked to go on with it.
 */
export function createBlankDesign(
  db: Database,
  input: {
    workspaceId: string;
    threadId: string;
    userId: string;
    title: string;
    format: BoardFormat;
  },
): ArtifactSummary {
  const locale = workspaceLocale(db, input.workspaceId);
  return createArtifact(db, {
    workspaceId: input.workspaceId,
    kind: "design",
    title: input.title,
    visibility: bornVisible(db, input.threadId),
    authorMemberId: null,
    threadId: input.threadId,
    ownerUserId: input.userId,
    files: blankFiles(
      (key) => translate(locale, `artifacts:blank.${key}`),
      locale,
      input.format,
    ),
  });
}
