import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { logoSvg } from "../../scripts/logo.ts";
import { catPaths, drawCat, felisAppearance } from "./cat.ts";
import { AgentCat, CatPreview } from "./cat-avatar.tsx";
import { catPresets } from "./cat-studio-model.ts";
import { FelisCat } from "./felis-cat.tsx";

function paths(html: string) {
  return [...html.matchAll(/<path fill="([^"]+)" d="([^"]+)"/g)].map(
    ([, fill, d]) => ({ fill, d }),
  );
}

it("paints the same layers in previews, agent profiles and the desktop canvas", () => {
  for (const { appearance } of catPresets) {
    const agent = { handle: "biscuit", appearance };
    const expected = catPaths(drawCat(appearance)).map(({ fill, d }) => ({
      fill,
      d,
    }));
    expect(paths(renderToStaticMarkup(<AgentCat agent={agent} />))).toEqual(
      expected,
    );
    expect(
      paths(
        renderToStaticMarkup(<CatPreview appearance={appearance} size={48} />),
      ),
    ).toEqual(expected);
  }
});

it("uses the same sleeping Felis in the app and launcher", () => {
  const sleeping = drawCat({ ...felisAppearance, mood: "asleep" });
  expect(
    paths(renderToStaticMarkup(<FelisCat mood="asleep" size={72} />)),
  ).toEqual(catPaths(sleeping));
});

it("keeps the web and documentation logos in sync with Felis", () => {
  const icon = readFileSync(
    new URL("../../public/favicon.svg", import.meta.url),
    "utf8",
  );
  const docs = readFileSync(
    new URL("../../../../docs/assets/logo.svg", import.meta.url),
    "utf8",
  );
  const updated = logoSvg(icon);
  expect(icon === updated, "Run pnpm icons to refresh the web icons").toBe(
    true,
  );
  expect(
    docs === updated,
    "Run pnpm icons to refresh the documentation logo",
  ).toBe(true);
});
