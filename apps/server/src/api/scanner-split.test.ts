import { mkdir, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { intakeSource } from "../db/intake.ts";
import { idle } from "../documents/reading-queue.ts";
import { collectScanner } from "../documents/scanner.ts";
import { intakeView, updateIntake } from "../library/intake-settings.ts";
import { type ReaderScene, readerScene } from "./testing-people-docs.ts";

let scene: ReaderScene;
afterEach(async () => {
  await idle();
  await scene?.server.cleanup();
});

/** A plain PDF with one line of text per page. */
function pdf(pages: string[]) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  for (const [i, text] of pages.entries()) {
    const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  }
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const at of offsets)
    body += `${String(at).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

test("a scanned batch becomes one source per document it holds", async () => {
  scene = await readerScene();
  const { server, ws } = scene;
  const view = updateIntake(server, ws, {
    ...intakeView(server, ws).config,
    scanner: true,
  });
  await mkdir(view.directory, { recursive: true });
  const path = join(view.directory, "lot.pdf");
  await writeFile(
    path,
    pdf([
      "Atelier Fictif facture F-1 total 120,00 EUR Page 1/1",
      "Maison Exemple devis D-7 lot peinture Page 1/2",
      "Maison Exemple devis D-7 conditions Page 2/2",
    ]),
  );
  await utimes(path, 1, 1);
  await collectScanner(server, ws);
  await collectScanner(server, ws);
  const sources = server.db
    .select()
    .from(intakeSource)
    .where(eq(intakeSource.workspaceId, ws))
    .all();
  expect(sources.map((s) => s.label).sort()).toEqual([
    "lot.pdf · 1–1",
    "lot.pdf · 2–3",
  ]);
  expect(intakeView(server, ws).pending).toBe(2);
});

test("an unreadable scan does not block the other files and is retried after correction", async () => {
  scene = await readerScene();
  const { server, ws } = scene;
  const view = updateIntake(server, ws, {
    ...intakeView(server, ws).config,
    scanner: true,
  });
  await mkdir(view.directory, { recursive: true });
  const broken = join(view.directory, "a-broken.pdf");
  const good = join(view.directory, "b-good.txt");
  await writeFile(broken, "%PDF-1.7 broken");
  await writeFile(good, "Atelier Fictif facture F-2 total 120,00 EUR");
  await utimes(broken, 1, 1);
  await utimes(good, 1, 1);
  const labels = () =>
    server.db
      .select()
      .from(intakeSource)
      .where(eq(intakeSource.workspaceId, ws))
      .all()
      .map((s) => s.label)
      .sort();
  await collectScanner(server, ws);
  expect(labels()).toEqual(["b-good.txt"]);

  await writeFile(broken, pdf(["Atelier Fictif facture F-1 total 80,00 EUR"]));
  await utimes(broken, 1, 1);
  await collectScanner(server, ws);
  expect(labels()).toEqual(["a-broken.pdf", "b-good.txt"]);
});
