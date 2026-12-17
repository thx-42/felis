import { catPaths, drawCat, felisAppearance } from "../src/avatar/cat.ts";

// Preserve the original dithered background. Only the cropped portrait is generated.
export function logoSvg(template: string) {
  const start = template.indexOf("<g transform=");
  if (start < 0)
    throw new Error("Missing Felis portrait in the favicon template");
  const cat = drawCat(felisAppearance);
  const paths = catPaths({ ...cat, face: [] }).map(
    ({ fill, d, opacity }) =>
      `<path fill="${fill}"${opacity === undefined ? "" : ` opacity="${opacity}"`} d="${d}"/>`,
  );
  return `${template.slice(0, start)}<g transform="translate(-4 23) scale(4.5)">${paths.join("")}</g></svg>\n`;
}
