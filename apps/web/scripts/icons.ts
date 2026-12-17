import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, type Page } from "playwright";
import { drawCat, felisAppearance } from "../src/avatar/cat.ts";
import { logoSvg } from "./logo.ts";

const root = resolve(import.meta.dirname, "../../..");
const web = join(root, "apps/web/public");
const desktop = join(root, "apps/desktop/assets");
const png = (data: string) =>
  Buffer.from(data.slice(data.indexOf(",") + 1), "base64");

async function raster(page: Page, svg: string, size: number, mask?: string) {
  const sized = svg.replace("<svg ", `<svg width="${size}" height="${size}" `);
  const src =
    "data:image/svg+xml;base64," + Buffer.from(sized).toString("base64");
  return page.evaluate(
    async ({ src, size, mask }) => {
      async function image(url: string) {
        const img = new Image();
        img.src = url;
        await img.decode();
        return img;
      }
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = mask ? 1024 : size;
      const g = canvas.getContext("2d");
      if (!g) throw new Error("Canvas unavailable");
      const inset = (canvas.width - size) / 2;
      g.drawImage(await image(src), inset, inset, size, size);
      if (mask) {
        g.globalCompositeOperation = "destination-in";
        g.drawImage(await image(mask), 0, 0);
      }
      return canvas.toDataURL();
    },
    { src, size, mask },
  );
}

async function dock(page: Page, svg: string, temp: string, light: boolean) {
  const name = light ? "icon-light" : "icon";
  const dir = join(temp, name + ".iconset");
  await mkdir(dir);
  await page.emulateMedia({ colorScheme: light ? "light" : "dark" });
  const mask = await readFile(join(import.meta.dirname, "dock-mask.png"));
  const src = await raster(
    page,
    svg,
    832,
    "data:image/png;base64," + mask.toString("base64"),
  );
  for (const width of [16, 32, 128, 256, 512]) {
    for (const ratio of [1, 2]) {
      const file = `icon_${width}x${width}${ratio === 2 ? "@2x" : ""}.png`;
      const data = await page.evaluate(
        async ({ src, size }) => {
          const i = new Image();
          i.src = src;
          await i.decode();
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = size;
          const g = canvas.getContext("2d");
          if (!g) throw new Error("Canvas unavailable");
          g.imageSmoothingQuality = "high";
          g.drawImage(i, 0, 0, size, size);
          return canvas.toDataURL();
        },
        { src, size: width * ratio },
      );
      await writeFile(join(dir, file), png(data));
    }
  }
  execFileSync("iconutil", [
    "-c",
    "icns",
    dir,
    "-o",
    join(desktop, name + ".icns"),
  ]);
}

// Template images are monochrome. The silhouette comes from the same head and ear.
async function tray(page: Page) {
  const { head, ear } = drawCat(felisAppearance);
  const paths = [...head, ...ear].map((s) => s.d);
  const frames = [
    ["", 0, 0],
    ["Work0", 0, 0],
    ["Work1", -1, -1],
    ["Work2", 0, 0],
    ["Work3", -1, 1],
    ["Ask0", -1, 0],
    ["Ask1", 1, 0],
  ] as const;
  for (const [name, dy, dx] of frames) {
    for (const ratio of [1, 2]) {
      const data = await page.evaluate(
        ({ paths, ratio, name, dx, dy }) => {
          const canvas = document.createElement("canvas");
          canvas.width = 18 * ratio;
          canvas.height = 16 * ratio;
          const g = canvas.getContext("2d");
          if (!g) throw new Error("Canvas unavailable");
          g.scale(ratio, ratio);
          g.translate(1, 2 + dy);
          for (const d of paths) g.fill(new Path2D(d));
          g.globalCompositeOperation = "destination-out";
          for (const x of [5, 11]) {
            if (!dx && !name.startsWith("Ask")) {
              g.fillRect(x - 1.5, 7, 3, 1);
              g.fillRect(x - 0.5, 6, 1, 1);
            } else g.fillRect(x - 1 + dx, 6, 2, 2);
          }
          if (name === "Ask0") {
            g.globalCompositeOperation = "source-over";
            g.fillRect(15, 0, 1.5, 4);
            g.fillRect(15, 5, 1.5, 1.5);
          }
          return canvas.toDataURL();
        },
        { paths, ratio, name, dx, dy },
      );
      await writeFile(
        join(desktop, `tray${name}Template${ratio === 2 ? "@2x" : ""}.png`),
        png(data),
      );
    }
  }
}

const favicon = join(web, "favicon.svg");
const svg = logoSvg(await readFile(favicon, "utf8"));
const browser = await chromium.launch();
const temp = await mkdtemp(join(tmpdir(), "felis-icons-"));
try {
  const page = await browser.newPage({ colorScheme: "dark" });
  for (const [name, size] of [
    ["favicon", 64],
    ["apple-touch-icon", 192],
    ["icon-512", 512],
  ] as const) {
    await writeFile(
      join(web, name + ".png"),
      png(await raster(page, svg, size)),
    );
  }
  await tray(page);
  if (process.platform === "darwin") {
    await dock(page, svg, temp, false);
    await dock(page, svg, temp, true);
  }
  await writeFile(favicon, svg);
  await writeFile(join(root, "docs/assets/logo.svg"), svg);
} finally {
  await browser.close();
  await rm(temp, { recursive: true, force: true });
}
