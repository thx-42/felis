/** The colours of the landscape, by night and by day. */
const night = {
  sky: [
    "#0b0b0d",
    "#0f1018",
    "#151729",
    "#1d2140",
    "#282e5b",
    "#363f7c",
    "#4a56a0",
    "#6673c4",
  ],
  ground: "#0b0b0d",
  soil: "#1d2140",
  far: "#262d5c",
  near: "#161a35",
  crest: "#39427c",
  wall: "#39406f",
  side: "#2b3159",
  roof: "#7b8cf0",
  roofEdge: "#5a69cb",
  lamp: "#ffd98a",
  unlit: "#1b1f3d",
  glow: "#6b5a35",
  door: "#1a1d38",
  star: "#dfe4ff",
  faint: "#7c88c8",
  moon: "#e6eaff",
  moonShade: "#aab4ea",
  tree: "#1f2547",
  link: "#7b93ff",
  phone: "#23263a",
  edge: "#4b5280",
  screen: "#10132a",
  screenGlow: "#333d80",
  paper: "#eef0ff",
  ink: "#3a4173",
  shadow: "#050508",
  smoke: "#4a5286",
};
export type Palette = typeof night;

const day: Palette = {
  sky: [
    "#8fa6ff",
    "#a1b5ff",
    "#b4c4ff",
    "#c7d3ff",
    "#d9e1ff",
    "#e9edff",
    "#f7f3f3",
    "#ffeadb",
  ],
  ground: "#f6f6f7",
  soil: "#d3dcff",
  far: "#c5d0ff",
  near: "#dbe2ff",
  crest: "#b9c5fa",
  wall: "#ffffff",
  side: "#dfe4fb",
  roof: "#6f87fa",
  roofEdge: "#5068df",
  lamp: "#ffc861",
  unlit: "#aeb8e6",
  glow: "#ffeec4",
  door: "#3d4680",
  star: "#ffffff",
  faint: "#ffffff",
  moon: "#fff6df",
  moonShade: "#ffe3a8",
  tree: "#aebcf5",
  link: "#4a63e6",
  phone: "#2c3152",
  edge: "#8b97d6",
  screen: "#e6ebff",
  screenGlow: "#b4c4ff",
  paper: "#ffffff",
  ink: "#5b68b0",
  shadow: "#cfd6f3",
  smoke: "#ffffff",
};

export const palettes = { night, day };

/** What bursts out of the good moments. */
export const confetti = ["#ffd98a", "#7b93ff", "#ff9f9a", "#8fe0ae", "#d6b0ff"];

/** 4 x 4 ordered-dither thresholds, between 0 and 1. */
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
  (v) => (v + 0.5) / 16,
);
export const threshold = (x: number, y: number): number =>
  bayer[(y & 3) * 4 + (x & 3)] ?? 0;

export const clamp = (v: number, low = 0, high = 1): number =>
  Math.max(low, Math.min(high, v));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** `#rrggbb` as three bytes. */
export function rgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}
