import type { Locale, ScreenToolName } from "@felis/shared";
import type { z } from "zod";
import type { ComputerAccess } from "../computers/access.ts";
import { translate } from "../i18n/i18n.ts";
import { screenSchemas } from "./screen-inputs.ts";
import { plain, type ToolOutcome } from "./tool-outcome.ts";

type Input<Name extends ScreenToolName> = z.infer<(typeof screenSchemas)[Name]>;

/** Relative to the seat's home, where commands and reads both start. */
const shotFile = ".cache/felis/screen.b64";
const shotMaxBytes = 1_000_000;
const buttons = { left: 1, middle: 2, right: 3 };

/** Text goes through base64, so no quoting can turn it into a command. */
const encoded = (text: string) =>
  `echo ${Buffer.from(text, "utf8").toString("base64")} | base64 -d`;

/** The picture, then each visible window with its place, for who cannot see. */
const captureScript = `mkdir -p .cache/felis
scrot --overwrite --pointer --quality 70 .cache/felis/screen.jpg
base64 -w0 .cache/felis/screen.jpg > ${shotFile}
read -r width height < <(xdotool getdisplaygeometry)
echo "\${width}x\${height}"
for id in $(xdotool search --onlyvisible --name . 2>/dev/null); do
  eval "$(xdotool getwindowgeometry --shell "$id")"
  echo "$X,$Y \${WIDTH}x\${HEIGHT} $(xdotool getwindowname "$id")"
done`;

/**
 * A window of its own on the screen. A terminal stays open once the program
 * ends, so what it printed stays readable.
 */
function openScript({ command, terminal = true }: Input<"screen_open">) {
  const run = terminal ? `${command}\nexec bash` : command;
  const start = terminal
    ? 'lxterminal --no-remote --working-directory="$PWD" --geometry=100x30 -e "bash $script"'
    : 'bash "$script"';
  return `mkdir -p .cache/felis
script=$(mktemp "$PWD/.cache/felis/open-XXXXXX.sh")
${encoded(run)} > "$script"
setsid -f ${start} </dev/null >"$script.log" 2>&1
sleep 2
cat "$script.log"`;
}

function scrollScript({ x, y, dy = 0, dx = 0 }: Input<"screen_scroll">) {
  const wheel = (steps: number, back: number, forth: number) =>
    steps === 0
      ? ""
      : ` click --repeat ${Math.abs(steps)} ${steps < 0 ? back : forth}`;
  return `xdotool mousemove --sync ${x} ${y}${wheel(dy, 4, 5)}${wheel(dx, 6, 7)}`;
}

const scripts: {
  [Name in ScreenToolName]: (input: Input<Name>) => string;
} = {
  screen_open: openScript,
  screen_screenshot: () => captureScript,
  screen_click: ({ x, y, button = "left", double }) =>
    `xdotool mousemove --sync ${x} ${y} click --repeat ${double ? 2 : 1} --delay 100 ${buttons[button]}`,
  screen_move: ({ x, y }) => `xdotool mousemove --sync ${x} ${y}`,
  screen_drag: ({ x, y, toX, toY }) =>
    `xdotool mousemove --sync ${x} ${y} mousedown 1 sleep 0.1 mousemove --sync ${toX} ${toY} sleep 0.1 mouseup 1`,
  screen_scroll: scrollScript,
  screen_type: ({ text }) =>
    `${encoded(text)} | xdotool type --clearmodifiers --delay 12 --file -`,
  screen_key: ({ keys }) => `xdotool key --clearmodifiers ${keys.join("+")}`,
};

/**
 * Runs one script on the seat's screen, started first if nothing did. A shell
 * without a locale could type no accent.
 */
async function onScreen(
  access: ComputerAccess,
  agentId: string,
  script: string,
) {
  const result = await access.exec(agentId, {
    command: `set -e\nexport LANG=C.UTF-8 LC_ALL=C.UTF-8\nfelis-desktop\n${script}`,
    timeoutMs: 60_000,
  });
  return { ...result, said: `${result.stdout}${result.stderr}`.trim() };
}

async function screenshot(
  access: ComputerAccess,
  agentId: string,
  windows: string,
  locale: Locale,
): Promise<ToolOutcome> {
  const shot = await access.readFile(agentId, {
    path: shotFile,
    maxBytes: shotMaxBytes,
  });
  if (shot.truncated) {
    return {
      ...plain(translate(locale, "runs:screen.tooLarge", { windows })),
      failed: true,
    };
  }
  return {
    ...plain(translate(locale, "runs:screen.shot", { windows })),
    images: [{ mimeType: "image/jpeg", data: shot.content.trim() }],
  };
}

function runner<Name extends ScreenToolName>(name: Name) {
  return async (
    access: ComputerAccess,
    agentId: string,
    raw: unknown,
    locale: Locale,
  ): Promise<ToolOutcome> => {
    const input = screenSchemas[name].parse(raw) as Input<Name>;
    const ran = await onScreen(access, agentId, scripts[name](input));
    if (ran.exitCode !== 0) {
      const detail = ran.said || String(ran.exitCode);
      return {
        ...plain(translate(locale, "runs:screen.failed", { detail })),
        exitCode: ran.exitCode,
        failed: true,
      };
    }
    if (name === "screen_screenshot") {
      return screenshot(access, agentId, ran.stdout.trim(), locale);
    }
    const done = translate(locale, "runs:screen.done");
    return plain(ran.said ? `${done}\n${ran.said}` : done);
  };
}

export const screenRunners = {
  screen_open: runner("screen_open"),
  screen_screenshot: runner("screen_screenshot"),
  screen_click: runner("screen_click"),
  screen_move: runner("screen_move"),
  screen_drag: runner("screen_drag"),
  screen_scroll: runner("screen_scroll"),
  screen_type: runner("screen_type"),
  screen_key: runner("screen_key"),
};
