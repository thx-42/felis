import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppShell } from "./app-shell.tsx";

describe("AppShell", () => {
  it("places rail, sidebar, main, members and tab bar in order", () => {
    const html = renderToStaticMarkup(
      <AppShell
        rail={<nav>RAIL</nav>}
        sidebar={<nav>SIDEBAR</nav>}
        main={<main>MAIN</main>}
        members={<div>MEMBERS</div>}
        tabBar={<nav>TABS</nav>}
      />,
    );

    expect(html).toContain('aria-label="Membres"');
    // The grid row never grows past the frame, so only inner columns scroll.
    expect(html).toContain("md:grid-rows-[minmax(0,1fr)]");
    expect(html.indexOf("RAIL")).toBeLessThan(html.indexOf("SIDEBAR"));
    expect(html.indexOf("SIDEBAR")).toBeLessThan(html.indexOf("MAIN"));
    expect(html.indexOf("MAIN")).toBeLessThan(html.indexOf("MEMBERS"));
    expect(html.indexOf("MEMBERS")).toBeLessThan(html.indexOf("TABS"));
  });

  it("omits the bottom bar when no tab bar is given", () => {
    const html = renderToStaticMarkup(
      <AppShell
        rail={<nav>RAIL</nav>}
        sidebar={<nav>SIDEBAR</nav>}
        main={<main>MAIN</main>}
      />,
    );

    expect(html).not.toContain("fixed inset-x-0 bottom-0");
  });
});
