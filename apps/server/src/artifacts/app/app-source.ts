import type { ArtifactFile } from "@felis/shared";

/** The entry that makes an app a compiled one: React, TypeScript, npm (D-234). */
export const appEntry = "src/main.tsx";
/** The app's own server, beside its page (D-235). */
export const serverEntry = "server.ts";
export const builtScript = "_build/main.js";
export const builtStyle = "_build/main.css";

const migrationPath = /^migrations\/[^/]+\.sql$/;

export type Migration = { name: string; sql: string };

/** The app's tables, in the order of their file names. */
export function migrationsOf(files: readonly ArtifactFile[]): Migration[] {
  return files
    .filter((file) => migrationPath.test(file.path))
    .map((file) => ({ name: file.path, sql: file.content }))
    .sort((left, right) => (left.name < right.name ? -1 : 1));
}

/** Never handed to a browser: what the app's server does is its own. */
export const isServerFile = (path: string): boolean =>
  path === serverEntry ||
  path === "package.json" ||
  path.startsWith("server/") ||
  path.startsWith("migrations/");

const escaped = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

/** The page around a compiled app: the agent never writes it. */
export function compiledPage(title: string, locale: string): string {
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped(title)}</title>
<link rel="stylesheet" href="${builtStyle}">
</head>
<body>
<div id="root"></div>
<script type="module" src="${builtScript}"></script>
</body>
</html>
`;
}
