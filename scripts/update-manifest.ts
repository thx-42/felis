// Writes the manifest a release publishes for updates (D-237): its images, by
// digest, and what it brings, from docs/nouveautes/<version>.json.
// Usage: node scripts/update-manifest.ts <version> <felis digest> <computer digest> <file> [AppImage]
// The caller signs the file (apps/desktop/scripts/sign-update.ts).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { sha256Of } from "../apps/desktop/src/main/update/verify.ts";
import { locales } from "../packages/shared/src/locale.ts";
import { updateManifestSchema } from "../packages/shared/src/update.ts";

const [version, felis, computer, file, appImage] = process.argv.slice(2);
if (file === undefined) {
  process.stderr.write(
    "Usage: node scripts/update-manifest.ts <version> <felis digest> <computer digest> <file> [AppImage]\n",
  );
  process.exit(2);
}
// A nightly shows what is being prepared, when that is written already.
const [base, nightly] = `${version}`.split("-");
const source = `docs/nouveautes/${base}.json`;
const manifest = updateManifestSchema.parse({
  version,
  images: { felis, computer },
  linuxX64: appImage
    ? `sha256:${(await sha256Of(appImage)).toString("hex")}`
    : undefined,
  highlights:
    nightly && !existsSync(source)
      ? []
      : JSON.parse(readFileSync(source, "utf8")),
});
for (const { text } of manifest.highlights) {
  const missing = locales.filter((locale) => text[locale] === undefined);
  if (missing.length > 0) {
    process.stderr.write(`${source}: "${text.fr}" misses ${missing}.\n`);
    process.exit(1);
  }
}
writeFileSync(file, `${JSON.stringify(manifest)}\n`);
