import type { DesignToken } from "@felis/shared";

/** Where the pad's pin sits: calm (0) to wild (1), day (0) to night (1). */
export type Mood = { x: number; y: number };

/** The three colours a mood writes, as hex values ready for tokens.css. */
export type MoodColors = { background: string; ink: string; accent: string };

export const clamp01 = (value: number) =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

const toLinear = (channel: number) =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

const toSrgb = (channel: number) => {
  const c = Math.min(1, Math.max(0, channel));
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
};

function parseHex(hex: string): [number, number, number] | undefined {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!match) return undefined;
  return [
    Number.parseInt(match[1] ?? "00", 16) / 255,
    Number.parseInt(match[2] ?? "00", 16) / 255,
    Number.parseInt(match[3] ?? "00", 16) / 255,
  ];
}

function linearToOklab(r: number, g: number, b: number) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

function oklabToLinear(L: number, a: number, b: number) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return {
    r: 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    g: -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    b: -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  };
}

const byte = (value: number) =>
  Math.round(toSrgb(value) * 255)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();

/** An OKLCH colour as sRGB hex, clipped to the screen's gamut. */
export function oklchToHex(L: number, C: number, H: number): string {
  const rad = (H * Math.PI) / 180;
  const linear = oklabToLinear(L, C * Math.cos(rad), C * Math.sin(rad));
  return `#${byte(linear.r)}${byte(linear.g)}${byte(linear.b)}`;
}

/** sRGB hex as OKLCH: lightness, chroma and hue in degrees. */
export function hexToOklch(hex: string): {
  L: number;
  C: number;
  H: number;
} | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const lab = linearToOklab(
    toLinear(rgb[0]),
    toLinear(rgb[1]),
    toLinear(rgb[2]),
  );
  const C = Math.hypot(lab.a, lab.b);
  const H = ((Math.atan2(lab.b, lab.a) * 180) / Math.PI + 360) % 360;
  return { L: lab.L, C, H };
}

function relativeLuminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map(toLinear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast between two sRGB hex colours. */
export function contrastRatio(left: string, right: string): number {
  const a = relativeLuminance(left);
  const b = relativeLuminance(right);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const DAY_INK = "#1B1714";
const NIGHT_INK = "#F7F5EF";

/**
 * The colours a mood gives: calm is near white and quiet, wild adds chroma
 * and turns the hue; day is light with dark ink, night dark with light ink.
 */
export function moodColors(mood: Mood): MoodColors {
  const x = clamp01(mood.x);
  const y = clamp01(mood.y);
  const night = y >= 0.5;
  const L = night ? 0.4 - 0.46 * (y - 0.5) : 0.97 - 0.7 * y;
  const C = 0.02 + 0.07 * x;
  const H = 75 + 230 * x;
  return {
    background: oklchToHex(L, C, H),
    ink: night ? NIGHT_INK : DAY_INK,
    accent: oklchToHex(0.62, 0.15 + 0.05 * x, 40 + 300 * x),
  };
}

const BACKGROUND_ROLE =
  /--(?:background|bg|fond|paper|surface|canvas)(?:[-_]|$)|background|arrière-plan/i;
const INK_ROLE =
  /--(?:ink|text|foreground|fg|encre|typo)(?:[-_]|$)|encre|\btexte\b|\btext\b/i;
const ACCENT_ROLE = /--accent(?:[-_]|$)|accent/i;

function findColor(
  tokens: readonly DesignToken[],
  role: RegExp,
): DesignToken | undefined {
  const colors = tokens.filter((token) => token.type === "color");
  return colors.find(
    (token) =>
      role.test(token.name) ||
      role.test(token.label) ||
      role.test(`${token.name} ${token.label}`),
  );
}

/** The mood the background token already shows (a default when there is none). */
export function readMood(tokens: readonly DesignToken[]): Mood {
  const background = findColor(tokens, BACKGROUND_ROLE);
  const oklch = background ? hexToOklch(background.value) : null;
  if (!oklch) return { x: 0.3, y: 0.15 };
  const x = clamp01((oklch.C - 0.02) / 0.07);
  const y =
    oklch.L > 0.51
      ? clamp01((0.97 - oklch.L) / 0.7)
      : clamp01(0.5 + (0.4 - oklch.L) / 0.46);
  return { x, y };
}

/** The token changes that bring the design's colour roles to this mood. */
export function moodTokens(
  tokens: readonly DesignToken[],
  mood: Mood,
): { name: string; value: string }[] {
  const colors = moodColors(mood);
  const roles = [
    { role: BACKGROUND_ROLE, value: colors.background },
    { role: INK_ROLE, value: colors.ink },
    { role: ACCENT_ROLE, value: colors.accent },
  ] as const;
  const changes: { name: string; value: string }[] = [];
  for (const { role, value } of roles) {
    const token = findColor(tokens, role);
    if (token && token.value.toUpperCase() !== value.toUpperCase()) {
      changes.push({ name: token.name, value });
    }
  }
  return changes;
}

const SPACE_ROLE =
  /--(?:space|gap|pad|padding|margin|espace|ecart)(?:[-_]|$)|espace|écart|\bspace\b|\bgap\b|\bpad\b/i;
const DEFAULT_SPACE = 16;
const MAX_SPACE = 128;

export function spacingTokens(tokens: readonly DesignToken[]): DesignToken[] {
  return tokens.filter(
    (token) =>
      token.type === "length" &&
      (SPACE_ROLE.test(token.name) || SPACE_ROLE.test(token.label)),
  );
}

/** The current spacing in px: its first token, or the default a new one takes. */
export function spaceValue(tokens: readonly DesignToken[]): number {
  const first = spacingTokens(tokens)[0];
  const value = first ? Number.parseFloat(first.value) : DEFAULT_SPACE;
  return Number.isFinite(value) ? value : DEFAULT_SPACE;
}

/** Each spacing token scaled so the first moves by `delta` px (clamped). */
export function spaceChanges(
  tokens: readonly DesignToken[],
  delta: number,
): { name: string; value: string }[] {
  const spacing = spacingTokens(tokens);
  if (spacing.length === 0) {
    const next = Math.min(MAX_SPACE, Math.max(0, DEFAULT_SPACE + delta));
    return [{ name: "--space", value: `${next}px` }];
  }
  const base = spaceValue(tokens);
  const next = Math.min(MAX_SPACE, Math.max(0, base + delta));
  const scale = base > 0 ? next / base : 1;
  return spacing.flatMap((token) => {
    const value = Number.parseFloat(token.value);
    if (!Number.isFinite(value)) return [];
    const unit = token.value.replace(/^[-+]?[\d.]+/, "") || "px";
    const moved = Math.round(value * scale * 10) / 10;
    return [{ name: token.name, value: `${moved}${unit}` }];
  });
}

export function motionToken(tokens: readonly DesignToken[]) {
  return tokens.find(
    (token) =>
      /--motion(?:[-_]|$)/i.test(token.name) ||
      /motion|mouvement/i.test(token.label),
  );
}

export function motionOn(tokens: readonly DesignToken[]): boolean {
  const token = motionToken(tokens);
  if (!token) return true;
  return !["0", "off", "none", "false"].includes(
    token.value.trim().toLowerCase(),
  );
}

export function motionChanges(
  tokens: readonly DesignToken[],
  on: boolean,
): { name: string; value: string }[] {
  return [
    { name: motionToken(tokens)?.name ?? "--motion", value: on ? "1" : "0" },
  ];
}
